import type {
  RawCalendarEvent,
  RawEmail,
  RawYouTubeAnalytics,
} from '../domain/googleTools.ts';
import type { LiveTokenRequest } from '../domain/liveSession.ts';

/** Driven port: something that can mint a short-lived live session token. */
export interface LiveTokenIssuer {
  issue(request: LiveTokenRequest): Promise<string>;
}

/** Driven port: current time (injected so expiry and date windows are testable). */
export type Clock = () => Date;

/** Driven port: reads unread messages from Gmail. */
export interface GmailReader {
  listUnread(maxResults: number): Promise<readonly RawEmail[]>;
}

/** Driven port: reads calendar events in a time window. */
export interface CalendarReader {
  listEvents(params: {
    readonly timeMin: string;
    readonly timeMax: string;
    readonly timeZone: string;
    readonly maxResults: number;
  }): Promise<readonly RawCalendarEvent[]>;
}

/** Driven port: reads YouTube channel analytics and top videos for a date range. */
export interface YouTubeAnalyticsReader {
  getAnalytics(params: {
    readonly startDate: string;
    readonly endDate: string;
    readonly topVideoLimit: number;
  }): Promise<RawYouTubeAnalytics>;
}
