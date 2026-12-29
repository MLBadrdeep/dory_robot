import { describe, expect, it, vi } from 'vitest';
import { InvalidToolArgsError } from '../../domain/errors.ts';
import {
  createInternetMediaAdapter,
  parseYouTubeInitialData,
} from './internetMediaAdapter.ts';

function fakeYtHtml(videos: { id: string; title: string; channel: string; duration?: string }[]): string {
  const payload = {
    contents: {
      twoColumnSearchResultsRenderer: {
        primaryContents: {
          sectionListRenderer: {
            contents: [
              {
                itemSectionRenderer: {
                  contents: videos.map((v) => ({
                    videoRenderer: {
                      videoId: v.id,
                      title: { runs: [{ text: v.title }] },
                      ownerText: { runs: [{ text: v.channel }] },
                      ...(v.duration ? { lengthText: { simpleText: v.duration } } : {}),
                    },
                  })),
                },
              },
            ],
          },
        },
      },
    },
  };
  return `<script>var ytInitialData = ${JSON.stringify(payload)};</script>`;
}

describe('internetMediaAdapter', () => {
  it('returns direct mp3quran URL for known surah and falls back when reciter returns 404', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.includes('Almusshaf-Al-Mo-lim')) {
        return new Response(null, { status: 404 });
      }
      return new Response(null, { status: 200 });
    });
    const adapter = createInternetMediaAdapter({ fetchFn: fetchSpy as unknown as typeof fetch });

    const result = await adapter.findMedia({
      kind: 'quran',
      query: 'سورة الإخلاص',
      reciter: 'المنشاوي المعلم',
    });

    expect(result).toEqual({
      kind: 'quran',
      source: 'audio',
      title: 'سورة الإخلاص',
      subtitle: 'القارئ محمد صديق المنشاوي',
      url: 'https://server10.mp3quran.net/minsh/112.mp3',
    });
  });

  it('parses YouTube ytInitialData excluding live streams and unsafe titles', () => {
    const html = fakeYtHtml([
      { id: 'live1234567', title: 'Live Stream', channel: 'Ch' },
      { id: 'bad12345678', title: 'explicit video', channel: 'Ch', duration: '3:00' },
      { id: 'vid12345678', title: 'أغنية يا طيبة', channel: 'HudHud', duration: '3:24' },
      { id: 'vid22345678', title: 'يا طيبة سبيستون', channel: 'Spacetoon', duration: '4:27' },
    ]);

    expect(parseYouTubeInitialData(html)).toEqual([
      { videoId: 'vid12345678', title: 'أغنية يا طيبة', channel: 'HudHud', duration: '3:24' },
      { videoId: 'vid22345678', title: 'يا طيبة سبيستون', channel: 'Spacetoon', duration: '4:27' },
    ]);
  });

  it('returns YouTube embed media with alternatives for song requests', async () => {
    const html = fakeYtHtml([
      { id: 'uD8isx1ALA8', title: 'أغنية يا طيبة', channel: 'HudHud', duration: '3:24' },
      { id: 'YoAU-tciuVs', title: 'يا طيبة سبيستون', channel: 'Spacetoon', duration: '4:27' },
    ]);
    const fetchSpy = vi.fn(async () => new Response(html, { status: 200 }));
    const adapter = createInternetMediaAdapter({ fetchFn: fetchSpy as unknown as typeof fetch });

    const result = await adapter.findMedia({ kind: 'song', query: 'أغنية يا طيبة للأطفال' });
    expect(result.source).toBe('youtube');
    expect(result.videoId).toBe('uD8isx1ALA8');
    expect(result.embedUrl).toBe('https://www.youtube.com/embed/uD8isx1ALA8?autoplay=1&rel=0&modestbranding=1');
    expect(result.alternatives).toHaveLength(1);
    expect(result.alternatives?.[0]?.videoId).toBe('YoAU-tciuVs');
  });

  it('falls back to youtubeDataSearch and then iTunes preview when HTML search returns nothing', async () => {
    const emptyFetch = vi.fn(async (url: string) => {
      if (url.includes('itunes.apple.com')) {
        return new Response(
          JSON.stringify({
            results: [{ trackName: 'Kids Song', artistName: 'Artist', previewUrl: 'https://audio.example/p.m4a' }],
          }),
          { status: 200 },
        );
      }
      return new Response('<html></html>', { status: 200 });
    });

    const adapterWithYt = createInternetMediaAdapter({
      fetchFn: emptyFetch as unknown as typeof fetch,
      youtubeDataSearch: async () => [{ videoId: 'fallback123', title: 'Fallback Song', channel: 'YT' }],
    });
    const ytResult = await adapterWithYt.findMedia({ kind: 'song', query: 'kids song' });
    expect(ytResult.videoId).toBe('fallback123');

    const adapterItunes = createInternetMediaAdapter({ fetchFn: emptyFetch as unknown as typeof fetch });
    const itunesResult = await adapterItunes.findMedia({ kind: 'song', query: 'kids song' });
    expect(itunesResult.source).toBe('audio');
    expect(itunesResult.url).toBe('https://audio.example/p.m4a');
  });

  it('rejects unsafe queries for children', async () => {
    const adapter = createInternetMediaAdapter({ fetchFn: vi.fn() as unknown as typeof fetch });
    await expect(adapter.findMedia({ kind: 'song', query: 'explicit adult song' })).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
  });
});
