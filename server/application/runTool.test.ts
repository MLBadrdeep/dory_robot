import { describe, expect, it, vi } from 'vitest';
import {
  GoogleAuthMissingError,
  InvalidToolArgsError,
  UnknownToolError,
} from '../domain/errors.ts';
import type { ToolLimits } from '../domain/googleTools.ts';
import type {
  CalendarReader,
  CurriculumSearcher,
  GmailReader,
  MediaFinder,
  SocialGateway,
  YouTubeAnalyticsReader,
} from './ports.ts';
import { createRunTool } from './runTool.ts';

const LIMITS: ToolLimits = {
  timezone: 'Africa/Cairo',
  maxEmails: 5,
  maxCalendarEvents: 10,
  maxYouTubeTopVideos: 5,
  snippetMaxChars: 120,
};

function makeHarness() {
  const gmail: GmailReader = {
    listUnread: vi.fn(async () => [
      {
        from: 'Boss <boss@example.com>',
        subject: 'Budget   Update',
        snippet: 'Line 1\nLine 2',
        receivedAt: '2026-12-05T08:00:00Z',
      },
    ]),
  };

  const calendar: CalendarReader = {
    listEvents: vi.fn(async () => [
      {
        title: 'Standup',
        start: '2026-12-05T09:00:00Z',
        end: '2026-12-05T09:30:00Z',
        location: 'Meet',
      },
    ]),
  };

  const youtube: YouTubeAnalyticsReader = {
    getAnalytics: vi.fn(async () => ({
      views: 9000,
      estimatedMinutesWatched: 1200,
      subscribersGained: 80,
      subscribersLost: 5,
      topVideos: [{ title: 'Episode 1', views: 3000 }],
    })),
  };

  const curriculum: CurriculumSearcher = {
    search: vi.fn(async () => ({
      answer: 'النبات له جذر وساق وأوراق.',
      sources: [{ title: 'كتاب العلوم - الصف الرابع الابتدائي', grade: 4 as const, subject: 'science' as const, page: 12 }],
    })),
  };

  const social: SocialGateway = {
    verify: vi.fn(async () => ({ facebook: true, instagram: false })),
    listPosts: vi.fn(async () => [{ id: '1', platform: 'facebook' as const, text: 'hi', createdAt: '' }]),
    createPost: vi.fn(async ({ platform, message }) => ({ id: '2', platform, message })),
    likePost: vi.fn(async ({ platform, postId }) => ({ ok: true, platform, postId })),
  };

  const media: MediaFinder = {
    findMedia: vi.fn(async ({ kind, query }) => ({
      kind,
      source: 'audio' as const,
      title: query,
      subtitle: 'القارئ مشاري راشد العفاسي',
      url: 'https://server8.mp3quran.net/afs/112.mp3',
    })),
  };

  const runTool = createRunTool({
    gmail,
    calendar,
    youtube,
    curriculum,
    social,
    media,
    clock: () => new Date('2026-12-05T10:00:00.000Z'),
    limits: LIMITS,
  });

  return { runTool, gmail, calendar, youtube, curriculum, social, media };
}

describe('runTool use case', () => {
  it('runs get_unread_emails and caps maxResults to configured limit', async () => {
    const { runTool, gmail } = makeHarness();

    const result = await runTool('get_unread_emails', { maxResults: 99 });

    expect(gmail.listUnread).toHaveBeenCalledWith(5);
    expect(result).toEqual({
      emails: [
        {
          from: 'Boss <boss@example.com>',
          subject: 'Budget Update',
          snippet: 'Line 1 Line 2',
          receivedAt: '2026-12-05 10:00',
        },
      ],
    });
  });

  it('defaults get_unread_emails maxResults to configured limit when omitted', async () => {
    const { runTool, gmail } = makeHarness();

    await runTool('get_unread_emails', {});
    expect(gmail.listUnread).toHaveBeenCalledWith(5);
  });

  it('runs get_calendar_events with timezone-computed window', async () => {
    const { runTool, calendar } = makeHarness();

    const result = await runTool('get_calendar_events', { range: 'today' });

    expect(calendar.listEvents).toHaveBeenCalledWith({
      timeMin: '2026-12-04T22:00:00.000Z',
      timeMax: '2026-12-05T22:00:00.000Z',
      timeZone: 'Africa/Cairo',
      maxResults: 10,
    });
    expect(result).toEqual({
      range: 'today',
      timezone: 'Africa/Cairo',
      events: [
        {
          title: 'Standup',
          start: '2026-12-05 11:00',
          end: '2026-12-05 11:30',
          location: 'Meet',
        },
      ],
    });
  });

  it('runs get_youtube_analytics and shapes numbers and top videos', async () => {
    const { runTool, youtube } = makeHarness();

    const result = await runTool('get_youtube_analytics', { period: '7d' });

    expect(youtube.getAnalytics).toHaveBeenCalledWith({
      startDate: '2026-11-29',
      endDate: '2026-12-05',
      topVideoLimit: 5,
    });
    expect(result).toEqual({
      period: '7d',
      views: 9000,
      watchTimeHours: 20,
      subscribersGained: 80,
      subscribersLost: 5,
      topVideos: [{ title: 'Episode 1', views: 3000 }],
    });
  });

  it('runs search_curriculum with grade (coerced) and optional subject', async () => {
    const { runTool, curriculum } = makeHarness();

    const result = await runTool('search_curriculum', {
      question: '  إيه أجزاء النبات؟ ',
      grade: '4',
      subject: 'science',
    });

    expect(curriculum.search).toHaveBeenCalledWith({
      question: 'إيه أجزاء النبات؟',
      grade: 4,
      subject: 'science',
    });
    expect(result).toEqual({
      grade: 4,
      subject: 'science',
      answer: 'النبات له جذر وساق وأوراق.',
      sources: [{ title: 'كتاب العلوم - الصف الرابع الابتدائي', grade: 4, subject: 'science', page: 12 }],
    });

    await runTool('search_curriculum', { question: 'سؤال', grade: 1, subject: 'ict' });
    expect(curriculum.search).toHaveBeenLastCalledWith({ question: 'سؤال', grade: 1, subject: 'ict' });

    await runTool('search_curriculum', { question: 'سؤال', grade: 6 });
    expect(curriculum.search).toHaveBeenLastCalledWith({ question: 'سؤال', grade: 6 });
  });

  it('rejects search_curriculum with out-of-range grade, unknown subject or empty question', async () => {
    const { runTool } = makeHarness();

    await expect(runTool('search_curriculum', { question: 'q', grade: 0 })).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
    await expect(runTool('search_curriculum', { question: 'q', grade: 7 })).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
    await expect(
      runTool('search_curriculum', { question: 'q', grade: 4, subject: 'music' }),
    ).rejects.toBeInstanceOf(InvalidToolArgsError);
    await expect(runTool('search_curriculum', { question: '   ', grade: 4 })).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
  });

  it('throws UnknownToolError for unregistered tools', async () => {
    const { runTool } = makeHarness();

    await expect(runTool('send_email', {})).rejects.toBeInstanceOf(UnknownToolError);
  });

  it('throws InvalidToolArgsError when Zod validation fails', async () => {
    const { runTool } = makeHarness();

    await expect(runTool('get_calendar_events', { range: 'month' })).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
    await expect(runTool('get_youtube_analytics', {})).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
    await expect(runTool('get_unread_emails', { maxResults: -2 })).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
  });

  it('propagates GoogleAuthMissingError from ports without masking it', async () => {
    const { runTool, gmail } = makeHarness();
    vi.mocked(gmail.listUnread).mockRejectedValueOnce(new GoogleAuthMissingError());

    await expect(runTool('get_unread_emails', {})).rejects.toBeInstanceOf(GoogleAuthMissingError);
  });

  it('forwards Meta social tools and credentials to SocialGateway', async () => {
    const { runTool, social } = makeHarness();
    const creds = { facebookPageId: '111', facebookAccessToken: 'EAA123' };

    await expect(runTool('social_list_posts', { platform: 'facebook', limit: 3 }, creds)).resolves.toEqual({
      platform: 'facebook',
      posts: [{ id: '1', platform: 'facebook', text: 'hi', createdAt: '' }],
    });
    expect(social.listPosts).toHaveBeenCalledWith({ platform: 'facebook', limit: 3 }, creds);

    await expect(
      runTool('social_create_post', { platform: 'facebook', message: 'أهلاً', confirmed: true }, creds),
    ).resolves.toEqual({ id: '2', platform: 'facebook', message: 'أهلاً' });

    await expect(
      runTool('social_like_post', { platform: 'facebook', postId: '1' }, creds),
    ).resolves.toEqual({ ok: true, platform: 'facebook', postId: '1' });
  });

  it('forwards play_media requests to MediaFinder', async () => {
    const { runTool, media } = makeHarness();

    const result = await runTool('play_media', {
      kind: 'quran',
      query: 'سورة الإخلاص',
      reciter: 'العفاسي',
    });

    expect(media.findMedia).toHaveBeenCalledWith({
      kind: 'quran',
      query: 'سورة الإخلاص',
      reciter: 'العفاسي',
    });
    expect(result).toMatchObject({ kind: 'quran', source: 'audio' });
  });
});
