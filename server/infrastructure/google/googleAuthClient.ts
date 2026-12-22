import { auth as googleAuth } from 'googleapis/build/src/apis/gmail/index.js';
import { GoogleAuthMissingError } from '../../domain/errors.ts';
import type { GoogleOAuthConfig } from '../config/serverConfig.ts';

export const GOOGLE_READONLY_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
  'https://www.googleapis.com/auth/youtube.readonly',
] as const;

export type OAuth2ClientInstance = InstanceType<typeof googleAuth.OAuth2>;

/**
 * Creates a factory returning an authenticated Google OAuth2 client.
 * Throws GoogleAuthMissingError when GOOGLE_OAUTH_REFRESH_TOKEN is not yet set.
 */
export function createGoogleAuthClient(
  config: GoogleOAuthConfig,
): () => OAuth2ClientInstance {
  return () => {
    if (!config.refreshToken) {
      throw new GoogleAuthMissingError();
    }

    const redirectUri = `http://127.0.0.1:${config.redirectPort}/oauth2callback`;
    const client = new googleAuth.OAuth2(config.clientId, config.clientSecret, redirectUri);
    client.setCredentials({ refresh_token: config.refreshToken });
    return client;
  };
}
