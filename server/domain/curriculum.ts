/**
 * Pure domain model of the official primary curriculum (Egyptian MoE, grades 3–6).
 * No SDK, HTTP or env imports.
 */

import {
  CONVERSATION_MODES,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_GRADES,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  type ConversationMode,
  type CurriculumGrade,
  type CurriculumSubject,
} from '../../shared/apiContract.ts';

export {
  CONVERSATION_MODES,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_GRADES,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  type ConversationMode,
  type CurriculumGrade,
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
  return (
    `الطفل اللي بتكلميه (ولد أو بنت) في ${CURRICULUM_GRADE_LABELS[grade]} (المنهج المصري). ` +
    `حددي من صوته وكلامه هو ولد ولا بنت وكلميه بالصيغة المناسبة لسنه ونوعه، ولما يسأل في المنهج استخدمي أداة search_curriculum بالصف ${grade}.`
  );
}

/** One short instruction describing which intertwined mode the session begins in. */
export function modeInstruction(mode: ConversationMode): string {
  if (mode === 'learning') {
    return (
      'ابدئي الجلسة في وضع المذاكرة (Learning Mode): كوني مُعلّمة ذكية ومرحة، ارجعي لكتاب الوزارة بأداة search_curriculum، ' +
      'اشرحي بأمثلة مضحكة وقريبة من حياة الطفل، واختبري الفهم بتحدي صغير أو سؤال متابعة واحد مع الحفاظ على خفة دمك وحضورك.'
    );
  }
  return (
    'ابدئي الجلسة في وضع الصداقة (Friend Mode): كوني صديقة مرحة وفضولية واجتماعية، افتحي كلام وهزار بريء واسألي عن يومه أو ألعابه أو أفكاره. ' +
    'ولو الكلام جه ناحية المذاكرة أو الواجب اتحولي بسلاسة لوضع المذاكرة من غير ما تفقدي خفة دمك.'
  );
}

const OFFICIAL_GRADE_NAMES: Readonly<Record<string, CurriculumGrade>> = {
  'الصف الثالث الابتدائي': 3,
  'الصف الرابع الابتدائي': 4,
  'الصف الخامس الابتدائي': 5,
  'الصف السادس الابتدائي': 6,
};

/** Arabic-language student books only (the MoE also publishes EN/FR math & science editions). */
const OFFICIAL_SUBJECT_NAMES: Readonly<Record<string, CurriculumSubject>> = {
  'اللغة العربية': 'arabic',
  'اللغة الإنجليزية-لغة أجنبية أولى': 'english',
  'الرياضيات باللغة العربية': 'math',
  'العلوم باللغة العربية': 'science',
  'الدراسات الاجتماعية': 'social_studies',
  'التربية الدينية الإسلامية': 'islamic',
  'التربية الدينية المسيحية': 'christian',
};

const clean = (value: unknown): string => String(value ?? '').trim().replace(/\s+/g, ' ');

/** Maps an official MoE grade name (e.g. «الصف الرابع الابتدائي») to a grade number. */
export function parseOfficialGrade(name: unknown): CurriculumGrade | null {
  return OFFICIAL_GRADE_NAMES[clean(name)] ?? null;
}

/** Maps an official MoE subject name to a stable subject key (null when out of scope). */
export function parseOfficialSubject(name: unknown): CurriculumSubject | null {
  return OFFICIAL_SUBJECT_NAMES[clean(name)] ?? null;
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

/** Selects the in-scope student books (grades 3–6, core subjects) from the official catalog. */
export function selectCurriculumBooks(entries: readonly OfficialCatalogEntry[]): CurriculumBook[] {
  const books: CurriculumBook[] = [];
  const seen = new Set<string>();

  for (const entry of entries) {
    if (clean(entry.type) !== STUDENT_BOOK) {
      continue;
    }
    const grade = parseOfficialGrade(entry.grade);
    const subject = parseOfficialSubject(entry.subject);
    const url = clean(entry.link);
    if (!grade || !subject || !/^https:\/\//.test(url)) {
      continue;
    }
    const term = parseTerm(entry.term);
    const displayName = `moe-g${grade}-${subject}-t${term}`;
    if (seen.has(displayName)) {
      continue;
    }
    seen.add(displayName);
    books.push({ grade, subject, term, url, displayName });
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
