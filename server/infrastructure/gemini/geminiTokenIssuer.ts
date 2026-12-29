import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  Type,
  type FunctionDeclaration,
} from '@google/genai';
import type { LiveTokenIssuer } from '../../application/ports.ts';
import { CURRICULUM_SUBJECTS } from '../../domain/curriculum.ts';
import { TokenIssuerError } from '../../domain/errors.ts';
import type { LiveEnabledTools, LiveTokenRequest } from '../../domain/liveSession.ts';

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
  {
    name: 'save_child_profile',
    description:
      'Saves or updates the child profile on this device so Dory remembers their name, gender, grade, likes, favorite games, and friends in every future call. Call it immediately whenever the child shares or corrects any of these details.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'The child first name or nickname.' },
        gender: { type: Type.STRING, enum: ['boy', 'girl'], description: 'Whether the child is a boy or girl.' },
        grade: { type: Type.INTEGER, description: 'Primary grade 1 to 6.' },
        likes: { type: Type.STRING, description: 'Things the child loves (subjects, hobbies, animals, foods, topics).' },
        favoriteGames: { type: Type.STRING, description: 'Games the child always plays.' },
        friends: { type: Type.STRING, description: 'Names of the child friends.' },
      },
    },
  },
  {
    name: 'social_list_posts',
    description:
      'Lists recent posts from the connected Facebook Page or Instagram Professional account so Dory can read or discuss them before liking.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        platform: { type: Type.STRING, enum: ['facebook', 'instagram'], description: 'Social platform to read.' },
        limit: { type: Type.INTEGER, description: 'How many recent posts to return (1 to 10).' },
      },
      required: ['platform'],
    },
  },
  {
    name: 'social_create_post',
    description:
      'Writes and publishes a post on the connected Facebook Page or Instagram Professional account. MANDATORY: read the exact post text aloud and get explicit verbal confirmation first, then pass confirmed=true. Instagram requires a public HTTPS imageUrl.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        platform: { type: Type.STRING, enum: ['facebook', 'instagram'], description: 'Target platform.' },
        message: { type: Type.STRING, description: 'Kid-safe post caption/text in Arabic or English.' },
        imageUrl: { type: Type.STRING, description: 'Public HTTPS image URL (required for Instagram, optional for Facebook).' },
        confirmed: { type: Type.BOOLEAN, description: 'Must be true ONLY after the user explicitly approves publishing this exact text.' },
      },
      required: ['platform', 'message', 'confirmed'],
    },
  },
  {
    name: 'social_like_post',
    description:
      'Likes a post on the connected Facebook Page by postId. Note: Meta official Instagram Graph API does not allow automated likes on Instagram.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        platform: { type: Type.STRING, enum: ['facebook', 'instagram'], description: 'Target platform (likes supported on facebook).' },
        postId: { type: Type.STRING, description: 'The ID of the post returned by social_list_posts.' },
      },
      required: ['platform', 'postId'],
    },
  },
  {
    name: 'play_media',
    description:
      'Searches the internet and plays real Quran recitations (all 114 surahs, direct MP3 from famous reciters including Minshawi Muallim for kids) or kid-safe songs, nasheeds, and cartoon/educational music right inside the app.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: {
          type: Type.STRING,
          enum: ['quran', 'song'],
          description: 'Use quran for Quran surahs/recitations, song for kids songs/nasheeds/music.',
        },
        query: {
          type: Type.STRING,
          description:
            'Surah name/number (e.g. "سورة الكهف", "آية الكرسي", "الإخلاص") or song/nasheed search query (e.g. "أغنية يا طيبة للأطفال", "أناشيد طيور الجنة").',
        },
        reciter: {
          type: Type.STRING,
          description:
            'Optional Quran reciter name (e.g. "العفاسي", "المنشاوي المعلم", "المنشاوي", "الحصري", "عبد الباسط", "ماهر المعيقلي").',
        },
      },
      required: ['kind', 'query'],
    },
  },
  {
    name: 'stop_media',
    description:
      'Stops and closes the currently playing Quran recitation or song player immediately when the user asks to stop, close, or pause.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

const GOOGLE_TOOL_NAMES = new Set([
  'get_unread_emails',
  'get_calendar_events',
  'get_youtube_analytics',
]);
const SOCIAL_TOOL_NAMES = new Set([
  'social_list_posts',
  'social_create_post',
  'social_like_post',
]);

/** Filters optional tool declarations so Gemini Live processes only connected integrations. */
export function selectToolDeclarations(enabledTools?: LiveEnabledTools): FunctionDeclaration[] {
  if (!enabledTools) {
    return DORY_TOOL_DECLARATIONS;
  }
  return DORY_TOOL_DECLARATIONS.filter((tool) => {
    const name = tool.name ?? '';
    if (!enabledTools.google && GOOGLE_TOOL_NAMES.has(name)) {
      return false;
    }
    if (!enabledTools.social && SOCIAL_TOOL_NAMES.has(name)) {
      return false;
    }
    return true;
  });
}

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
              realtimeInputConfig: {
                automaticActivityDetection: {
                  startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
                  endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                  prefixPaddingMs: 140,
                  silenceDurationMs: 680,
                },
              },
              tools: [{ functionDeclarations: selectToolDeclarations(request.enabledTools) }],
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
