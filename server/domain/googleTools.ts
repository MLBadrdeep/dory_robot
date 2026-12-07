import { TOOL_NAMES, type ToolName } from '../../shared/apiContract.ts';

export { TOOL_NAMES, type ToolName };

export type CalendarRange = 'today' | 'tomorrow' | 'week';
export type YouTubePeriod = '7d' | '28d' | '90d';

export interface ToolLimits {
  readonly timezone: string;
  readonly maxEmails: number;
  readonly maxCalendarEvents: number;
  readonly maxYouTubeTopVideos: number;
  readonly snippetMaxChars: number;
}

export interface RawEmail {
  readonly from: string;
  readonly subject: string;
  readonly snippet: string;
  readonly receivedAt: string;
}

export interface UnreadEmail {
  readonly from: string;
  readonly subject: string;
  readonly snippet: string;
  readonly receivedAt: string;
}

export interface RawCalendarEvent {
  readonly title: string;
  readonly start: string;
  readonly end: string;
  readonly location: string | null;
}

export interface CalendarEvent {
  readonly title: string;
  readonly start: string;
  readonly end: string;
  readonly location: string;
}

export interface RawTopVideo {
  readonly title: string;
  readonly views: number;
}

export interface RawYouTubeAnalytics {
  readonly views: number;
  readonly estimatedMinutesWatched: number;
  readonly subscribersGained: number;
  readonly subscribersLost: number;
  readonly topVideos: readonly RawTopVideo[];
}

export interface TopVideo {
  readonly title: string;
  readonly views: number;
}

export interface YouTubeAnalyticsSummary {
  readonly views: number;
  readonly watchTimeHours: number;
  readonly subscribersGained: number;
  readonly subscribersLost: number;
  readonly topVideos: readonly TopVideo[];
}

/** Type guard checking whether a string is a registered Bakeeza tool name. */
export function isToolName(value: string): value is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(value);
}

/** Collapses all whitespace/newlines into a single line and truncates cleanly. */
export function collapseAndTruncate(text: string, maxChars: number): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (maxChars <= 0 || singleLine.length <= maxChars) {
    return singleLine;
  }
  if (maxChars === 1) {
    return '…';
  }
  return `${singleLine.slice(0, maxChars - 1)}…`;
}

/** Formats an ISO timestamp in `timeZone` (`YYYY-MM-DD HH:mm`), preserving date-only strings. */
export function formatInTimeZone(isoOrDate: string | Date, timeZone: string): string {
  if (typeof isoOrDate === 'string') {
    const trimmed = isoOrDate.trim();
    if (!trimmed) {
      return '';
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return trimmed;
    }
    return formatDateParts(parsed, timeZone);
  }
  return formatDateParts(isoOrDate, timeZone);
}

function formatDateParts(date: Date, timeZone: string): string {
  const parts = getParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}

interface CalendarDateParts {
  readonly year: string;
  readonly month: string;
  readonly day: string;
  readonly hour: string;
  readonly minute: string;
  readonly second: string;
}

function getParts(date: Date, timeZone: string): CalendarDateParts {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const byType = new Map<string, string>();
  for (const part of formatter.formatToParts(date)) {
    byType.set(part.type, part.value);
  }
  return {
    year: byType.get('year') ?? '1970',
    month: byType.get('month') ?? '01',
    day: byType.get('day') ?? '01',
    hour: byType.get('hour') ?? '00',
    minute: byType.get('minute') ?? '00',
    second: byType.get('second') ?? '00',
  };
}

function addCalendarDays(year: number, month: number, day: number, deltaDays: number): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function zonedMidnightToUtc(year: number, month: number, day: number, timeZone: string): Date {
  const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let candidate = targetUtc;
  for (let i = 0; i < 2; i += 1) {
    const p = getParts(new Date(candidate), timeZone);
    const seenUtc = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second),
    );
    candidate -= seenUtc - targetUtc;
  }
  return new Date(candidate);
}

/** Computes `[timeMin, timeMax]` RFC3339 boundaries in `timeZone`. */
export function computeCalendarWindow(
  range: CalendarRange,
  now: Date,
  timeZone: string,
): { readonly timeMin: string; readonly timeMax: string } {
  const today = getParts(now, timeZone);
  const y = Number(today.year);
  const m = Number(today.month);
  const d = Number(today.day);

  const startOffset = range === 'tomorrow' ? 1 : 0;
  const durationDays = range === 'week' ? 7 : 1;

  const startDay = addCalendarDays(y, m, d, startOffset);
  const endDay = addCalendarDays(startDay.year, startDay.month, startDay.day, durationDays);

  return {
    timeMin: zonedMidnightToUtc(startDay.year, startDay.month, startDay.day, timeZone).toISOString(),
    timeMax: zonedMidnightToUtc(endDay.year, endDay.month, endDay.day, timeZone).toISOString(),
  };
}

const PERIOD_DAYS: Record<YouTubePeriod, number> = {
  '7d': 7,
  '28d': 28,
  '90d': 90,
};

/** Computes inclusive `YYYY-MM-DD` bounds for YouTube Analytics in `timeZone`. */
export function computeYouTubeDateRange(
  period: YouTubePeriod,
  now: Date,
  timeZone: string,
): { readonly startDate: string; readonly endDate: string } {
  const today = getParts(now, timeZone);
  const y = Number(today.year);
  const m = Number(today.month);
  const d = Number(today.day);

  const start = addCalendarDays(y, m, d, -(PERIOD_DAYS[period] - 1));
  const pad2 = (n: number): string => String(n).padStart(2, '0');

  return {
    startDate: `${start.year}-${pad2(start.month)}-${pad2(start.day)}`,
    endDate: `${today.year}-${today.month}-${today.day}`,
  };
}

/** Shapes raw unread emails into compact single-line records capped by `limits.maxEmails`. */
export function shapeUnreadEmails(
  raw: readonly RawEmail[],
  limits: ToolLimits,
): readonly UnreadEmail[] {
  return raw.slice(0, limits.maxEmails).map((email) => ({
    from: collapseAndTruncate(email.from || 'Unknown sender', limits.snippetMaxChars),
    subject: collapseAndTruncate(email.subject || '(No subject)', limits.snippetMaxChars),
    snippet: collapseAndTruncate(email.snippet, limits.snippetMaxChars),
    receivedAt: formatInTimeZone(email.receivedAt, limits.timezone),
  }));
}

/** Shapes raw calendar events into compact records formatted in `limits.timezone`. */
export function shapeCalendarEvents(
  raw: readonly RawCalendarEvent[],
  limits: ToolLimits,
): readonly CalendarEvent[] {
  return raw.slice(0, limits.maxCalendarEvents).map((event) => ({
    title: collapseAndTruncate(event.title || '(Untitled event)', limits.snippetMaxChars),
    start: formatInTimeZone(event.start, limits.timezone),
    end: formatInTimeZone(event.end, limits.timezone),
    location: event.location ? collapseAndTruncate(event.location, limits.snippetMaxChars) : '',
  }));
}

/** Shapes raw YouTube channel analytics into compact voice-ready numbers and top videos. */
export function shapeYouTubeAnalytics(
  raw: RawYouTubeAnalytics,
  limits: ToolLimits,
): YouTubeAnalyticsSummary {
  const watchTimeHours = Math.round((raw.estimatedMinutesWatched / 60) * 10) / 10;
  const topVideos = raw.topVideos
    .toSorted((a, b) => b.views - a.views)
    .slice(0, limits.maxYouTubeTopVideos)
    .map((video) => ({
      title: collapseAndTruncate(video.title || '(Untitled video)', limits.snippetMaxChars),
      views: Math.max(0, Math.round(video.views)),
    }));

  return {
    views: Math.max(0, Math.round(raw.views)),
    watchTimeHours,
    subscribersGained: Math.max(0, Math.round(raw.subscribersGained)),
    subscribersLost: Math.max(0, Math.round(raw.subscribersLost)),
    topVideos,
  };
}
