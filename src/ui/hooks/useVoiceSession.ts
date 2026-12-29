import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChildProfile,
  ConversationMode,
  CurriculumGrade,
  PlayableMedia,
  PublicAssistantProfile,
} from '../../../shared/apiContract.ts';
import type {
  AudioInput,
  AudioOutput,
  ClientDeps,
  LiveConnection,
  ToolCallInvocation,
  ToolCallResponse,
} from '../../application/ports.ts';
import {
  EMPTY_SOCIAL_CONFIG,
  toSocialSummary,
  type StoredSocialConfig,
} from '../../domain/deviceProfile.ts';
import {
  buildOpeningPrompt,
  buildSilenceNudgePrompt,
  shouldSendSilenceNudge,
  SPEECH_RMS_THRESHOLD,
} from '../../domain/initiative.ts';
import { createSilenceBase64, encodeGainedPcmBase64 } from '../../domain/pcm.ts';
import { isSessionActive, type SessionStatus } from '../../domain/sessionStatus.ts';
import {
  ClosestSpeakerFocusGate,
  SpeakerEnrollmentSession,
  type VoiceFocusMode,
  type VoiceLockSensitivity,
  type VoiceprintProfile,
} from '../../domain/speakerLock.ts';
import { VOICE_STYLE_PRESETS } from '../../domain/voicePitch.ts';

export type VoiceLockUiState =
  | 'off'
  | 'enrolling'
  | 'listening_locked'
  | 'matched'
  | 'rejected';

export interface VoiceLockOptions {
  readonly enabled: boolean;
  readonly mode: VoiceFocusMode;
  readonly sensitivity: VoiceLockSensitivity;
  readonly voiceprint: VoiceprintProfile | null;
  readonly deviceId: string;
  readonly ownerName: string;
  readonly onVoiceprintEnrolled: (profile: VoiceprintProfile) => void;
}

export interface VoiceDebugStats {
  readonly rms: number;
  readonly noiseFloor: number;
  readonly closestRef: number;
  readonly clarity: number;
  readonly gain: number;
  readonly gateState: 'open' | 'closed' | 'rejected' | 'off';
  readonly lastResponseMs: number | null;
  readonly connectMs: number | null;
}

export interface VoiceSessionState {
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly error: string | null;
  readonly activeTools: readonly string[];
  readonly voiceLockState: VoiceLockUiState;
  readonly enrollmentProgress: number;
  readonly thinking: boolean;
  readonly debugStats: VoiceDebugStats | null;
  readonly connect: () => Promise<void>;
  readonly disconnect: () => Promise<void>;
  readonly toggleMute: () => void;
  readonly clearError: () => void;
  readonly getAudioLevel: () => number;
  /** Sends text context now, or queues it until the session is connected. Returns true if sent now. */
  readonly shareContext: (text: string) => boolean;
}

function toToolResponseRecord(result: unknown): Readonly<Record<string, unknown>> {
  if (result !== null && typeof result === 'object' && !Array.isArray(result)) {
    return result as Record<string, unknown>;
  }
  return { output: result };
}

/**
 * Orchestrates one full-duplex voice session through injected ports:
 * token from our server, live connection, mic input, speaker output, tool calls,
 * plus Dory's opening initiative and natural curiosity nudges during silence.
 */
export function useVoiceSession(
  deps: ClientDeps,
  profile: PublicAssistantProfile,
  grade: CurriculumGrade | null = null,
  mode: ConversationMode = 'friend',
  childProfile: ChildProfile | null = null,
  socialConfig: StoredSocialConfig = EMPTY_SOCIAL_CONFIG,
  onSaveChildProfile?: (patch: Readonly<Record<string, unknown>>) => ChildProfile,
  mediaPlaying = false,
  onPlayMedia?: (media: PlayableMedia) => void,
  onStopMedia?: () => void,
  voicePitchFactor = VOICE_STYLE_PRESETS.child.factor,
  voiceLock?: VoiceLockOptions,
  debugEnabled = false,
): VoiceSessionState {
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTools, setActiveTools] = useState<readonly string[]>([]);
  const [voiceLockState, setVoiceLockState] = useState<VoiceLockUiState>('off');
  const [enrollmentProgress, setEnrollmentProgress] = useState(0);
  const [thinking, setThinking] = useState(false);
  const [debugStats, setDebugStats] = useState<VoiceDebugStats | null>(null);

  const statusRef = useRef<SessionStatus>('idle');
  const mutedRef = useRef(false);
  const modeRef = useRef<ConversationMode>(mode);
  const childProfileRef = useRef<ChildProfile | null>(childProfile);
  const socialConfigRef = useRef<StoredSocialConfig>(socialConfig);
  const onSaveProfileRef = useRef(onSaveChildProfile);
  const mediaPlayingRef = useRef(mediaPlaying);
  const onPlayMediaRef = useRef(onPlayMedia);
  const onStopMediaRef = useRef(onStopMedia);
  const voicePitchFactorRef = useRef(voicePitchFactor);
  const voiceLockRef = useRef<VoiceLockOptions | undefined>(voiceLock);
  const enrollmentRef = useRef<SpeakerEnrollmentSession | null>(null);
  const gateRef = useRef<ClosestSpeakerFocusGate | null>(null);
  const lockUiStateRef = useRef<VoiceLockUiState>('off');
  const preRollRef = useRef<{ base64: string; samples: Float32Array }[]>([]);
  const gateWasOpenRef = useRef(false);
  const rejectedSinceRef = useRef<number | null>(null);
  const thinkingRef = useRef(false);
  const speechEndAtRef = useRef<number | null>(null);
  const connectStartedAtRef = useRef<number | null>(null);
  const connectMsRef = useRef<number | null>(null);
  const lastResponseMsRef = useRef<number | null>(null);
  const debugEnabledRef = useRef(debugEnabled);
  const lastDebugEmitAtRef = useRef(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const connectionRef = useRef<LiveConnection | null>(null);
  const inputRef = useRef<AudioInput | null>(null);
  const outputRef = useRef<AudioOutput | null>(null);
  const inputLevelRef = useRef(0);
  const manualDisconnectRef = useRef(false);
  const activeToolCallsRef = useRef<Map<string, string>>(new Map());
  const toolBatchSeqRef = useRef(0);
  const pendingContextRef = useRef<string[]>([]);
  const lastActivityAtRef = useRef<number>(Date.now());
  const silenceNudgesRef = useRef<number>(0);
  const silenceTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    childProfileRef.current = childProfile;
  }, [childProfile]);

  useEffect(() => {
    socialConfigRef.current = socialConfig;
  }, [socialConfig]);

  useEffect(() => {
    onSaveProfileRef.current = onSaveChildProfile;
  }, [onSaveChildProfile]);

  useEffect(() => {
    mediaPlayingRef.current = mediaPlaying;
  }, [mediaPlaying]);

  useEffect(() => {
    onPlayMediaRef.current = onPlayMedia;
  }, [onPlayMedia]);

  useEffect(() => {
    onStopMediaRef.current = onStopMedia;
  }, [onStopMedia]);

  useEffect(() => {
    voicePitchFactorRef.current = voicePitchFactor;
    outputRef.current?.setPitchFactor?.(voicePitchFactor);
  }, [voicePitchFactor]);

  const setLockUi = useCallback((next: VoiceLockUiState) => {
    if (lockUiStateRef.current !== next) {
      lockUiStateRef.current = next;
      setVoiceLockState(next);
    }
  }, []);

  // Keep latest callbacks/metadata without resetting the live DSP gate on every render.
  useEffect(() => {
    voiceLockRef.current = voiceLock;
  }, [voiceLock]);

  const lockEnabled = voiceLock?.enabled ?? false;
  const lockMode: VoiceFocusMode = voiceLock?.mode ?? 'closest';
  const lockSensitivity: VoiceLockSensitivity = voiceLock?.sensitivity ?? 'balanced';
  const lockVoiceprint = voiceLock?.voiceprint ?? null;

  useEffect(() => {
    if (!lockEnabled) {
      gateRef.current = null;
      enrollmentRef.current = null;
      setLockUi('off');
      return;
    }

    if (lockMode === 'closest') {
      enrollmentRef.current = null;
      if (gateRef.current) {
        gateRef.current.setMode('closest');
        gateRef.current.setSensitivity(lockSensitivity);
        gateRef.current.setVoiceprint(lockVoiceprint);
      } else {
        gateRef.current = new ClosestSpeakerFocusGate({
          mode: 'closest',
          sensitivity: lockSensitivity,
          voiceprint: lockVoiceprint,
        });
      }
      if (lockUiStateRef.current === 'off' || lockUiStateRef.current === 'enrolling') {
        setLockUi('listening_locked');
      }
      return;
    }

    // Voiceprint lock mode
    if (lockVoiceprint) {
      enrollmentRef.current = null;
      if (gateRef.current) {
        gateRef.current.setMode('voiceprint');
        gateRef.current.setSensitivity(lockSensitivity);
        gateRef.current.setVoiceprint(lockVoiceprint);
      } else {
        gateRef.current = new ClosestSpeakerFocusGate({
          mode: 'voiceprint',
          sensitivity: lockSensitivity,
          voiceprint: lockVoiceprint,
        });
      }
      if (lockUiStateRef.current === 'off' || lockUiStateRef.current === 'enrolling') {
        setLockUi('listening_locked');
      }
    } else {
      gateRef.current = null;
      if (isSessionActive(statusRef.current)) {
        setLockUi('enrolling');
      }
    }
  }, [lockEnabled, lockMode, lockSensitivity, lockVoiceprint, setLockUi]);

  const updateStatus = useCallback((next: SessionStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const syncActiveTools = useCallback(() => {
    setActiveTools(Array.from(new Set(activeToolCallsRef.current.values())));
  }, []);

  const flushPendingContext = useCallback((connection: LiveConnection): number => {
    const pending = pendingContextRef.current;
    pendingContextRef.current = [];
    for (const text of pending) {
      try {
        connection.sendText(text);
      } catch {
        // Socket may already be closing.
      }
    }
    return pending.length;
  }, []);

  const cleanupResources = useCallback(async () => {
    if (silenceTimerRef.current !== null) {
      clearInterval(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    silenceNudgesRef.current = 0;
    inputLevelRef.current = 0;
    activeToolCallsRef.current.clear();
    setActiveTools([]);
    enrollmentRef.current = null;
    gateRef.current?.reset();
    preRollRef.current = [];
    gateWasOpenRef.current = false;
    rejectedSinceRef.current = null;
    thinkingRef.current = false;
    speechEndAtRef.current = null;
    connectStartedAtRef.current = null;
    connectMsRef.current = null;
    lastResponseMsRef.current = null;
    setThinking(false);
    setDebugStats(null);
    setEnrollmentProgress(0);
    setLockUi(
      voiceLockRef.current?.enabled
        ? voiceLockRef.current.mode === 'closest' || voiceLockRef.current.voiceprint
          ? 'listening_locked'
          : 'off'
        : 'off',
    );

    const wakeLock = wakeLockRef.current;
    wakeLockRef.current = null;
    await wakeLock?.release().catch(() => undefined);

    const input = inputRef.current;
    inputRef.current = null;
    await input?.stop().catch(() => undefined);

    const connection = connectionRef.current;
    connectionRef.current = null;
    try {
      connection?.close();
    } catch {
      // Ignore close errors during teardown.
    }

    const output = outputRef.current;
    outputRef.current = null;
    await output?.close().catch(() => undefined);
  }, []);

  const fail = useCallback(
    (message: string) => {
      setError(message);
      updateStatus('error');
      void cleanupResources();
    },
    [cleanupResources, updateStatus],
  );

  const handleToolCalls = useCallback(
    async (calls: readonly ToolCallInvocation[], activeConnection: LiveConnection) => {
      lastActivityAtRef.current = Date.now();
      const batchId = (toolBatchSeqRef.current += 1);
      const trackedKeys = calls.map((call, index) => `${batchId}:${call.id}:${index}`);

      calls.forEach((call, index) => {
        const key = trackedKeys[index];
        if (key) {
          activeToolCallsRef.current.set(key, call.name);
        }
      });
      syncActiveTools();

      try {
        const responses: ToolCallResponse[] = await Promise.all(
          calls.map(async (call, index): Promise<ToolCallResponse> => {
            try {
              if (call.name === 'save_child_profile') {
                const updated = onSaveProfileRef.current?.(call.args);
                if (updated) {
                  childProfileRef.current = updated;
                }
                return {
                  id: call.id,
                  name: call.name,
                  response: { saved: true, ...(updated ? { profile: updated } : {}) },
                };
              }
              if (call.name === 'stop_media') {
                onStopMediaRef.current?.();
                mediaPlayingRef.current = false;
                return {
                  id: call.id,
                  name: call.name,
                  response: { stopped: true },
                };
              }
              const result = await deps.api.callTool(call.name, call.args, socialConfigRef.current);
              if (
                call.name === 'play_media' &&
                result !== null &&
                typeof result === 'object' &&
                'url' in result &&
                'source' in result
              ) {
                mediaPlayingRef.current = true;
                onPlayMediaRef.current?.(result as PlayableMedia);
              }
              return {
                id: call.id,
                name: call.name,
                response: toToolResponseRecord(result),
              };
            } catch (err) {
              const message = err instanceof Error ? err.message : 'Tool execution failed.';
              return {
                id: call.id,
                name: call.name,
                response: { error: message },
              };
            } finally {
              const key = trackedKeys[index];
              if (key) {
                activeToolCallsRef.current.delete(key);
                syncActiveTools();
              }
            }
          }),
        );

        lastActivityAtRef.current = Date.now();
        if (!manualDisconnectRef.current && connectionRef.current === activeConnection) {
          activeConnection.sendToolResponses(responses);
        }
      } catch {
        // Connection may have closed while tool calls were in flight.
      } finally {
        for (const key of trackedKeys) {
          activeToolCallsRef.current.delete(key);
        }
        syncActiveTools();
      }
    },
    [deps.api, syncActiveTools],
  );

  const disconnect = useCallback(async () => {
    manualDisconnectRef.current = true;
    await cleanupResources();
    mutedRef.current = false;
    setMuted(false);
    updateStatus('idle');
  }, [cleanupResources, updateStatus]);

  const connect = useCallback(async () => {
    if (isSessionActive(statusRef.current)) {
      return;
    }

    manualDisconnectRef.current = false;
    silenceNudgesRef.current = 0;
    lastActivityAtRef.current = Date.now();
    connectStartedAtRef.current = Date.now();
    connectMsRef.current = null;
    lastResponseMsRef.current = null;
    speechEndAtRef.current = null;
    thinkingRef.current = false;
    setThinking(false);
    setDebugStats(null);
    setError(null);
    mutedRef.current = false;
    setMuted(false);
    updateStatus('connecting');

    // Create and resume the output context synchronously inside the user gesture.
    const output = deps.createAudioOutput(profile.audio.outputSampleRate, (playing) => {
      if (manualDisconnectRef.current || !isSessionActive(statusRef.current)) {
        return;
      }
      lastActivityAtRef.current = Date.now();
      updateStatus(playing ? 'speaking' : 'listening');
    });
    outputRef.current = output;
    output.setPitchFactor?.(voicePitchFactorRef.current);
    const resumed = output.resume();

    // Keep mobile screen awake while talking with Dory.
    if (navigator.wakeLock?.request) {
      void navigator.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (manualDisconnectRef.current) {
            void sentinel.release().catch(() => undefined);
          } else {
            wakeLockRef.current = sentinel;
          }
        })
        .catch(() => undefined);
    }

    try {
      await resumed;

      const initialLock = voiceLockRef.current;
      if (initialLock?.enabled) {
        if (initialLock.mode === 'closest' || initialLock.voiceprint) {
          gateRef.current = new ClosestSpeakerFocusGate({
            mode: initialLock.mode,
            sensitivity: initialLock.sensitivity,
            voiceprint: initialLock.voiceprint,
          });
          enrollmentRef.current = null;
          setLockUi('listening_locked');
        } else {
          gateRef.current = null;
          enrollmentRef.current = new SpeakerEnrollmentSession();
          setEnrollmentProgress(0);
          setLockUi('enrolling');
        }
      } else {
        gateRef.current = null;
        enrollmentRef.current = null;
        setLockUi('off');
      }

      // Create the mic input and start permission/capture IN PARALLEL with fetching the live token.
      const input = deps.createAudioInput(
        profile.audio.inputSampleRate,
        (base64, rms, samples) => {
          inputLevelRef.current = rms;
          const active = connectionRef.current;
          if (!active || mutedRef.current || manualDisconnectRef.current) {
            return;
          }

          const nowMs = Date.now();
          const lock = voiceLockRef.current;
          if (lock?.enabled && samples && samples.length > 0) {
            if (lock.mode === 'voiceprint' && !lock.voiceprint && !gateRef.current) {
              // First-time auto-enrollment (voiceprint mode only).
              const enrollee = enrollmentRef.current ?? new SpeakerEnrollmentSession();
              enrollmentRef.current = enrollee;
              const step = enrollee.addFrame(samples, profile.audio.inputSampleRate);
              if (step.accepted) {
                setEnrollmentProgress(step.progress);
              }
              if (step.ready) {
                const vp = enrollee.buildVoiceprint(lock.deviceId, lock.ownerName);
                enrollmentRef.current = null;
                gateRef.current = new ClosestSpeakerFocusGate({
                  mode: 'voiceprint',
                  sensitivity: lock.sensitivity,
                  voiceprint: vp,
                });
                setEnrollmentProgress(1);
                setLockUi('listening_locked');
                lock.onVoiceprintEnrolled(vp);
              }
            } else if (gateRef.current) {
              const verdict = gateRef.current.evaluate(
                samples,
                profile.audio.inputSampleRate,
                nowMs,
                { isModelSpeaking: statusRef.current === 'speaking' },
              );
              const gain = verdict.recommendedGain ?? 1;
              if (debugEnabledRef.current && nowMs - lastDebugEmitAtRef.current >= 250) {
                lastDebugEmitAtRef.current = nowMs;
                setDebugStats({
                  rms: verdict.rms ?? rms,
                  noiseFloor: verdict.noiseFloor ?? 0,
                  closestRef: verdict.closestRef ?? 0,
                  clarity: verdict.clarity ?? 0,
                  gain,
                  gateState: verdict.allowAudio
                    ? 'open'
                    : verdict.decision === 'rejected'
                      ? 'rejected'
                      : 'closed',
                  lastResponseMs: lastResponseMsRef.current,
                  connectMs: connectMsRef.current,
                });
              }

              if (!verdict.allowAudio) {
                if (gateWasOpenRef.current) {
                  gateWasOpenRef.current = false;
                  speechEndAtRef.current = nowMs;
                  if (!thinkingRef.current && statusRef.current === 'listening') {
                    thinkingRef.current = true;
                    setThinking(true);
                  }
                }
                // Keep a 2-frame (64 ms) pre-roll so opening consonants are never clipped when speech starts.
                preRollRef.current.push({ base64, samples });
                if (preRollRef.current.length > 2) {
                  preRollRef.current.shift();
                }

                // ALWAYS stream matching-length digital silence so Gemini Live's server VAD clock advances.
                const silenceB64 = createSilenceBase64(samples.length);
                if (silenceB64) {
                  try {
                    active.sendAudio(silenceB64, profile.audio.inputSampleRate);
                  } catch {
                    // Socket may already be closing.
                  }
                }
                if (verdict.decision === 'rejected') {
                  inputLevelRef.current = 0;
                  if (rejectedSinceRef.current === null) {
                    rejectedSinceRef.current = nowMs;
                  } else if (nowMs - rejectedSinceRef.current >= 280) {
                    setLockUi('rejected');
                  }
                } else {
                  rejectedSinceRef.current = null;
                  if (lockUiStateRef.current === 'rejected') {
                    setLockUi('listening_locked');
                  }
                }
                return;
              }

              rejectedSinceRef.current = null;
              if (!gateWasOpenRef.current) {
                speechEndAtRef.current = null;
                if (thinkingRef.current) {
                  thinkingRef.current = false;
                  setThinking(false);
                }
                if (preRollRef.current.length > 0) {
                  const queued = preRollRef.current;
                  preRollRef.current = [];
                  for (const item of queued) {
                    const payload =
                      gain > 1.05 ? encodeGainedPcmBase64(item.samples, gain) : item.base64;
                    try {
                      active.sendAudio(payload, profile.audio.inputSampleRate);
                    } catch {
                      // Socket may already be closing.
                    }
                  }
                }
              }
              gateWasOpenRef.current = true;

              if (verdict.decision === 'match') {
                lastActivityAtRef.current = nowMs;
                silenceNudgesRef.current = 0;
                if (lockUiStateRef.current !== 'matched') {
                  setLockUi('matched');
                }
              }

              const outPayload = gain > 1.05 ? encodeGainedPcmBase64(samples, gain) : base64;
              try {
                active.sendAudio(outPayload, profile.audio.inputSampleRate);
              } catch {
                // Socket may already be closing.
              }
              return;
            }
          }

          if (rms >= SPEECH_RMS_THRESHOLD) {
            lastActivityAtRef.current = nowMs;
            silenceNudgesRef.current = 0;
          }
          try {
            active.sendAudio(base64, profile.audio.inputSampleRate);
          } catch {
            // Socket may already be closing.
          }
        },
        (micError) => fail(micError.message),
      );
      inputRef.current = input;

      const micStartPromise = input.start();
      const grantPromise = deps.api.createLiveSession(
        grade,
        modeRef.current,
        childProfileRef.current ?? undefined,
        toSocialSummary(socialConfigRef.current),
      );

      const [, grant] = await Promise.all([micStartPromise, grantPromise]);
      if (manualDisconnectRef.current) {
        await cleanupResources();
        return;
      }

      const connection = await deps.connector.connect(grant, {
        onOpen: () => {
          if (!manualDisconnectRef.current) {
            const now = Date.now();
            if (connectStartedAtRef.current !== null) {
              connectMsRef.current = now - connectStartedAtRef.current;
            }
            lastActivityAtRef.current = now;
            updateStatus('listening');
          }
        },
        onAudio: (base64) => {
          if (!manualDisconnectRef.current) {
            const now = Date.now();
            if (speechEndAtRef.current !== null) {
              lastResponseMsRef.current = now - speechEndAtRef.current;
              speechEndAtRef.current = null;
            }
            if (thinkingRef.current) {
              thinkingRef.current = false;
              setThinking(false);
            }
            lastActivityAtRef.current = now;
            output.enqueueBase64Pcm(base64);
          }
        },
        onToolCall: (calls) => {
          const active = connectionRef.current;
          if (!manualDisconnectRef.current && active) {
            void handleToolCalls(calls, active);
          }
        },
        onInterrupted: () => {
          lastActivityAtRef.current = Date.now();
          speechEndAtRef.current = null;
          if (thinkingRef.current) {
            thinkingRef.current = false;
            setThinking(false);
          }
          output.interrupt();
        },
        onError: (message) => {
          if (!manualDisconnectRef.current) {
            fail(message);
          }
        },
        onClose: (code, reason) => {
          if (manualDisconnectRef.current) {
            return;
          }
          if (code !== 1000 && statusRef.current !== 'error') {
            fail(reason || `Live session closed (code ${code}).`);
          } else {
            if (statusRef.current !== 'error') {
              updateStatus('idle');
            }
            void cleanupResources();
          }
        },
      });

      if (manualDisconnectRef.current) {
        connection.close();
        await cleanupResources();
        return;
      }
      connectionRef.current = connection;

      if (statusRef.current === 'connecting' && !manualDisconnectRef.current) {
        updateStatus('listening');
      }

      lastActivityAtRef.current = Date.now();
      const flushed = flushPendingContext(connection);
      if (flushed === 0 && !manualDisconnectRef.current) {
        try {
          speechEndAtRef.current = Date.now();
          thinkingRef.current = true;
          setThinking(true);
          connection.sendText(buildOpeningPrompt(modeRef.current, grade, childProfileRef.current));
        } catch {
          // Socket may already be closing.
        }
      }

      // Gentle curiosity nudges if the child stays quiet for a bit.
      silenceTimerRef.current = setInterval(() => {
        const active = connectionRef.current;
        if (!active || manualDisconnectRef.current) {
          return;
        }
        const nudge = shouldSendSilenceNudge({
          status: statusRef.current,
          muted: mutedRef.current,
          mediaPlaying: mediaPlayingRef.current,
          activeToolCount: activeToolCallsRef.current.size,
          silenceMs: Date.now() - lastActivityAtRef.current,
          nudgesSent: silenceNudgesRef.current,
        });
        if (!nudge) {
          return;
        }
        const idx = silenceNudgesRef.current;
        silenceNudgesRef.current += 1;
        lastActivityAtRef.current = Date.now();
        try {
          active.sendText(buildSilenceNudgePrompt(modeRef.current, idx));
        } catch {
          // Socket may already be closing.
        }
      }, 1_000);
    } catch (err) {
      await cleanupResources();
      if (!manualDisconnectRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to start the voice session.');
        updateStatus('error');
      }
    }
  }, [cleanupResources, deps, fail, flushPendingContext, grade, handleToolCalls, profile, updateStatus]);

  const shareContext = useCallback((text: string): boolean => {
    lastActivityAtRef.current = Date.now();
    silenceNudgesRef.current = 0;
    const active = connectionRef.current;
    if (active && !manualDisconnectRef.current) {
      try {
        active.sendText(text);
        return true;
      } catch {
        // Fall through and queue it for the next session.
      }
    }
    pendingContextRef.current.push(text);
    return false;
  }, []);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMuted(next);
    inputRef.current?.setMuted(next);
    lastActivityAtRef.current = Date.now();
    if (next) {
      inputLevelRef.current = 0;
    }
  }, []);

  const clearError = useCallback(() => {
    setError(null);
    if (statusRef.current === 'error') {
      updateStatus('idle');
    }
  }, [updateStatus]);

  const getAudioLevel = useCallback((): number => {
    const outputLevel = outputRef.current?.getOutputLevel() ?? 0;
    const inputLevel = mutedRef.current ? 0 : inputLevelRef.current;
    return Math.min(1, Math.max(outputLevel * 1.35, inputLevel * 1.4));
  }, []);

  useEffect(() => {
    return () => {
      manualDisconnectRef.current = true;
      void cleanupResources();
    };
  }, [cleanupResources]);

  return {
    status,
    muted,
    error,
    activeTools,
    voiceLockState,
    enrollmentProgress,
    thinking,
    debugStats,
    connect,
    disconnect,
    toggleMute,
    clearError,
    getAudioLevel,
    shareContext,
  };
}
