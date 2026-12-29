/**
 * Driven adapter: finds real playable Quran recitations (direct ad-free MP3s from mp3quran.net)
 * and kid-safe songs/nasheeds from the internet (YouTube search + embed, with YouTube Data API v3
 * and Apple iTunes preview fallbacks).
 */
import type { MediaFinder } from '../../application/ports.ts';
import { GoogleAuthMissingError, InvalidToolArgsError } from '../../domain/errors.ts';
import {
  buildQuranAudioUrl,
  DEFAULT_QURAN_RECITER,
  findQuranReciter,
  findQuranSurah,
  QURAN_RECITERS,
  type QuranReciter,
} from '../../domain/quranCatalog.ts';
import type { MediaKind, PlayableMedia } from '../../../shared/apiContract.ts';

const BLOCKED_TERMS = [
  'سكس',
  'اباحي',
  'إباحي',
  'مخدر',
  'حشيش',
  'كحول',
  'خمر',
  'عنف',
  'دموي',
  'رعب',
  'قتل',
  'انتحار',
  'شتيمه',
  'porn',
  'sex',
  'nsfw',
  'explicit',
  '18+',
  'drug',
  'murder',
  'suicide',
  'gore',
];

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

type MediaItem = Omit<PlayableMedia, 'alternatives'>;

export interface YouTubeSearchHit {
  readonly videoId: string;
  readonly title: string;
  readonly channel: string;
  readonly duration?: string;
}

export interface InternetMediaAdapterConfig {
  readonly fetchFn?: typeof fetch;
  readonly youtubeDataSearch?: (query: string) => Promise<readonly YouTubeSearchHit[]>;
}

function isUnsafeText(text: string): boolean {
  const lower = text.toLowerCase();
  return BLOCKED_TERMS.some((term) => lower.includes(term));
}

function toYouTubeMedia(kind: MediaKind, hit: YouTubeSearchHit): MediaItem {
  return {
    kind,
    source: 'youtube',
    title: hit.title,
    subtitle: hit.channel || 'YouTube',
    url: `https://www.youtube.com/watch?v=${hit.videoId}`,
    embedUrl: `https://www.youtube.com/embed/${hit.videoId}?autoplay=1&rel=0&modestbranding=1`,
    videoId: hit.videoId,
    ...(hit.duration ? { duration: hit.duration } : {}),
  };
}

/** Extracts video results from YouTube's search page HTML (`ytInitialData`). */
export function parseYouTubeInitialData(html: string): YouTubeSearchHit[] {
  const match = html.match(/var ytInitialData\s*=\s*(\{.+?\});<\/script>/s);
  if (!match?.[1]) {
    return [];
  }
  try {
    const data = JSON.parse(match[1]) as {
      contents?: {
        twoColumnSearchResultsRenderer?: {
          primaryContents?: {
            sectionListRenderer?: {
              contents?: {
                itemSectionRenderer?: {
                  contents?: {
                    videoRenderer?: {
                      videoId?: string;
                      title?: { runs?: { text?: string }[] };
                      ownerText?: { runs?: { text?: string }[] };
                      lengthText?: { simpleText?: string };
                    };
                  }[];
                };
              }[];
            };
          };
        };
      };
    };

    const sections =
      data.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
        ?.contents ?? [];
    const results: YouTubeSearchHit[] = [];
    const seen = new Set<string>();

    for (const section of sections) {
      for (const content of section.itemSectionRenderer?.contents ?? []) {
        const video = content.videoRenderer;
        const videoId = video?.videoId?.trim();
        const duration = video?.lengthText?.simpleText?.trim();
        const title = video?.title?.runs?.map((r) => r.text ?? '').join('').trim() ?? '';
        const channel = video?.ownerText?.runs?.map((r) => r.text ?? '').join('').trim() ?? '';

        if (!videoId || !title || !duration || /live/i.test(duration)) {
          continue;
        }
        if (seen.has(videoId) || isUnsafeText(title)) {
          continue;
        }
        seen.add(videoId);
        results.push({ videoId, title, channel, duration });
        if (results.length >= 6) {
          return results;
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function headOk(fetchFn: typeof fetch, url: string): Promise<boolean> {
  try {
    const res = await fetchFn(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(4_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function searchYouTubeHtml(fetchFn: typeof fetch, query: string): Promise<YouTubeSearchHit[]> {
  try {
    const res = await fetchFn(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'ar,en;q=0.9',
        },
        signal: AbortSignal.timeout(7_000),
      },
    );
    if (!res.ok) {
      return [];
    }
    return parseYouTubeInitialData(await res.text());
  } catch {
    return [];
  }
}

async function searchItunes(fetchFn: typeof fetch, kind: MediaKind, query: string): Promise<PlayableMedia | null> {
  try {
    const res = await fetchFn(
      `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&limit=5`,
      { signal: AbortSignal.timeout(5_000) },
    );
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as {
      results?: { trackName?: string; artistName?: string; previewUrl?: string }[];
    };
    const safe = (data.results ?? []).filter(
      (item) =>
        Boolean(item.previewUrl) &&
        !isUnsafeText(`${item.trackName ?? ''} ${item.artistName ?? ''}`),
    );
    const first = safe[0];
    if (!first?.previewUrl) {
      return null;
    }
    const alternatives: MediaItem[] = safe.slice(1, 4).map((item) => ({
      kind,
      source: 'audio',
      title: item.trackName ?? query,
      subtitle: item.artistName ?? 'iTunes Preview',
      url: item.previewUrl!,
    }));
    return {
      kind,
      source: 'audio',
      title: first.trackName ?? query,
      subtitle: first.artistName ?? 'iTunes Preview',
      url: first.previewUrl,
      ...(alternatives.length > 0 ? { alternatives } : {}),
    };
  } catch {
    return null;
  }
}

export function createInternetMediaAdapter(config: InternetMediaAdapterConfig = {}): MediaFinder {
  const fetchFn = config.fetchFn ?? fetch;

  return {
    async findMedia({ kind, query, reciter }): Promise<PlayableMedia> {
      const cleanQuery = query.trim();
      const cleanReciter = reciter?.trim() ?? '';
      if (!cleanQuery) {
        throw new InvalidToolArgsError('query is required.');
      }
      if (isUnsafeText(`${cleanQuery} ${cleanReciter}`)) {
        throw new InvalidToolArgsError(
          'This request is not suitable for children. Please choose a kid-friendly song, nasheed, or Quran recitation.',
        );
      }

      // 1) Direct ad-free MP3 Quran recitation when Surah (and built-in reciter) match
      if (kind === 'quran') {
        const surah = findQuranSurah(cleanQuery);
        const requestedReciter = findQuranReciter(cleanReciter || cleanQuery);
        const unknownCustomReciter = Boolean(cleanReciter) && !requestedReciter;

        if (surah && !unknownCustomReciter) {
          const minshawi = QURAN_RECITERS.find((r) => r.id === 'minshawi')!;
          const candidates: QuranReciter[] = requestedReciter
            ? [requestedReciter, ...(requestedReciter.id === 'minshawi_muallim' ? [minshawi] : []), DEFAULT_QURAN_RECITER]
            : [DEFAULT_QURAN_RECITER];
          const seenIds = new Set<string>();

          for (const candidate of candidates) {
            if (seenIds.has(candidate.id)) {
              continue;
            }
            seenIds.add(candidate.id);
            const url = buildQuranAudioUrl(candidate, surah.number);
            if (await headOk(fetchFn, url)) {
              return {
                kind: 'quran',
                source: 'audio',
                title: `سورة ${surah.ar}`,
                subtitle: `القارئ ${candidate.name}`,
                url,
              };
            }
          }
        }
      }

      // 2) YouTube search (songs/nasheeds, or Quran queries without a direct built-in MP3)
      const searchQuery =
        kind === 'quran'
          ? `${cleanQuery} ${cleanReciter} قرآن كريم`.trim()
          : cleanQuery;

      let hits = await searchYouTubeHtml(fetchFn, searchQuery);

      if (hits.length === 0 && config.youtubeDataSearch) {
        try {
          hits = (await config.youtubeDataSearch(searchQuery)).filter(
            (hit) => hit.videoId && hit.title && !isUnsafeText(hit.title),
          );
        } catch (error) {
          if (!(error instanceof GoogleAuthMissingError)) {
            hits = [];
          }
        }
      }

      if (hits.length > 0) {
        const first = toYouTubeMedia(kind, hits[0]!);
        const alternatives = hits.slice(1, 4).map((hit) => toYouTubeMedia(kind, hit));
        return {
          ...first,
          ...(alternatives.length > 0 ? { alternatives } : {}),
        };
      }

      // 3) iTunes audio preview fallback if YouTube returns nothing
      const itunes = await searchItunes(fetchFn, kind, cleanQuery);
      if (itunes) {
        return itunes;
      }

      throw new InvalidToolArgsError(
        'Could not find playable audio for that request. Try another Surah or song name.',
      );
    },
  };
}
