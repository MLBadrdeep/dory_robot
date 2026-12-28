import { z } from 'zod';
import { CURRICULUM_GRADES, CURRICULUM_SUBJECTS } from '../domain/curriculum.ts';
import { InvalidToolArgsError, UnknownToolError } from '../domain/errors.ts';
import {
  computeCalendarWindow,
  computeYouTubeDateRange,
  isToolName,
  shapeCalendarEvents,
  shapeUnreadEmails,
  shapeYouTubeAnalytics,
  type ToolLimits,
} from '../domain/googleTools.ts';
import type {
  CalendarReader,
  Clock,
  CurriculumSearcher,
  GmailReader,
  YouTubeAnalyticsReader,
} from './ports.ts';

export interface RunToolDeps {
  readonly gmail: GmailReader;
  readonly calendar: CalendarReader;
  readonly youtube: YouTubeAnalyticsReader;
  readonly curriculum: CurriculumSearcher;
  readonly clock: Clock;
  readonly limits: ToolLimits;
}

const unreadEmailsArgsSchema = z.object({
  maxResults: z.number().int().positive().optional(),
});

const calendarEventsArgsSchema = z.object({
  range: z.enum(['today', 'tomorrow', 'week']),
});

const youtubeAnalyticsArgsSchema = z.object({
  period: z.enum(['7d', '28d', '90d']),
});

const MAX_QUESTION_CHARS = 500;

const searchCurriculumArgsSchema = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION_CHARS),
  grade: z.coerce
    .number()
    .int()
    .refine((value) => (CURRICULUM_GRADES as readonly number[]).includes(value), {
      message: 'grade must be 1, 2, 3, 4, 5 or 6',
    })
    .transform((value) => value as (typeof CURRICULUM_GRADES)[number]),
  subject: z.enum(CURRICULUM_SUBJECTS).optional(),
});

function parseArgs<T>(schema: z.ZodType<T>, rawArgs: unknown): T {
  const normalized = rawArgs === undefined || rawArgs === null ? {} : rawArgs;
  const result = schema.safeParse(normalized);
  if (!result.success) {
    const detail = result.error.issues.map((issue) => issue.message).join('; ');
    throw new InvalidToolArgsError(`Invalid tool arguments: ${detail}`);
  }
  return result.data;
}

/** Use case: validates tool name and arguments, queries read-only Google ports, and shapes compact JSON. */
export function createRunTool(
  deps: RunToolDeps,
): (name: string, rawArgs: unknown) => Promise<unknown> {
  return async (name: string, rawArgs: unknown): Promise<unknown> => {
    if (!isToolName(name)) {
      throw new UnknownToolError(name);
    }

    switch (name) {
      case 'get_unread_emails': {
        const args = parseArgs(unreadEmailsArgsSchema, rawArgs);
        const cap = Math.min(args.maxResults ?? deps.limits.maxEmails, deps.limits.maxEmails);
        const raw = await deps.gmail.listUnread(cap);
        return {
          emails: shapeUnreadEmails(raw, { ...deps.limits, maxEmails: cap }),
        };
      }

      case 'get_calendar_events': {
        const args = parseArgs(calendarEventsArgsSchema, rawArgs);
        const window = computeCalendarWindow(args.range, deps.clock(), deps.limits.timezone);
        const raw = await deps.calendar.listEvents({
          timeMin: window.timeMin,
          timeMax: window.timeMax,
          timeZone: deps.limits.timezone,
          maxResults: deps.limits.maxCalendarEvents,
        });
        return {
          range: args.range,
          timezone: deps.limits.timezone,
          events: shapeCalendarEvents(raw, deps.limits),
        };
      }

      case 'get_youtube_analytics': {
        const args = parseArgs(youtubeAnalyticsArgsSchema, rawArgs);
        const range = computeYouTubeDateRange(args.period, deps.clock(), deps.limits.timezone);
        const raw = await deps.youtube.getAnalytics({
          startDate: range.startDate,
          endDate: range.endDate,
          topVideoLimit: deps.limits.maxYouTubeTopVideos,
        });
        return {
          period: args.period,
          ...shapeYouTubeAnalytics(raw, deps.limits),
        };
      }

      case 'search_curriculum': {
        const args = parseArgs(searchCurriculumArgsSchema, rawArgs);
        const result = await deps.curriculum.search(
          args.subject
            ? { question: args.question, grade: args.grade, subject: args.subject }
            : { question: args.question, grade: args.grade },
        );
        return {
          grade: args.grade,
          subject: args.subject ?? null,
          answer: result.answer,
          sources: result.sources,
        };
      }
    }
  };
}
