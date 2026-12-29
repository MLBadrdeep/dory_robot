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
import { isSessionActive, type SessionStatus } from '../../domain/sessionStatus.ts';
import { VOICE_STYLE_PRESETS } from '../../domain/voicePitch.ts';

export interface VoiceSessionState {
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly error: string | null;
  readonly activeTools: readonly string[];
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
): VoiceSessionState {
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTools, setActiveTools] = useState<readonly string[]>([]);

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

    try {
      await resumed;
      const grant = await deps.api.createLiveSession(
        grade,
        modeRef.current,
        childProfileRef.current ?? undefined,
        toSocialSummary(socialConfigRef.current),
      );
      if (manualDisconnectRef.current) {
        await cleanupResources();
        return;
      }

      const connection = await deps.connector.connect(grant, {
        onOpen: () => {
          if (!manualDisconnectRef.current) {
            lastActivityAtRef.current = Date.now();
            updateStatus('listening');
          }
        },
        onAudio: (base64) => {
          if (!manualDisconnectRef.current) {
            lastActivityAtRef.current = Date.now();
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

      const input = deps.createAudioInput(
        profile.audio.inputSampleRate,
        (base64, rms) => {
          inputLevelRef.current = rms;
          const active = connectionRef.current;
          if (!active || mutedRef.current || manualDisconnectRef.current) {
            return;
          }
          if (rms >= SPEECH_RMS_THRESHOLD) {
            lastActivityAtRef.current = Date.now();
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
      await input.start();

      if (statusRef.current === 'connecting' && !manualDisconnectRef.current) {
        updateStatus('listening');
      }

      lastActivityAtRef.current = Date.now();
      const flushed = flushPendingContext(connection);
      if (flushed === 0 && !manualDisconnectRef.current) {
        try {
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
    connect,
    disconnect,
    toggleMute,
    clearError,
    getAudioLevel,
    shareContext,
  };
}
