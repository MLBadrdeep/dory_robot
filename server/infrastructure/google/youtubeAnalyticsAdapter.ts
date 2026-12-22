import { youtube as createYouTubeClient } from 'googleapis/build/src/apis/youtube/index.js';
import { youtubeAnalytics as createYouTubeAnalyticsClient } from 'googleapis/build/src/apis/youtubeAnalytics/index.js';
import type { YouTubeAnalyticsReader } from '../../application/ports.ts';
import { GoogleAuthMissingError, GoogleUpstreamError } from '../../domain/errors.ts';
import type { RawYouTubeAnalytics } from '../../domain/googleTools.ts';
import type { OAuth2ClientInstance } from './googleAuthClient.ts';

function toNumber(cell: unknown): number {
  const num = Number(cell);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Driven adapter: reads channel-level YouTube Analytics totals and top video titles
 * for the authenticated owner's channel.
 */
export function createYouTubeAnalyticsAdapter(
  getAuth: () => OAuth2ClientInstance,
): YouTubeAnalyticsReader {
  return {
    async getAnalytics({ startDate, endDate, topVideoLimit }): Promise<RawYouTubeAnalytics> {
      try {
        const auth = getAuth();
        const youtubeAnalytics = createYouTubeAnalyticsClient({ version: 'v2', auth });
        const youtube = createYouTubeClient({ version: 'v3', auth });

        const [totalsRes, topVideosRes] = await Promise.all([
          youtubeAnalytics.reports.query({
            ids: 'channel==MINE',
            startDate,
            endDate,
            metrics: 'views,estimatedMinutesWatched,subscribersGained,subscribersLost',
          }),
          youtubeAnalytics.reports.query({
            ids: 'channel==MINE',
            startDate,
            endDate,
            dimensions: 'video',
            metrics: 'views',
            sort: '-views',
            maxResults: topVideoLimit,
          }),
        ]);

        const totalsRow = totalsRes.data.rows?.[0] ?? [];
        const videoRows = topVideosRes.data.rows ?? [];
        const videoIds = videoRows
          .map((row) => String(row[0] ?? '').trim())
          .filter((id) => id.length > 0);

        const titlesById = new Map<string, string>();
        if (videoIds.length > 0) {
          const videosRes = await youtube.videos.list({
            part: ['snippet'],
            id: videoIds,
          });
          for (const item of videosRes.data.items ?? []) {
            if (item.id && item.snippet?.title) {
              titlesById.set(item.id, item.snippet.title);
            }
          }
        }

        const topVideos = videoRows.map((row) => {
          const id = String(row[0] ?? '').trim();
          return {
            title: titlesById.get(id) ?? id,
            views: toNumber(row[1]),
          };
        });

        return {
          views: toNumber(totalsRow[0]),
          estimatedMinutesWatched: toNumber(totalsRow[1]),
          subscribersGained: toNumber(totalsRow[2]),
          subscribersLost: toNumber(totalsRow[3]),
          topVideos,
        };
      } catch (error) {
        if (error instanceof GoogleAuthMissingError) {
          throw error;
        }
        const message =
          error instanceof Error ? error.message : 'YouTube Analytics request failed.';
        throw new GoogleUpstreamError(`YouTube Analytics error: ${message}`);
      }
    },
  };
}
