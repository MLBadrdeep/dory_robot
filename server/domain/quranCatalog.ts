/**
 * Pure catalog of all 114 Quran Surahs and 6 renowned mp3quran.net reciters.
 * No SDK, HTTP, or env imports.
 */

export interface QuranSurah {
  readonly number: number;
  readonly ar: string;
  readonly en: string;
}

export interface QuranReciter {
  readonly id: string;
  readonly name: string;
  readonly baseUrl: string;
  readonly aliases: readonly string[];
}

export const QURAN_RECITERS: readonly QuranReciter[] = [
  {
    id: 'alafasy',
    name: 'مشاري راشد العفاسي',
    baseUrl: 'https://server8.mp3quran.net/afs',
    aliases: ['العفاسي', 'عفاسي', 'مشاري', 'alafasy', 'afasy', 'mishary', 'mishari'],
  },
  {
    id: 'minshawi_muallim',
    name: 'محمد صديق المنشاوي - المصحف المعلم',
    baseUrl: 'https://server10.mp3quran.net/minsh/Almusshaf-Al-Mo-lim',
    aliases: [
      'المعلم',
      'معلم',
      'مصحف معلم',
      'المنشاوي المعلم',
      'ترديد',
      'اطفال',
      'أطفال',
      'muallim',
      'moallim',
      'kids',
      'teacher',
    ],
  },
  {
    id: 'minshawi',
    name: 'محمد صديق المنشاوي',
    baseUrl: 'https://server10.mp3quran.net/minsh',
    aliases: ['المنشاوي', 'منشاوي', 'minshawi', 'menshawi', 'menshawy'],
  },
  {
    id: 'hussary',
    name: 'محمود خليل الحصري',
    baseUrl: 'https://server13.mp3quran.net/husr',
    aliases: ['الحصري', 'حصري', 'hussary', 'husary', 'hosary'],
  },
  {
    id: 'abdulbasit',
    name: 'عبد الباسط عبد الصمد',
    baseUrl: 'https://server7.mp3quran.net/basit',
    aliases: ['عبد الباسط', 'عبدالباسط', 'باسط', 'abdulbasit', 'abdul basit', 'basit'],
  },
  {
    id: 'maher',
    name: 'ماهر المعيقلي',
    baseUrl: 'https://server12.mp3quran.net/maher',
    aliases: ['ماهر', 'المعيقلي', 'معيقلي', 'maher', 'muaiqly', 'mueaqly'],
  },
];

export const DEFAULT_QURAN_RECITER: QuranReciter = QURAN_RECITERS[0]!;

export const QURAN_SURAHS: readonly QuranSurah[] = [
  { number: 1, ar: 'الفاتحة', en: 'Al-Fatihah' },
  { number: 2, ar: 'البقرة', en: 'Al-Baqarah' },
  { number: 3, ar: 'آل عمران', en: 'Ali Imran' },
  { number: 4, ar: 'النساء', en: 'An-Nisa' },
  { number: 5, ar: 'المائدة', en: 'Al-Maidah' },
  { number: 6, ar: 'الأنعام', en: 'Al-Anam' },
  { number: 7, ar: 'الأعراف', en: 'Al-Araf' },
  { number: 8, ar: 'الأنفال', en: 'Al-Anfal' },
  { number: 9, ar: 'التوبة', en: 'At-Tawbah' },
  { number: 10, ar: 'يونس', en: 'Yunus' },
  { number: 11, ar: 'هود', en: 'Hud' },
  { number: 12, ar: 'يوسف', en: 'Yusuf' },
  { number: 13, ar: 'الرعد', en: 'Ar-Rad' },
  { number: 14, ar: 'إبراهيم', en: 'Ibrahim' },
  { number: 15, ar: 'الحجر', en: 'Al-Hijr' },
  { number: 16, ar: 'النحل', en: 'An-Nahl' },
  { number: 17, ar: 'الإسراء', en: 'Al-Isra' },
  { number: 18, ar: 'الكهف', en: 'Al-Kahf' },
  { number: 19, ar: 'مريم', en: 'Maryam' },
  { number: 20, ar: 'طه', en: 'Taha' },
  { number: 21, ar: 'الأنبياء', en: 'Al-Anbiya' },
  { number: 22, ar: 'الحج', en: 'Al-Hajj' },
  { number: 23, ar: 'المؤمنون', en: 'Al-Muminun' },
  { number: 24, ar: 'النور', en: 'An-Nur' },
  { number: 25, ar: 'الفرقان', en: 'Al-Furqan' },
  { number: 26, ar: 'الشعراء', en: 'Ash-Shuara' },
  { number: 27, ar: 'النمل', en: 'An-Naml' },
  { number: 28, ar: 'القصص', en: 'Al-Qasas' },
  { number: 29, ar: 'العنكبوت', en: 'Al-Ankabut' },
  { number: 30, ar: 'الروم', en: 'Ar-Rum' },
  { number: 31, ar: 'لقمان', en: 'Luqman' },
  { number: 32, ar: 'السجدة', en: 'As-Sajdah' },
  { number: 33, ar: 'الأحزاب', en: 'Al-Ahzab' },
  { number: 34, ar: 'سبأ', en: 'Saba' },
  { number: 35, ar: 'فاطر', en: 'Fatir' },
  { number: 36, ar: 'يس', en: 'Ya-Sin' },
  { number: 37, ar: 'الصافات', en: 'As-Saffat' },
  { number: 38, ar: 'ص', en: 'Sad' },
  { number: 39, ar: 'الزمر', en: 'Az-Zumar' },
  { number: 40, ar: 'غافر', en: 'Ghafir' },
  { number: 41, ar: 'فصلت', en: 'Fussilat' },
  { number: 42, ar: 'الشورى', en: 'Ash-Shuraa' },
  { number: 43, ar: 'الزخرف', en: 'Az-Zukhruf' },
  { number: 44, ar: 'الدخان', en: 'Ad-Dukhan' },
  { number: 45, ar: 'الجاثية', en: 'Al-Jathiyah' },
  { number: 46, ar: 'الأحقاف', en: 'Al-Ahqaf' },
  { number: 47, ar: 'محمد', en: 'Muhammad' },
  { number: 48, ar: 'الفتح', en: 'Al-Fath' },
  { number: 49, ar: 'الحجرات', en: 'Al-Hujurat' },
  { number: 50, ar: 'ق', en: 'Qaf' },
  { number: 51, ar: 'الذاريات', en: 'Adh-Dhariyat' },
  { number: 52, ar: 'الطور', en: 'At-Tur' },
  { number: 53, ar: 'النجم', en: 'An-Najm' },
  { number: 54, ar: 'القمر', en: 'Al-Qamar' },
  { number: 55, ar: 'الرحمن', en: 'Ar-Rahman' },
  { number: 56, ar: 'الواقعة', en: 'Al-Waqiah' },
  { number: 57, ar: 'الحديد', en: 'Al-Hadid' },
  { number: 58, ar: 'المجادلة', en: 'Al-Mujadila' },
  { number: 59, ar: 'الحشر', en: 'Al-Hashr' },
  { number: 60, ar: 'الممتحنة', en: 'Al-Mumtahanah' },
  { number: 61, ar: 'الصف', en: 'As-Saf' },
  { number: 62, ar: 'الجمعة', en: 'Al-Jumuah' },
  { number: 63, ar: 'المنافقون', en: 'Al-Munafiqun' },
  { number: 64, ar: 'التغابن', en: 'At-Taghabun' },
  { number: 65, ar: 'الطلاق', en: 'At-Talaq' },
  { number: 66, ar: 'التحريم', en: 'At-Tahrim' },
  { number: 67, ar: 'الملك', en: 'Al-Mulk' },
  { number: 68, ar: 'القلم', en: 'Al-Qalam' },
  { number: 69, ar: 'الحاقة', en: 'Al-Haqqah' },
  { number: 70, ar: 'المعارج', en: 'Al-Maarij' },
  { number: 71, ar: 'نوح', en: 'Nuh' },
  { number: 72, ar: 'الجن', en: 'Al-Jinn' },
  { number: 73, ar: 'المزمل', en: 'Al-Muzzammil' },
  { number: 74, ar: 'المدثر', en: 'Al-Muddaththir' },
  { number: 75, ar: 'القيامة', en: 'Al-Qiyamah' },
  { number: 76, ar: 'الإنسان', en: 'Al-Insan' },
  { number: 77, ar: 'المرسلات', en: 'Al-Mursalat' },
  { number: 78, ar: 'النبأ', en: 'An-Naba' },
  { number: 79, ar: 'النازعات', en: 'An-Naziat' },
  { number: 80, ar: 'عبس', en: 'Abasa' },
  { number: 81, ar: 'التكوير', en: 'At-Takwir' },
  { number: 82, ar: 'الانفطار', en: 'Al-Infitar' },
  { number: 83, ar: 'المطففين', en: 'Al-Mutaffifin' },
  { number: 84, ar: 'الانشقاق', en: 'Al-Inshiqaq' },
  { number: 85, ar: 'البروج', en: 'Al-Buruj' },
  { number: 86, ar: 'الطارق', en: 'At-Tariq' },
  { number: 87, ar: 'الأعلى', en: 'Al-Ala' },
  { number: 88, ar: 'الغاشية', en: 'Al-Ghashiyah' },
  { number: 89, ar: 'الفجر', en: 'Al-Fajr' },
  { number: 90, ar: 'البلد', en: 'Al-Balad' },
  { number: 91, ar: 'الشمس', en: 'Ash-Shams' },
  { number: 92, ar: 'الليل', en: 'Al-Layl' },
  { number: 93, ar: 'الضحى', en: 'Ad-Duhaa' },
  { number: 94, ar: 'الشرح', en: 'Ash-Sharh' },
  { number: 95, ar: 'التين', en: 'At-Tin' },
  { number: 96, ar: 'العلق', en: 'Al-Alaq' },
  { number: 97, ar: 'القدر', en: 'Al-Qadr' },
  { number: 98, ar: 'البينة', en: 'Al-Bayyinah' },
  { number: 99, ar: 'الزلزلة', en: 'Az-Zalzalah' },
  { number: 100, ar: 'العاديات', en: 'Al-Adiyat' },
  { number: 101, ar: 'القارعة', en: 'Al-Qariah' },
  { number: 102, ar: 'التكاثر', en: 'At-Takathur' },
  { number: 103, ar: 'العصر', en: 'Al-Asr' },
  { number: 104, ar: 'الهمزة', en: 'Al-Humazah' },
  { number: 105, ar: 'الفيل', en: 'Al-Fil' },
  { number: 106, ar: 'قريش', en: 'Quraysh' },
  { number: 107, ar: 'الماعون', en: 'Al-Maun' },
  { number: 108, ar: 'الكوثر', en: 'Al-Kawthar' },
  { number: 109, ar: 'الكافرون', en: 'Al-Kafirun' },
  { number: 110, ar: 'النصر', en: 'An-Nasr' },
  { number: 111, ar: 'المسد', en: 'Al-Masad' },
  { number: 112, ar: 'الإخلاص', en: 'Al-Ikhlas' },
  { number: 113, ar: 'الفلق', en: 'Al-Falaq' },
  { number: 114, ar: 'الناس', en: 'An-Nas' },
];

const SURAH_ALIASES: Readonly<Record<string, number>> = {
  الكرسي: 2,
  'ايه الكرسي': 2,
  'آية الكرسي': 2,
  'سوره يس': 36,
  ياسين: 36,
  'سوره ياسين': 36,
  عم: 78,
  'جزء عم': 78,
  تبارك: 67,
  الانشراح: 94,
  'الم نشرح': 94,
  الحمد: 1,
  المعوذتين: 113,
  تبت: 111,
  اللهب: 111,
  قل: 112,
};

/** Normalizes Arabic/English names for forgiving matching (strips tashkeel, tatweel, hamza variants). */
export function normalizeArabicForMatch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const stripPrefixes = (normalized: string): string =>
  normalized.replace(/^(?:شغل|تشغيل|سمعني|اقرا|سوره|قران|القران|الكريم|بصوت)\s+/gu, '').trim();

/** Matches a surah by Arabic name, alias, English name, or number (1–114). */
export function findQuranSurah(query: string): QuranSurah | null {
  const normalized = normalizeArabicForMatch(query);
  if (!normalized) {
    return null;
  }

  const numericMatch = normalized.match(/^(?:سوره\s+|surah\s+)?(\d{1,3})$/);
  if (numericMatch) {
    const num = Number(numericMatch[1]);
    return QURAN_SURAHS.find((s) => s.number === num) ?? null;
  }

  const cleaned = stripPrefixes(stripPrefixes(normalized));
  const candidates = [cleaned, normalized];

  for (const [alias, surahNumber] of Object.entries(SURAH_ALIASES)) {
    const normAlias = normalizeArabicForMatch(alias);
    if (candidates.some((c) => c === normAlias || c.includes(normAlias))) {
      return QURAN_SURAHS.find((s) => s.number === surahNumber) ?? null;
    }
  }

  const stripDefinite = (s: string) => s.replace(/^ال/, '').replace(/^(al|an|ar|as|ash|at|az|adh)-?/i, '');
  const compact = (s: string) => stripDefinite(s).replace(/[\s-]+/g, '');

  for (const candidate of candidates) {
    const found = QURAN_SURAHS.find((s) => {
      const ar = normalizeArabicForMatch(s.ar);
      const en = normalizeArabicForMatch(s.en);
      return (
        candidate === ar ||
        candidate === en ||
        compact(candidate) === compact(ar) ||
        compact(candidate) === compact(en)
      );
    });
    if (found) {
      return found;
    }
  }

  // Fallback substring match for longer queries like "سورة الكهف بصوت المنشاوي"
  return (
    QURAN_SURAHS.find((s) => {
      const ar = normalizeArabicForMatch(s.ar);
      return ar.length >= 3 && normalized.includes(ar);
    }) ?? null
  );
}

/** Matches one of the 6 built-in reciters, prioritizing `minshawi_muallim` when "المعلم" is mentioned. */
export function findQuranReciter(reciterQuery?: string): QuranReciter | null {
  const normalized = normalizeArabicForMatch(reciterQuery ?? '');
  if (!normalized) {
    return null;
  }
  const ordered = [
    QURAN_RECITERS.find((r) => r.id === 'minshawi_muallim')!,
    ...QURAN_RECITERS.filter((r) => r.id !== 'minshawi_muallim'),
  ];
  for (const reciter of ordered) {
    if (
      reciter.aliases.some((alias) => {
        const normAlias = normalizeArabicForMatch(alias);
        return normalized.includes(normAlias);
      })
    ) {
      return reciter;
    }
  }
  return null;
}

export function buildQuranAudioUrl(reciter: QuranReciter, surahNumber: number): string {
  const padded = String(surahNumber).padStart(3, '0');
  return `${reciter.baseUrl}/${padded}.mp3`;
}
