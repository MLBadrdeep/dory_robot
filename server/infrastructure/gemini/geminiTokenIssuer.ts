import { GoogleGenAI, Modality, Type, type FunctionDeclaration } from '@google/genai';
import type { LiveTokenIssuer } from '../../application/ports.ts';
import { CURRICULUM_SUBJECTS } from '../../domain/curriculum.ts';
import { TokenIssuerError } from '../../domain/errors.ts';
import type { LiveTokenRequest } from '../../domain/liveSession.ts';

export const DORY_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_unread_emails',
    description:
      'Reads the latest unread emails from the user Gmail inbox (sender, subject, one-line snippet, received time).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxResults: {
          type: Type.INTEGER,
          description: 'Maximum number of unread emails to return.',
        },
      },
    },
  },
  {
    name: 'get_calendar_events',
    description:
      'Lists upcoming events from the user primary Google Calendar in the configured local timezone.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        range: {
          type: Type.STRING,
          enum: ['today', 'tomorrow', 'week'],
          description: 'Time window to inspect: today, tomorrow, or week.',
        },
      },
      required: ['range'],
    },
  },
  {
    name: 'get_youtube_analytics',
    description:
      'Gets YouTube Analytics totals (views, watch time hours, subscribers gained/lost) and top 5 videos for the user own channel.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          enum: ['7d', '28d', '90d'],
          description: 'Lookback window: 7d, 28d, or 90d.',
        },
      },
      required: ['period'],
    },
  },
  {
    name: 'search_curriculum',
    description:
      'Searches the official Egyptian Ministry of Education primary textbooks (grades 1-6, both Arabic and English editions: Arabic, English, Math AR/EN, Science AR/EN, Social Studies, ICT, Islamic and Christian religious education) and returns a short grounded answer with the book it came from. Use it for any lesson, homework or study question before answering.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description:
            'The student question, written clearly in Arabic or English matching the textbook language (preserve key English terms for English, Math EN, or Science EN questions).',
        },
        grade: {
          type: Type.INTEGER,
          description: 'Student primary grade: 1, 2, 3, 4, 5 or 6.',
        },
        subject: {
          type: Type.STRING,
          enum: [...CURRICULUM_SUBJECTS],
          description: 'Optional subject to narrow the search when it is clear from the question.',
        },
      },
      required: ['question', 'grade'],
    },
  },
];

/**
 * Driven adapter: mints Gemini Live ephemeral tokens whose session config
 * (persona, voice, language, and read-only Google tool declarations) is locked server-side.
 */
export function createGeminiTokenIssuer(apiKey: string): LiveTokenIssuer {
  return {
    async issue(request: LiveTokenRequest): Promise<string> {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: request.apiVersion } });

      const authToken = await ai.authTokens.create({
        config: {
          uses: request.uses,
          expireTime: request.expireTime.toISOString(),
          newSessionExpireTime: request.newSessionExpireTime.toISOString(),
          liveConnectConstraints: {
            model: request.model,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction: request.systemInstruction,
              speechConfig: {
                languageCode: request.languageCode,
                voiceConfig: { prebuiltVoiceConfig: { voiceName: request.voiceName } },
              },
              tools: [{ functionDeclarations: DORY_TOOL_DECLARATIONS }],
            },
          },
        },
      });

      if (!authToken.name) {
        throw new TokenIssuerError('Gemini returned an empty ephemeral token.');
      }
      return authToken.name;
    },
  };
}
