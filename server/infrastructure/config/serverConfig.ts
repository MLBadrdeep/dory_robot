import type { AssistantProfile, AudioFormat } from '../../domain/assistant.ts';
import { DORY_SCENARIO } from '../../../shared/doryScenario.ts';
import { ConfigError } from '../../domain/errors.ts';
import {
  LIVE_API_VERSIONS,
  type LiveApiVersion,
  type LiveSessionPolicy,
} from '../../domain/liveSession.ts';

export type ClientMode = 'dev' | 'static';

const CLIENT_MODES: readonly ClientMode[] = ['dev', 'static'];

export interface GoogleOAuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly refreshToken: string | null;
  readonly redirectPort: number;
}

export interface ToolsConfig {
  readonly timezone: string;
  readonly maxEmails: number;
  readonly maxCalendarEvents: number;
  readonly maxYouTubeTopVideos: number;
  readonly snippetMaxChars: number;
}

export interface CurriculumConfig {
  /** Null until `npm run curriculum:ingest` creates the File Search store. */
  readonly storeName: string | null;
  readonly model: string;
}

export interface UploadsConfig {
  readonly analysisModel: string;
  readonly maxBytes: number;
  readonly adminPasscode: string;
}

export interface SocialEnvConfig {
  readonly facebookPageId: string | null;
  readonly facebookAccessToken: string | null;
  readonly instagramUserId: string | null;
  readonly instagramAccessToken: string | null;
}

export interface ServerConfig {
  readonly geminiApiKey: string;
  readonly assistant: AssistantProfile;
  readonly live: LiveSessionPolicy;
  readonly audio: AudioFormat;
  readonly server: {
    readonly host: string;
    readonly port: number;
  };
  readonly client: {
    readonly mode: ClientMode;
    readonly devUrl: string;
    readonly distDir: string;
  };
  readonly google: GoogleOAuthConfig;
  readonly tools: ToolsConfig;
  readonly curriculum: CurriculumConfig;
  readonly uploads: UploadsConfig;
  readonly social: SocialEnvConfig;
}

const ADMIN_PASSCODE_PLACEHOLDER = 'your_admin_upload_passcode_here';
const ADMIN_PASSCODE_MIN_LENGTH = 12;

export type EnvSource = Readonly<Record<string, string | undefined>>;

function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads and validates every setting from the environment. There are no
 * defaults in code except ASSISTANT_PERSONA, which defaults to DORY_SCENARIO
 * from shared/doryScenario.ts when omitted or empty.
 */
export function loadServerConfig(env: EnvSource): ServerConfig {
  const problems: string[] = [];

  const text = (key: string): string => {
    const value = env[key]?.trim();
    if (!value) {
      problems.push(`${key} is required`);
      return '';
    }
    return value;
  };

  const positiveInt = (key: string): number => {
    const raw = text(key);
    if (!raw) {
      return 0;
    }
    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) {
      problems.push(`${key} must be a positive integer (got "${raw}")`);
      return 0;
    }
    return value;
  };

  const oneOf = <T extends string>(key: string, allowed: readonly T[]): T => {
    const raw = text(key);
    if (raw && !(allowed as readonly string[]).includes(raw)) {
      problems.push(`${key} must be one of ${allowed.join(', ')} (got "${raw}")`);
    }
    return raw as T;
  };

  const apiKey = text('GEMINI_API_KEY');
  if (apiKey === 'your_gemini_api_key_here') {
    problems.push('GEMINI_API_KEY still has the placeholder value');
  }

  const googleClientId = text('GOOGLE_OAUTH_CLIENT_ID');
  if (googleClientId === 'your_google_oauth_client_id_here') {
    problems.push('GOOGLE_OAUTH_CLIENT_ID still has the placeholder value');
  }

  const googleClientSecret = text('GOOGLE_OAUTH_CLIENT_SECRET');
  if (googleClientSecret === 'your_google_oauth_client_secret_here') {
    problems.push('GOOGLE_OAUTH_CLIENT_SECRET still has the placeholder value');
  }

  const optional = (key: string): string | null => {
    const value = env[key]?.trim();
    return value ? value : null;
  };

  const rawRefreshToken = optional('GOOGLE_OAUTH_REFRESH_TOKEN');
  const refreshToken = rawRefreshToken;

  const curriculumStoreName = optional('CURRICULUM_FILE_SEARCH_STORE');
  if (curriculumStoreName && !curriculumStoreName.startsWith('fileSearchStores/')) {
    problems.push(
      `CURRICULUM_FILE_SEARCH_STORE must look like fileSearchStores/<id> (got "${curriculumStoreName}")`,
    );
  }

  const adminPasscode = text('ADMIN_UPLOAD_PASSCODE');
  if (adminPasscode === ADMIN_PASSCODE_PLACEHOLDER) {
    problems.push('ADMIN_UPLOAD_PASSCODE still has the placeholder value');
  } else if (adminPasscode && adminPasscode.length < ADMIN_PASSCODE_MIN_LENGTH) {
    problems.push(`ADMIN_UPLOAD_PASSCODE must be at least ${ADMIN_PASSCODE_MIN_LENGTH} characters`);
  }

  const timezone = text('APP_TIMEZONE');
  if (timezone && !isValidTimeZone(timezone)) {
    problems.push(`APP_TIMEZONE must be a valid IANA timezone (got "${timezone}")`);
  }

  const config: ServerConfig = {
    geminiApiKey: apiKey,
    assistant: {
      name: text('ASSISTANT_NAME'),
      tagline: text('ASSISTANT_TAGLINE'),
      persona: env.ASSISTANT_PERSONA?.trim() || DORY_SCENARIO,
      voiceName: text('ASSISTANT_VOICE'),
      languageCode: text('ASSISTANT_LANGUAGE_CODE'),
    },
    live: {
      model: text('GEMINI_LIVE_MODEL'),
      apiVersion: oneOf<LiveApiVersion>('GEMINI_API_VERSION', LIVE_API_VERSIONS),
      tokenUses: positiveInt('LIVE_TOKEN_USES'),
      sessionTtlSeconds: positiveInt('LIVE_SESSION_TTL_SECONDS'),
      newSessionWindowSeconds: positiveInt('LIVE_NEW_SESSION_WINDOW_SECONDS'),
    },
    audio: {
      inputSampleRate: positiveInt('AUDIO_INPUT_SAMPLE_RATE'),
      outputSampleRate: positiveInt('AUDIO_OUTPUT_SAMPLE_RATE'),
    },
    server: {
      host: text('SERVER_HOST'),
      port: positiveInt('SERVER_PORT'),
    },
    client: {
      mode: oneOf<ClientMode>('CLIENT_MODE', CLIENT_MODES),
      devUrl: `http://${text('WEB_DEV_HOST')}:${positiveInt('WEB_DEV_PORT')}`,
      distDir: text('CLIENT_DIST_DIR'),
    },
    google: {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      refreshToken,
      redirectPort: positiveInt('GOOGLE_OAUTH_REDIRECT_PORT'),
    },
    tools: {
      timezone,
      maxEmails: positiveInt('TOOLS_MAX_EMAILS'),
      maxCalendarEvents: positiveInt('TOOLS_MAX_CALENDAR_EVENTS'),
      maxYouTubeTopVideos: positiveInt('TOOLS_MAX_YOUTUBE_TOP_VIDEOS'),
      snippetMaxChars: positiveInt('TOOLS_SNIPPET_MAX_CHARS'),
    },
    curriculum: {
      storeName: curriculumStoreName,
      model: text('CURRICULUM_MODEL'),
    },
    uploads: {
      analysisModel: text('FILE_ANALYSIS_MODEL'),
      maxBytes: positiveInt('UPLOAD_MAX_BYTES'),
      adminPasscode,
    },
    social: {
      facebookPageId: optional('META_FACEBOOK_PAGE_ID'),
      facebookAccessToken: optional('META_FACEBOOK_ACCESS_TOKEN'),
      instagramUserId: optional('META_INSTAGRAM_USER_ID'),
      instagramAccessToken: optional('META_INSTAGRAM_ACCESS_TOKEN'),
    },
  };

  if (problems.length > 0) {
    throw new ConfigError(problems);
  }
  return config;
}
