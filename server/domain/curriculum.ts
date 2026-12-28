/**
 * Pure domain model of the official primary curriculum (Egyptian MoE, grades 1–6, Arabic & English).
 * No SDK, HTTP or env imports.
 */

import {
  CONVERSATION_MODES,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_GRADES,
  CURRICULUM_LANGUAGES,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  type ConversationMode,
  type CurriculumGrade,
  type CurriculumLanguage,
  type CurriculumSubject,
} from '../../shared/apiContract.ts';

export {
  CONVERSATION_MODES,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_GRADES,
  CURRICULUM_LANGUAGES,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  type ConversationMode,
  type CurriculumGrade,
  type CurriculumLanguage,
  type CurriculumSubject,
};

export interface CurriculumSource {
  readonly title: string;
  readonly grade: CurriculumGrade | null;
  readonly subject: CurriculumSubject | null;
  readonly page: number | null;
}

export interface CurriculumAnswer {
  readonly answer: string;
  readonly sources: readonly CurriculumSource[];
}

export interface CurriculumQuery {
  readonly question: string;
  readonly grade: CurriculumGrade;
  readonly subject?: CurriculumSubject;
}

export function isCurriculumGrade(value: unknown): value is CurriculumGrade {
  return typeof value === 'number' && (CURRICULUM_GRADES as readonly number[]).includes(value);
}

export function isCurriculumSubject(value: unknown): value is CurriculumSubject {
  return typeof value === 'string' && (CURRICULUM_SUBJECTS as readonly string[]).includes(value);
}

export function isCurriculumLanguage(value: unknown): value is CurriculumLanguage {
  return typeof value === 'string' && (CURRICULUM_LANGUAGES as readonly string[]).includes(value);
}

export function isConversationMode(value: unknown): value is ConversationMode {
  return typeof value === 'string' && (CONVERSATION_MODES as readonly string[]).includes(value);
}

/** File Search metadata filter (AIP-160 list filter syntax). */
export function buildCurriculumFilter(grade: CurriculumGrade, subject?: CurriculumSubject): string {
  const parts = [`grade = ${grade}`];
  if (subject) {
    parts.push(`subject = "${subject}"`);
  }
  return parts.join(' AND ');
}

/** One sentence appended to the locked system instruction so the session fits the student. */
export function gradeInstruction(grade: CurriculumGrade): string {
  const ageNote =
    grade <= 2
      ? 'لو في أولى أو تانية ابتدائي خلي كلامك وشرحك قصير وبسيط جداً على قد سنه.'
      : 'اضبطي عمق الشرح على قد سنه.';
  return (
    `الطفل اللي بتكلميه (ولد أو بنت) في ${CURRICULUM_GRADE_LABELS[grade]} (المنهج المصري، عربي وإنجليزي). ` +
    `${ageNote} حددي من صوته وكلامه هو ولد ولا بنت وكلميه بالصيغة المناسبة لسنه ونوعه، ولما يسأل في المنهج (عربي أو إنجليزي) استخدمي أداة search_curriculum بالصف ${grade}.`
  );
}

/** One short instruction describing which intertwined mode the session begins in. */
export function modeInstruction(mode: ConversationMode): string {
  if (mode === 'learning') {
    return (
      'ابدئي الجلسة في وضع المذاكرة (Learning Mode): كوني مُعلّمة ذكية ومرحة، ارجعي لكتاب الوزارة بأداة search_curriculum، ' +
      'وبدّلي بسلاسة بين اللهجة المصرية والإنجليزي البسيط لما الطفل يتكلم أو يذاكر بالإنجليزي، ' +
      'اشرحي بأمثلة مضحكة وقريبة من حياة الطفل، واختبري الفهم بتحدي صغير أو سؤال متابعة واحد مع الحفاظ على خفة دمك وحضورك.'
    );
  }
  return (
    'ابدئي الجلسة في وضع الصداقة (Friend Mode): كوني صديقة مرحة وفضولية واجتماعية، افتحي كلام وهزار بريء واسألي عن يومه أو ألعابه أو أفكاره، ' +
    'وبدّلي بسلاسة بين اللهجة المصرية والإنجليزي البسيط لو الطفل اتكلم أو ذاكر بالإنجليزي. ' +
    'ولو الكلام جه ناحية المذاكرة أو الواجب اتحولي بسلاسة لوضع المذاكرة من غير ما تفقدي خفة دمك.'
  );
}

const OFFICIAL_GRADE_NAMES: Readonly<Record<string, CurriculumGrade>> = {
  'الصف الأول الابتدائي': 1,
  'الصف الثاني الابتدائي': 2,
  'الصف الثالث الابتدائي': 3,
  'الصف الرابع الابتدائي': 4,
  'الصف الخامس الابتدائي': 5,
  'الصف السادس الابتدائي': 6,
};

export interface OfficialSubjectEntry {
  readonly subject: CurriculumSubject;
  readonly language: CurriculumLanguage;
}

/** Arabic and English core student books (excludes French editions and elective activities). */
const OFFICIAL_SUBJECT_MAP: Readonly<Record<string, OfficialSubjectEntry>> = {
  'اللغة العربية': { subject: 'arabic', language: 'ar' },
  'اللغة الإنجليزية-لغة أجنبية أولى': { subject: 'english', language: 'en' },
  'الرياضيات باللغة العربية': { subject: 'math', language: 'ar' },
  'الرياضيات باللغة الإنجليزية': { subject: 'math', language: 'en' },
  'العلوم باللغة العربية': { subject: 'science', language: 'ar' },
  'العلوم باللغة الإنجليزية': { subject: 'science', language: 'en' },
  'الدراسات الاجتماعية': { subject: 'social_studies', language: 'ar' },
  'تكنولوجيا المعلومات والاتصالات باللغة العربية': { subject: 'ict', language: 'ar' },
  'التربية الدينية الإسلامية': { subject: 'islamic', language: 'ar' },
  'التربية الدينية المسيحية': { subject: 'christian', language: 'ar' },
};

const clean = (value: unknown): string => String(value ?? '').trim().replace(/\s+/g, ' ');

/** Maps an official MoE grade name (e.g. «الصف الرابع الابتدائي») to a grade number. */
export function parseOfficialGrade(name: unknown): CurriculumGrade | null {
  return OFFICIAL_GRADE_NAMES[clean(name)] ?? null;
}

/** Maps an official MoE subject name to its stable subject key and language (null when out of scope). */
export function parseOfficialSubjectEntry(name: unknown): OfficialSubjectEntry | null {
  return OFFICIAL_SUBJECT_MAP[clean(name)] ?? null;
}

/** Maps an official MoE subject name to a stable subject key (null when out of scope). */
export function parseOfficialSubject(name: unknown): CurriculumSubject | null {
  return parseOfficialSubjectEntry(name)?.subject ?? null;
}

export interface OfficialCatalogEntry {
  readonly stage?: unknown;
  readonly grade?: unknown;
  readonly term?: unknown;
  readonly subject?: unknown;
  readonly type?: unknown;
  readonly link?: unknown;
}

export interface CurriculumBook {
  readonly grade: CurriculumGrade;
  readonly subject: CurriculumSubject;
  readonly language: CurriculumLanguage;
  readonly term: number;
  readonly url: string;
  readonly displayName: string;
}

const STUDENT_BOOK = 'كتاب الطالب';

function parseTerm(term: unknown): number {
  const value = clean(term);
  if (value.includes('الثاني') || value.includes('الثانى')) {
    return 2;
  }
  return 1;
}

/** Selects the in-scope student books (grades 1–6, core Arabic & English subjects) from the official catalog. */
export function selectCurriculumBooks(entries: readonly OfficialCatalogEntry[]): CurriculumBook[] {
  const books: CurriculumBook[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (clean(entry.type) !== STUDENT_BOOK) {
      continue;
    }
    const grade = parseOfficialGrade(entry.grade);
    const subjectEntry = parseOfficialSubjectEntry(entry.subject);
    const url = clean(entry.link);
    if (!grade || !subjectEntry || !/^https:\/\//.test(url)) {
      continue;
    }
    const { subject, language } = subjectEntry;
    const term = parseTerm(entry.term);
    const displayName =
      language === 'en' && subject !== 'english'
        ? `moe-g${grade}-${subject}-en-t${term}`
        : `moe-g${grade}-${subject}-t${term}`;
    if (seen.has(displayName)) {
      continue;
    }
    seen.add(displayName);
    books.push({ grade, subject, language, term, url, displayName });
  }
  return books;
}

/**
 * Cleans text extracted from MoE PDFs: folds Arabic presentation forms to base letters (NFKC),
 * drops decorative-font garbage (CJK/private-use glyphs), strips tashkeel (the PDFs place it on
 * the wrong letters and students type without it), repairs the reversed lam-alef ligatures the
 * PDF fonts emit after the definite article («اإل» → «الإ»), and collapses whitespace.
 */
export function normalizeExtractedText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(
      /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\u2E00-\u2FFF\u3000-\u33FF\uE000-\uF8FF\uFFF0-\uFFFF]/gu,
      '',
    )
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/(^|[^\p{Script=Arabic}])(و?)ا([إأآ])ل/gu, '$1$2ال$3')
    .replace(/(^|[^\p{Script=Arabic}])(و?)اال/gu, '$1$2الا')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
