import { GoogleGenAI, type GroundingChunk } from '@google/genai';
import type { CurriculumLibrary, CurriculumSearcher } from '../../application/ports.ts';
import {
  buildCurriculumFilter,
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_SUBJECT_LABELS,
  isCurriculumGrade,
  isCurriculumSubject,
  type CurriculumSource,
} from '../../domain/curriculum.ts';
import { CurriculumNotConfiguredError, GeminiUpstreamError } from '../../domain/errors.ts';
import { uploadToFileSearchStore } from './fileSearchUpload.ts';

const MAX_SOURCES = 3;
const TOP_K = 8;

const SEARCH_INSTRUCTION = [
  'إنت مساعد بيدوّر في كتب وزارة التربية والتعليم المصرية للمرحلة الابتدائية (الصفوف 1 لـ 6، النسخ العربية والإنجليزية).',
  'جاوب على سؤال الطالب من الكتب المسترجعة بس، وبنفس اللغة اللي الطالب سأل بيها (عربي مصري بسيط، أو إنجليزي بسيط يناسب طفل، أو مزيج بسيط من الاتنين لو بيسأل بالعربي عن مصطلح إنجليزي).',
  'لو المعلومة من كتاب إنجليزي (English أو Math EN أو Science EN)، حافظ على الكلمات والمصطلحات والمعادلات الإنجليزية زي ما هي في الكتاب واشرحها ببساطة.',
  'اكتب الإجابة في 3 لـ 6 جمل قصيرة، واذكر الدرس أو الوحدة لو باينة في النص.',
  'لو الإجابة مش موجودة في الكتب المسترجعة قول بوضوح: «مش لاقي ده في كتاب الوزارة» (أو I could not find this in the ministry textbook).',
  'ما تخترعش معلومات، وما تكتبش رموز ولا markdown.',
].join('\n');

function metadataValue(chunk: GroundingChunk, key: string): string | number | undefined {
  const entry = chunk.retrievedContext?.customMetadata?.find((item) => item.key === key);
  return entry?.stringValue ?? entry?.numericValue;
}

/** Turns File Search grounding chunks into short, de-duplicated source labels. */
export function toCurriculumSources(chunks: readonly GroundingChunk[] | undefined): CurriculumSource[] {
  const sources: CurriculumSource[] = [];
  const seen = new Set<string>();

  for (const chunk of chunks ?? []) {
    const context = chunk.retrievedContext;
    if (!context) {
      continue;
    }
    const rawGrade = metadataValue(chunk, 'grade');
    const rawSubject = metadataValue(chunk, 'subject');
    const rawLanguage = metadataValue(chunk, 'language');
    const grade = isCurriculumGrade(Number(rawGrade)) ? (Number(rawGrade) as CurriculumSource['grade']) : null;
    const subject = isCurriculumSubject(rawSubject) ? rawSubject : null;
    const isEnglishEdition =
      rawLanguage === 'en' || (rawLanguage === undefined && /-en-/.test(context.title ?? ''));
    const title =
      grade && subject
        ? (subject === 'math' || subject === 'science') && isEnglishEdition
          ? `كتاب ${CURRICULUM_SUBJECT_LABELS[subject]} (إنجليزي) - ${CURRICULUM_GRADE_LABELS[grade]}`
          : `كتاب ${CURRICULUM_SUBJECT_LABELS[subject]} - ${CURRICULUM_GRADE_LABELS[grade]}`
        : (context.title ?? 'كتاب الوزارة');
    const page = typeof context.pageNumber === 'number' ? context.pageNumber : null;
    const key = `${title}|${page ?? ''}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    sources.push({ title, grade, subject, page });
    if (sources.length >= MAX_SOURCES) {
      break;
    }
  }
  return sources;
}

export interface CurriculumAdapterConfig {
  readonly apiKey: string;
  readonly model: string;
  readonly storeName: string | null;
}

/** Driven adapter: answers curriculum questions with Gemini File Search (generateContent). */
export function createCurriculumSearcher(config: CurriculumAdapterConfig): CurriculumSearcher {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });

  return {
    async search({ question, grade, subject }) {
      if (!config.storeName) {
        throw new CurriculumNotConfiguredError();
      }
      const scope = subject
        ? `${CURRICULUM_GRADE_LABELS[grade]} - مادة ${CURRICULUM_SUBJECT_LABELS[subject]}`
        : CURRICULUM_GRADE_LABELS[grade];

      try {
        const response = await ai.models.generateContent({
          model: config.model,
          contents: `الصف والمادة: ${scope}\nسؤال الطالب: ${question}`,
          config: {
            systemInstruction: SEARCH_INSTRUCTION,
            tools: [
              {
                fileSearch: {
                  fileSearchStoreNames: [config.storeName],
                  metadataFilter: buildCurriculumFilter(grade, subject),
                  topK: TOP_K,
                },
              },
            ],
          },
        });

        const answer = response.text?.trim() ?? '';
        const sources = toCurriculumSources(response.candidates?.[0]?.groundingMetadata?.groundingChunks);
        return {
          answer: answer || 'مش لاقي ده في كتاب الوزارة.',
          sources,
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Curriculum search failed.';
        throw new GeminiUpstreamError(`Curriculum search error: ${message}`);
      }
    },
  };
}

/** Driven adapter: adds teacher documents to the same File Search store with grade/subject metadata. */
export function createCurriculumLibrary(config: Omit<CurriculumAdapterConfig, 'model'>): CurriculumLibrary {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });

  return {
    async addDocument({ file, displayName, grade, subject }) {
      if (!config.storeName) {
        throw new CurriculumNotConfiguredError();
      }
      try {
        await uploadToFileSearchStore(ai, {
          storeName: config.storeName,
          bytes: file.bytes,
          mimeType: file.mimeType,
          displayName,
          customMetadata: [
            { key: 'grade', numericValue: grade },
            { key: 'subject', stringValue: subject },
            { key: 'source', stringValue: 'teacher' },
          ],
          maxWaitMs: 60_000,
        });
      } catch (error) {
        if (error instanceof GeminiUpstreamError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : 'Upload failed.';
        throw new GeminiUpstreamError(`Curriculum upload error: ${message}`);
      }
    },
  };
}
