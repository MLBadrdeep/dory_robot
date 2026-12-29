import { describe, expect, it } from 'vitest';
import {
  buildQuranAudioUrl,
  DEFAULT_QURAN_RECITER,
  findQuranReciter,
  findQuranSurah,
  QURAN_SURAHS,
} from './quranCatalog.ts';

describe('quranCatalog', () => {
  it('contains all 114 surahs', () => {
    expect(QURAN_SURAHS).toHaveLength(114);
    expect(QURAN_SURAHS[0]?.number).toBe(1);
    expect(QURAN_SURAHS[113]?.number).toBe(114);
  });

  it('matches surahs by Arabic name, tashkeel/hamza variants, aliases, English name, and number', () => {
    expect(findQuranSurah('سورة الفاتحة')?.number).toBe(1);
    expect(findQuranSurah('سُورَةُ الإِخْلَاصِ')?.number).toBe(112);
    expect(findQuranSurah('الاخلاص')?.number).toBe(112);
    expect(findQuranSurah('آية الكرسي')?.number).toBe(2);
    expect(findQuranSurah('ياسين')?.number).toBe(36);
    expect(findQuranSurah('Al-Kahf')?.number).toBe(18);
    expect(findQuranSurah('114')?.number).toBe(114);
    expect(findQuranSurah('قرآن هادي للنوم')).toBeNull();
  });

  it('matches reciters including minshawi_muallim and builds valid mp3quran URLs', () => {
    expect(findQuranReciter('المنشاوي المعلم')?.id).toBe('minshawi_muallim');
    expect(findQuranReciter('المنشاوي')?.id).toBe('minshawi');
    expect(findQuranReciter('الحصري')?.id).toBe('hussary');
    expect(findQuranReciter('عبدالباسط')?.id).toBe('abdulbasit');
    expect(findQuranReciter('ماهر المعيقلي')?.id).toBe('maher');
    expect(buildQuranAudioUrl(DEFAULT_QURAN_RECITER, 1)).toBe('https://server8.mp3quran.net/afs/001.mp3');
    expect(buildQuranAudioUrl(DEFAULT_QURAN_RECITER, 112)).toBe('https://server8.mp3quran.net/afs/112.mp3');
  });
});
