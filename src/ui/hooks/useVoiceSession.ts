import { useCallback, useEffect, useRef, useState } from 'react';
import type { CurriculumGrade, PublicAssistantProfile } from '../../../shared/apiContract.ts';
import type {
  AudioInput,
  AudioOutput,
  ClientDeps,
  LiveConnection,
  ToolCallInvocation,
  ToolCallResponse,
} from '../../application/ports.ts';
import { isSessionActive, type SessionStatus } from '../../domain/sessionStatus.ts';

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
 * token from our server, live connection, mic input, speaker output, and tool calls.
 */
export function useVoiceSession(
  deps: ClientDeps,
  profile: PublicAssistantProfile,
  grade: CurriculumGrade | null = null,
): VoiceSessionState {
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTools, setActiveTools] = useState<readonly string[]>([]);

  const statusRef = useRef<SessionStatus>('idle');
  const mutedRef = useRef(false);
  const connectionRef = useRef<LiveConnection | null>(null);
  const inputRef = useRef<AudioInput | null>(null);
  const outputRef = useRef<AudioOutput | null>(null);
  const inputLevelRef = useRef(0);
  const manualDisconnectRef = useRef(false);
  const activeToolCallsRef = useRef<Map<string, string>>(new Map());
  const toolBatchSeqRef = useRef(0);
  const pendingContextRef = useRef<string[]>([]);

  const flushPendingContext = useCallback((connection: LiveConnection) => {
    const pending = pendingContextRef.current;
    pendingContextRef.current = [];
    for (const text of pending) {
      try {
        connection.sendText(text);
      } catch {
        // Socket may already be closing.
      }
    }
  }, []);

  const updateStatus = useCallback((next: SessionStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const syncActiveTools = useCallback(() => {
    setActiveTools(Array.from(new Set(activeToolCallsRef.current.values())));
  }, []);

  const cleanupResources = useCallback(async () => {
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
              const result = await deps.api.callTool(call.name, call.args);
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
    setError(null);
    mutedRef.current = false;
    setMuted(false);
    updateStatus('connecting');

    // Create and resume the output context synchronously inside the user gesture.
    const output = deps.createAudioOutput(profile.audio.outputSampleRate, (playing) => {
      if (manualDisconnectRef.current || !isSessionActive(statusRef.current)) {
        return;
      }
      updateStatus(playing ? 'speaking' : 'listening');
    });
    outputRef.current = output;
    const resumed = output.resume();

    try {
      await resumed;
      const grant = await deps.api.createLiveSession(grade);
      if (manualDisconnectRef.current) {
        await cleanupResources();
        return;
      }

      const connection = await deps.connector.connect(grant, {
        onOpen: () => {
          if (!manualDisconnectRef.current) {
            updateStatus('listening');
          }
        },
        onAudio: (base64) => {
          if (!manualDisconnectRef.current) {
            output.enqueueBase64Pcm(base64);
          }
        },
        onToolCall: (calls) => {
          const active = connectionRef.current;
          if (!manualDisconnectRef.current && active) {
            void handleToolCalls(calls, active);
          }
        },
        onInterrupted: () => output.interrupt(),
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
      flushPendingContext(connection);
    } catch (err) {
      await cleanupResources();
      if (!manualDisconnectRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to start the voice session.');
        updateStatus('error');
      }
    }
  }, [cleanupResources, deps, fail, flushPendingContext, grade, handleToolCalls, profile, updateStatus]);

  const shareContext = useCallback((text: string): boolean => {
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
