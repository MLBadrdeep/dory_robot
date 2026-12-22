import { calendar as createCalendarClient } from 'googleapis/build/src/apis/calendar/index.js';
import type { CalendarReader } from '../../application/ports.ts';
import { GoogleAuthMissingError, GoogleUpstreamError } from '../../domain/errors.ts';
import type { RawCalendarEvent } from '../../domain/googleTools.ts';
import type { OAuth2ClientInstance } from './googleAuthClient.ts';

/**
 * Driven adapter: reads upcoming Google Calendar events from the user's primary calendar.
 */
export function createCalendarAdapter(getAuth: () => OAuth2ClientInstance): CalendarReader {
  return {
    async listEvents({ timeMin, timeMax, timeZone, maxResults }): Promise<readonly RawCalendarEvent[]> {
      try {
        const auth = getAuth();
        const calendar = createCalendarClient({ version: 'v3', auth });

        const response = await calendar.events.list({
          calendarId: 'primary',
          timeMin,
          timeMax,
          timeZone,
          maxResults,
          singleEvents: true,
          orderBy: 'startTime',
        });

        const items = response.data.items ?? [];
        return items.map((item) => ({
          title: item.summary ?? '',
          start: item.start?.dateTime ?? item.start?.date ?? '',
          end: item.end?.dateTime ?? item.end?.date ?? '',
          location: item.location ?? null,
        }));
      } catch (error) {
        if (error instanceof GoogleAuthMissingError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : 'Calendar request failed.';
        throw new GoogleUpstreamError(`Calendar error: ${message}`);
      }
    },
  };
}
