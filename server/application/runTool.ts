import { z } from 'zod';
import { MEDIA_KINDS, SOCIAL_PLATFORMS } from '../../shared/apiContract.ts';
import { CURRICULUM_GRADES, CURRICULUM_SUBJECTS } from '../domain/curriculum.ts';
import { InvalidToolArgsError, UnknownToolError } from '../domain/errors.ts';
import type { SocialCredentials } from '../domain/social.ts';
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
  MediaFinder,
  SocialGateway,
  YouTubeAnalyticsReader,
} from './ports.ts';

export interface RunToolDeps {
  readonly gmail: GmailReader;
  readonly calendar: CalendarReader;
  readonly youtube: YouTubeAnalyticsReader;
  readonly curriculum: CurriculumSearcher;
  readonly social?: SocialGateway;
  readonly media?: MediaFinder;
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

const socialListPostsArgsSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  limit: z.coerce.number().int().min(1).max(10).optional(),
});

const socialCreatePostArgsSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  message: z.string().trim().min(1).max(1000),
  imageUrl: z.string().trim().url().optional(),
  confirmed: z.boolean(),
});

const socialLikePostArgsSchema = z.object({
  platform: z.enum(SOCIAL_PLATFORMS),
  postId: z.string().trim().min(1).max(120),
});

const playMediaArgsSchema = z.object({
  kind: z.enum(MEDIA_KINDS),
  query: z.string().trim().min(1).max(160),
  reciter: z.string().trim().max(80).optional(),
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

/** Use case: validates tool name and arguments, queries Google/Curriculum/Meta ports, and shapes compact JSON. */
export function createRunTool(
  deps: RunToolDeps,
): (name: string, rawArgs: unknown, socialCreds?: SocialCredentials) => Promise<unknown> {
  return async (name: string, rawArgs: unknown, socialCreds?: SocialCredentials): Promise<unknown> => {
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

      case 'social_list_posts': {
        if (!deps.social) {
          throw new UnknownToolError(name);
        }
        const args = parseArgs(socialListPostsArgsSchema, rawArgs);
        const posts = await deps.social.listPosts(
          { platform: args.platform, limit: args.limit ?? 5 },
          socialCreds,
        );
        return { platform: args.platform, posts };
      }

      case 'social_create_post': {
        if (!deps.social) {
          throw new UnknownToolError(name);
        }
        const args = parseArgs(socialCreatePostArgsSchema, rawArgs);
        return deps.social.createPost(
          {
            platform: args.platform,
            message: args.message,
            ...(args.imageUrl ? { imageUrl: args.imageUrl } : {}),
            confirmed: args.confirmed,
          },
          socialCreds,
        );
      }

      case 'social_like_post': {
        if (!deps.social) {
          throw new UnknownToolError(name);
        }
        const args = parseArgs(socialLikePostArgsSchema, rawArgs);
        return deps.social.likePost({ platform: args.platform, postId: args.postId }, socialCreds);
      }

      case 'play_media': {
        if (!deps.media) {
          throw new UnknownToolError(name);
        }
        const args = parseArgs(playMediaArgsSchema, rawArgs);
        return deps.media.findMedia(
          args.reciter
            ? { kind: args.kind, query: args.query, reciter: args.reciter }
            : { kind: args.kind, query: args.query },
        );
      }
    }
  };
}
