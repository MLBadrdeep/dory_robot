import { describe, expect, it } from 'vitest';
import {
  collapseAndTruncate,
  computeCalendarWindow,
  computeYouTubeDateRange,
  formatInTimeZone,
  isToolName,
  shapeCalendarEvents,
  shapeUnreadEmails,
  shapeYouTubeAnalytics,
  type RawCalendarEvent,
  type RawEmail,
  type RawYouTubeAnalytics,
  type ToolLimits,
} from './googleTools.ts';

const LIMITS: ToolLimits = {
  timezone: 'Africa/Cairo',
  maxEmails: 2,
  maxCalendarEvents: 2,
  maxYouTubeTopVideos: 5,
  snippetMaxChars: 30,
};

describe('googleTools domain helpers', () => {
  it('recognizes valid tool names only', () => {
    expect(isToolName('get_unread_emails')).toBe(true);
    expect(isToolName('get_calendar_events')).toBe(true);
    expect(isToolName('get_youtube_analytics')).toBe(true);
    expect(isToolName('delete_all_emails')).toBe(false);
  });

  it('collapses multiline text to one line and truncates cleanly', () => {
    expect(collapseAndTruncate('  Hello\n\n  world   from\tGmail  ', 50)).toBe(
      'Hello world from Gmail',
    );
    expect(collapseAndTruncate('This message is definitely longer than thirty characters', 20)).toBe(
      'This message is def…',
    );
  });

  it('formats timestamps in the configured timezone and preserves all-day dates', () => {
    expect(formatInTimeZone('2026-12-05T10:30:00Z', 'Africa/Cairo')).toBe('2026-12-05 12:30');
    expect(formatInTimeZone('2026-12-05', 'Africa/Cairo')).toBe('2026-12-05');
  });

  it('reads a Berlin calendar event at its Berlin wall-clock time (winter and summer)', () => {
    // Google returns the event with its own offset; 11:00 Berlin must stay 11:00.
    expect(formatInTimeZone('2026-12-07T11:00:00+01:00', 'Europe/Berlin')).toBe('2026-12-07 11:00');
    expect(formatInTimeZone('2026-12-07T10:00:00Z', 'Europe/Berlin')).toBe('2026-12-07 11:00');
    expect(formatInTimeZone('2027-07-07T11:00:00+02:00', 'Europe/Berlin')).toBe('2027-07-07 11:00');
  });

  it('computes today, tomorrow, and week calendar windows in APP_TIMEZONE', () => {
    // 2026-12-05 22:30Z is 2026-12-06 00:30 in Africa/Cairo (UTC+2)
    const now = new Date('2026-12-05T22:30:00.000Z');

    expect(computeCalendarWindow('today', now, 'Africa/Cairo')).toEqual({
      timeMin: '2026-12-05T22:00:00.000Z',
      timeMax: '2026-12-06T22:00:00.000Z',
    });
    expect(computeCalendarWindow('tomorrow', now, 'Africa/Cairo')).toEqual({
      timeMin: '2026-12-06T22:00:00.000Z',
      timeMax: '2026-12-07T22:00:00.000Z',
    });
    expect(computeCalendarWindow('week', now, 'Africa/Cairo')).toEqual({
      timeMin: '2026-12-05T22:00:00.000Z',
      timeMax: '2026-12-12T22:00:00.000Z',
    });
  });

  it('computes YouTube Analytics inclusive date ranges in APP_TIMEZONE', () => {
    const now = new Date('2026-12-05T22:30:00.000Z'); // 2026-12-06 in Africa/Cairo

    expect(computeYouTubeDateRange('7d', now, 'Africa/Cairo')).toEqual({
      startDate: '2026-11-30',
      endDate: '2026-12-06',
    });
    expect(computeYouTubeDateRange('28d', now, 'Africa/Cairo')).toEqual({
      startDate: '2026-11-09',
      endDate: '2026-12-06',
    });
    expect(computeYouTubeDateRange('90d', now, 'Africa/Cairo')).toEqual({
      startDate: '2026-09-08',
      endDate: '2026-12-06',
    });
  });

  it('shapes unread emails without mutating inputs and caps to maxEmails', () => {
    const raw: readonly RawEmail[] = [
      {
        from: 'Alice <alice@example.com>',
        subject: 'Quarterly   Review\nNotes',
        snippet: 'Line one\nline two with extra details beyond limit',
        receivedAt: '2026-12-05T08:00:00Z',
      },
      {
        from: '',
        subject: '',
        snippet: 'Short note',
        receivedAt: '2026-12-05T09:15:00Z',
      },
      {
        from: 'Third',
        subject: 'Should be capped',
        snippet: 'Ignored',
        receivedAt: '2026-12-05T10:00:00Z',
      },
    ];
    const snapshot = structuredClone(raw);

    const shaped = shapeUnreadEmails(raw, LIMITS);

    expect(raw).toEqual(snapshot);
    expect(shaped).toEqual([
      {
        from: 'Alice <alice@example.com>',
        subject: 'Quarterly Review Notes',
        snippet: 'Line one line two with extra …',
        receivedAt: '2026-12-05 10:00',
      },
      {
        from: 'Unknown sender',
        subject: '(No subject)',
        snippet: 'Short note',
        receivedAt: '2026-12-05 11:15',
      },
    ]);
  });

  it('shapes calendar events with timezone formatting and caps list length', () => {
    const raw: readonly RawCalendarEvent[] = [
      {
        title: 'Product Sync',
        start: '2026-12-05T12:00:00Z',
        end: '2026-12-05T13:00:00Z',
        location: 'Cairo   Office\nRoom 2',
      },
      {
        title: 'National Holiday',
        start: '2026-12-06',
        end: '2026-12-07',
        location: null,
      },
      {
        title: 'Overflow Event',
        start: '2026-12-07T10:00:00Z',
        end: '2026-12-07T11:00:00Z',
        location: '',
      },
    ];

    expect(shapeCalendarEvents(raw, LIMITS)).toEqual([
      {
        title: 'Product Sync',
        start: '2026-12-05 14:00',
        end: '2026-12-05 15:00',
        location: 'Cairo Office Room 2',
      },
      {
        title: 'National Holiday',
        start: '2026-12-06',
        end: '2026-12-07',
        location: '',
      },
    ]);
  });

  it('shapes YouTube analytics, converts minutes to rounded hours, sorts and caps topVideos', () => {
    const raw: RawYouTubeAnalytics = {
      views: 12450,
      estimatedMinutesWatched: 1850,
      subscribersGained: 140,
      subscribersLost: 12,
      topVideos: [
        { title: 'Video B', views: 500 },
        { title: 'Video A', views: 2000 },
        { title: 'Video D', views: 300 },
        { title: 'Video F', views: 100 },
        { title: 'Video C', views: 400 },
        { title: 'Video E', views: 200 },
      ],
    };
    const snapshot = structuredClone(raw);

    const shaped = shapeYouTubeAnalytics(raw, LIMITS);

    expect(raw).toEqual(snapshot);
    expect(shaped).toEqual({
      views: 12450,
      watchTimeHours: 30.8,
      subscribersGained: 140,
      subscribersLost: 12,
      topVideos: [
        { title: 'Video A', views: 2000 },
        { title: 'Video B', views: 500 },
        { title: 'Video C', views: 400 },
        { title: 'Video D', views: 300 },
        { title: 'Video E', views: 200 },
      ],
    });
  });
});
