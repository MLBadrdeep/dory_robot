/**
 * Adds one teacher/parent file (any size up to 100 MB) to the curriculum library.
 *
 *   npm run curriculum:add -- ./worksheet.pdf --grade 4 --subject science --title "ورقة عمل النبات"
 */
import { readFileSync } from 'node:fs';
import { basename, extname } from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_SUBJECT_LABELS,
  isCurriculumGrade,
  isCurriculumSubject,
  type CurriculumGrade,
  type CurriculumSubject,
} from '../server/domain/curriculum.ts';
import { uploadToFileSearchStore } from '../server/infrastructure/gemini/fileSearchUpload.ts';
import { getOrCreateStore, loadEnv, parseArgs, requiredEnv } from './curriculumSupport.ts';

loadEnv();

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

const { positional, options } = parseArgs(process.argv.slice(2));
const filePath = positional[0];
const rawGrade = Number(options.get('grade'));
const rawSubject = options.get('subject');

if (!filePath || !isCurriculumGrade(rawGrade) || !isCurriculumSubject(rawSubject)) {
  console.error(
    'Usage: npm run curriculum:add -- <file> --grade <3-6> --subject <arabic|math|science|social_studies|english|islamic|christian> [--title "..."]',
  );
  process.exit(1);
}

const rawMimeType = MIME_BY_EXTENSION[extname(filePath).toLowerCase()];
if (!rawMimeType) {
  console.error(`Unsupported file type: ${extname(filePath)}. Use PDF, TXT, MD or DOCX.`);
  process.exit(1);
}

const source: string = filePath;
const grade: CurriculumGrade = rawGrade;
const subject: CurriculumSubject = rawSubject;
const mimeType: string = rawMimeType;

async function main(): Promise<void> {
  const ai = new GoogleGenAI({ apiKey: requiredEnv('GEMINI_API_KEY') });
  const storeName = await getOrCreateStore(ai, requiredEnv('CURRICULUM_EMBEDDING_MODEL'));
  const title = options.get('title') ?? basename(source, extname(source));
  const displayName = `teacher: ${title} (${CURRICULUM_GRADE_LABELS[grade]} - ${CURRICULUM_SUBJECT_LABELS[subject]})`;

  process.stdout.write(`Indexing ${displayName}... `);
  await uploadToFileSearchStore(ai, {
    storeName,
    bytes: new Uint8Array(readFileSync(source)),
    mimeType,
    displayName,
    customMetadata: [
      { key: 'grade', numericValue: grade },
      { key: 'subject', stringValue: subject },
      { key: 'source', stringValue: 'teacher' },
    ],
  });
  console.log('done');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
