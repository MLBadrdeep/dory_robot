import { GoogleGenAI, Modality, type LiveServerMessage } from '@google/genai';
import type {
  LiveConnection,
  LiveConnector,
  ToolCallInvocation,
  ToolCallResponse,
} from '../../application/ports.ts';

/**
 * Driven adapter: opens a Gemini Live session with an ephemeral token.
 * Persona, voice, language, and tool declarations are locked into the token by the server.
 */
export function createGeminiLiveConnector(): LiveConnector {
  return {
    async connect(grant, handlers): Promise<LiveConnection> {
      const ai = new GoogleGenAI({
        apiKey: grant.token,
        httpOptions: { apiVersion: grant.apiVersion },
      });

      const session = await ai.live.connect({
        model: grant.model,
        config: { responseModalities: [Modality.AUDIO] },
        callbacks: {
          onopen: handlers.onOpen,
          onmessage: (message: LiveServerMessage) => {
            const rawCalls = message.toolCall?.functionCalls;
            if (rawCalls && rawCalls.length > 0) {
              const invocations: ToolCallInvocation[] = rawCalls
                .filter((call): call is typeof call & { name: string } => typeof call.name === 'string')
                .map((call, index) => ({
                  id: call.id ?? `${call.name}-${index}`,
                  name: call.name,
                  args: call.args ?? {},
                }));
              if (invocations.length > 0) {
                handlers.onToolCall(invocations);
              }
            }

            if (message.serverContent?.interrupted) {
              handlers.onInterrupted();
              return;
            }
            for (const part of message.serverContent?.modelTurn?.parts ?? []) {
              const data = part.inlineData;
              if (data?.data && (!data.mimeType || data.mimeType.startsWith('audio/pcm'))) {
                handlers.onAudio(data.data);
              }
            }
          },
          onerror: (event: ErrorEvent) => handlers.onError(event.message || 'Live connection error.'),
          onclose: (event: CloseEvent) => handlers.onClose(event.code, event.reason),
        },
      });

      return {
        sendAudio(base64Pcm, sampleRate) {
          session.sendRealtimeInput({
            audio: { data: base64Pcm, mimeType: `audio/pcm;rate=${sampleRate}` },
          });
        },
        sendText(text: string) {
          session.sendRealtimeInput({ text });
        },
        sendToolResponses(responses: readonly ToolCallResponse[]) {
          session.sendToolResponse({
            functionResponses: responses.map((item) => ({
              id: item.id,
              name: item.name,
              response: { ...item.response },
            })),
          });
        },
        close() {
          session.close();
        },
      };
    },
  };
}
