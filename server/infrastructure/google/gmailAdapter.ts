import { gmail as createGmailClient } from 'googleapis/build/src/apis/gmail/index.js';
import type { GmailReader } from '../../application/ports.ts';
import { GoogleAuthMissingError, GoogleUpstreamError } from '../../domain/errors.ts';
import type { RawEmail } from '../../domain/googleTools.ts';
import type { OAuth2ClientInstance } from './googleAuthClient.ts';

/**
 * Driven adapter: reads unread Gmail messages via the official googleapis SDK.
 */
export function createGmailAdapter(getAuth: () => OAuth2ClientInstance): GmailReader {
  return {
    async listUnread(maxResults: number): Promise<readonly RawEmail[]> {
      try {
        const auth = getAuth();
        const gmail = createGmailClient({ version: 'v1', auth });

        const listResponse = await gmail.users.messages.list({
          userId: 'me',
          q: 'is:unread',
          maxResults,
        });

        const messageRefs = listResponse.data.messages ?? [];
        const ids = messageRefs
          .map((item) => item.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0);

        if (ids.length === 0) {
          return [];
        }

        const details = await Promise.all(
          ids.map((id) =>
            gmail.users.messages.get({
              userId: 'me',
              id,
              format: 'metadata',
              metadataHeaders: ['From', 'Subject', 'Date'],
            }),
          ),
        );

        return details.map((res) => {
          const data = res.data;
          const headers = new Map<string, string>();
          for (const header of data.payload?.headers ?? []) {
            if (header.name && header.value) {
              headers.set(header.name.toLowerCase(), header.value);
            }
          }

          const internalMs = data.internalDate ? Number(data.internalDate) : Number.NaN;
          const fallbackDate = Number.isFinite(internalMs) ? new Date(internalMs).toISOString() : '';

          return {
            from: headers.get('from') ?? '',
            subject: headers.get('subject') ?? '',
            snippet: data.snippet ?? '',
            receivedAt: headers.get('date') ?? fallbackDate,
          };
        });
      } catch (error) {
        if (error instanceof GoogleAuthMissingError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : 'Gmail request failed.';
        throw new GoogleUpstreamError(`Gmail error: ${message}`);
      }
    },
  };
}
