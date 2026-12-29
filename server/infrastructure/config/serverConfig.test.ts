import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { DORY_SCENARIO } from '../../../shared/doryScenario.ts';
import { ConfigError } from '../../domain/errors.ts';
import { loadServerConfig, type EnvSource } from './serverConfig.ts';

const VALID_ENV: EnvSource = {
  GEMINI_API_KEY: 'test-key',
  GOOGLE_OAUTH_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
  GOOGLE_OAUTH_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_OAUTH_REFRESH_TOKEN: '',
  GOOGLE_OAUTH_REDIRECT_PORT: '8788',
  ASSISTANT_NAME: 'دوري',
  ASSISTANT_TAGLINE: 'مساعدتك المصرية',
  ASSISTANT_PERSONA: 'إنتي دوري.\nاتكلمي مصري.',
  ASSISTANT_VOICE: 'Aoede',
  ASSISTANT_LANGUAGE_CODE: 'ar',
  GEMINI_LIVE_MODEL: 'gemini-3.8-live',
  GEMINI_API_VERSION: 'v1alpha',
  LIVE_TOKEN_USES: '1',
  LIVE_SESSION_TTL_SECONDS: '1800',
  LIVE_NEW_SESSION_WINDOW_SECONDS: '60',
  AUDIO_INPUT_SAMPLE_RATE: '16000',
  AUDIO_OUTPUT_SAMPLE_RATE: '24000',
  SERVER_HOST: 'localhost',
  SERVER_PORT: '8787',
  WEB_DEV_HOST: 'localhost',
  WEB_DEV_PORT: '5173',
  CLIENT_MODE: 'dev',
  CLIENT_DIST_DIR: 'dist',
  APP_TIMEZONE: 'Africa/Cairo',
  TOOLS_MAX_EMAILS: '5',
  TOOLS_MAX_CALENDAR_EVENTS: '10',
  TOOLS_MAX_YOUTUBE_TOP_VIDEOS: '5',
  TOOLS_SNIPPET_MAX_CHARS: '140',
  CURRICULUM_MODEL: 'gemini-3.8-flash',
  CURRICULUM_FILE_SEARCH_STORE: '',
  FILE_ANALYSIS_MODEL: 'gemini-3.8-flash',
  UPLOAD_MAX_BYTES: '4000000',
  ADMIN_UPLOAD_PASSCODE: 'test-passcode-123456',
};

// GOOGLE_OAUTH_REFRESH_TOKEN, CURRICULUM_FILE_SEARCH_STORE and ASSISTANT_PERSONA are optional.
const REQUIRED_KEY_COUNT = Object.keys(VALID_ENV).length - 3;

function expectProblems(env: EnvSource): readonly string[] {
  try {
    loadServerConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigError);
    return (error as ConfigError).problems;
  }
  throw new Error('expected loadServerConfig to throw');
}

describe('loadServerConfig', () => {
  it('maps a complete environment to typed config', () => {
    const config = loadServerConfig({
      ...VALID_ENV,
      GOOGLE_OAUTH_REFRESH_TOKEN: '1//test-refresh-token',
    });

    expect(config.assistant).toEqual({
      name: 'دوري',
      tagline: 'مساعدتك المصرية',
      persona: 'إنتي دوري.\nاتكلمي مصري.',
      voiceName: 'Aoede',
      languageCode: 'ar',
    });
    expect(config.live).toEqual({
      model: 'gemini-3.8-live',
      apiVersion: 'v1alpha',
      tokenUses: 1,
      sessionTtlSeconds: 1800,
      newSessionWindowSeconds: 60,
    });
    expect(config.audio).toEqual({ inputSampleRate: 16000, outputSampleRate: 24000 });
    expect(config.server).toEqual({ host: 'localhost', port: 8787 });
    expect(config.client).toEqual({ mode: 'dev', devUrl: 'http://localhost:5173', distDir: 'dist' });
    expect(config.google).toEqual({
      clientId: 'test-client-id.apps.googleusercontent.com',
      clientSecret: 'test-client-secret',
      refreshToken: '1//test-refresh-token',
      redirectPort: 8788,
    });
    expect(config.tools).toEqual({
      timezone: 'Africa/Cairo',
      maxEmails: 5,
      maxCalendarEvents: 10,
      maxYouTubeTopVideos: 5,
      snippetMaxChars: 140,
    });
    expect(config.curriculum).toEqual({ storeName: null, model: 'gemini-3.8-flash' });
    expect(config.uploads).toEqual({
      analysisModel: 'gemini-3.8-flash',
      maxBytes: 4000000,
      adminPasscode: 'test-passcode-123456',
    });
    expect(config.social).toEqual({
      facebookPageId: null,
      facebookAccessToken: null,
      instagramUserId: null,
      instagramAccessToken: null,
    });
  });

  it('accepts a File Search store name and rejects malformed ones', () => {
    expect(
      loadServerConfig({ ...VALID_ENV, CURRICULUM_FILE_SEARCH_STORE: 'fileSearchStores/abc-123' }).curriculum
        .storeName,
    ).toBe('fileSearchStores/abc-123');
    expect(expectProblems({ ...VALID_ENV, CURRICULUM_FILE_SEARCH_STORE: 'abc' })).toEqual([
      'CURRICULUM_FILE_SEARCH_STORE must look like fileSearchStores/<id> (got "abc")',
    ]);
  });

  it('requires a strong, non-placeholder ADMIN_UPLOAD_PASSCODE', () => {
    expect(expectProblems({ ...VALID_ENV, ADMIN_UPLOAD_PASSCODE: 'short' })).toEqual([
      'ADMIN_UPLOAD_PASSCODE must be at least 12 characters',
    ]);
    expect(
      expectProblems({ ...VALID_ENV, ADMIN_UPLOAD_PASSCODE: 'your_admin_upload_passcode_here' }),
    ).toEqual(['ADMIN_UPLOAD_PASSCODE still has the placeholder value']);
  });

  it('defaults assistant persona to DORY_SCENARIO when ASSISTANT_PERSONA is omitted or blank', () => {
    const withoutPersona = { ...VALID_ENV };
    delete withoutPersona.ASSISTANT_PERSONA;

    expect(loadServerConfig(withoutPersona).assistant.persona).toBe(DORY_SCENARIO);
    expect(loadServerConfig({ ...VALID_ENV, ASSISTANT_PERSONA: '   ' }).assistant.persona).toBe(
      DORY_SCENARIO,
    );
    expect(loadServerConfig(VALID_ENV).assistant.persona).toBe('إنتي دوري.\nاتكلمي مصري.');
  });

  it('allows GOOGLE_OAUTH_REFRESH_TOKEN to be omitted or blank before auth', () => {
    const config = loadServerConfig(VALID_ENV);
    expect(config.google.refreshToken).toBeNull();
  });

  it('has no defaults: reports every missing key at once', () => {
    const problems = expectProblems({});

    expect(problems).toContain('GEMINI_API_KEY is required');
    expect(problems).toContain('GOOGLE_OAUTH_CLIENT_ID is required');
    expect(problems).toContain('GOOGLE_OAUTH_CLIENT_SECRET is required');
    expect(problems).toContain('APP_TIMEZONE is required');
    expect(problems).toContain('TOOLS_MAX_EMAILS is required');
    expect(problems.length).toBe(REQUIRED_KEY_COUNT);
  });

  it('treats blank values as missing', () => {
    expect(expectProblems({ ...VALID_ENV, ASSISTANT_VOICE: '   ' })).toEqual([
      'ASSISTANT_VOICE is required',
    ]);
  });

  it('rejects placeholder secret values', () => {
    expect(
      expectProblems({
        ...VALID_ENV,
        GEMINI_API_KEY: 'your_gemini_api_key_here',
        GOOGLE_OAUTH_CLIENT_ID: 'your_google_oauth_client_id_here',
        GOOGLE_OAUTH_CLIENT_SECRET: 'your_google_oauth_client_secret_here',
      }),
    ).toEqual([
      'GEMINI_API_KEY still has the placeholder value',
      'GOOGLE_OAUTH_CLIENT_ID still has the placeholder value',
      'GOOGLE_OAUTH_CLIENT_SECRET still has the placeholder value',
    ]);
  });

  it('rejects non-positive or non-integer numbers', () => {
    const problems = expectProblems({
      ...VALID_ENV,
      SERVER_PORT: 'abc',
      LIVE_TOKEN_USES: '0',
      TOOLS_MAX_EMAILS: '-1',
    });

    expect(problems).toEqual([
      'LIVE_TOKEN_USES must be a positive integer (got "0")',
      'SERVER_PORT must be a positive integer (got "abc")',
      'TOOLS_MAX_EMAILS must be a positive integer (got "-1")',
    ]);
  });

  it('rejects invalid APP_TIMEZONE values', () => {
    expect(expectProblems({ ...VALID_ENV, APP_TIMEZONE: 'Mars/Olympus_Mons' })).toEqual([
      'APP_TIMEZONE must be a valid IANA timezone (got "Mars/Olympus_Mons")',
    ]);
  });

  it('rejects unknown enum values', () => {
    const problems = expectProblems({ ...VALID_ENV, GEMINI_API_VERSION: 'v2', CLIENT_MODE: 'prod' });

    expect(problems).toEqual([
      'GEMINI_API_VERSION must be one of v1alpha, v1beta (got "v2")',
      'CLIENT_MODE must be one of dev, static (got "prod")',
    ]);
  });

  it('does not mutate the environment object', () => {
    const env = { ...VALID_ENV };
    const snapshot = structuredClone(env);
    loadServerConfig(env);

    expect(env).toEqual(snapshot);
  });

  it('.env.example defines every required key (only placeholders are left to fill)', () => {
    const example = parseEnv(readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8'));

    expect(expectProblems(example)).toEqual([
      'GEMINI_API_KEY still has the placeholder value',
      'GOOGLE_OAUTH_CLIENT_ID still has the placeholder value',
      'GOOGLE_OAUTH_CLIENT_SECRET still has the placeholder value',
      'ADMIN_UPLOAD_PASSCODE still has the placeholder value',
    ]);
  });
});
