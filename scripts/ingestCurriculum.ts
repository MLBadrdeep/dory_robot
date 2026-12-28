/**
 * Downloads the official Egyptian MoE primary student books (grades 1–6, core Arabic & English subjects),
 * extracts and cleans their text, and indexes it into a Gemini File Search store.
 *
 *   npm run curriculum:ingest                         # everything in scope
 *   npm run curriculum:ingest -- --grade 4            # one grade
 *   npm run curriculum:ingest -- --grade 4 --subject science
 *   npm run curriculum:ingest -- --language en        # English editions only (ar | en)
 *   npm run curriculum:ingest -- --dry-run            # list what would be indexed
 *
 * Text (not the image-heavy PDFs) is indexed so the whole library fits the Free tier.
 * Re-running skips books that are already indexed.
 */
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { GoogleGenAI } from '@google/genai';
import {
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_SUBJECT_LABELS,
  CURRICULUM_SUBJECTS,
  isCurriculumGrade,
  isCurriculumLanguage,
  isCurriculumSubject,
  normalizeExtractedText,
  selectCurriculumBooks,
  type CurriculumBook,
  type OfficialCatalogEntry,
} from '../server/domain/curriculum.ts';
import { uploadToFileSearchStore } from '../server/infrastructure/gemini/fileSearchUpload.ts';
import {
  getOrCreateStore,
  listIndexedDisplayNames,
  loadEnv,
  parseArgs,
  requiredEnv,
} from './curriculumSupport.ts';

loadEnv();

const { options } = parseArgs(process.argv.slice(2));
const gradeFilter = options.has('grade') ? Number(options.get('grade')) : null;
const subjectFilter = options.get('subject') ?? null;
const languageFilter = options.get('language') ?? null;
const dryRun = options.has('dry-run');

if (gradeFilter !== null && !isCurriculumGrade(gradeFilter)) {
  console.error('--grade must be 1, 2, 3, 4, 5 or 6');
  process.exit(1);
}
if (subjectFilter !== null && !isCurriculumSubject(subjectFilter)) {
  console.error(`--subject must be one of ${CURRICULUM_SUBJECTS.join(', ')}`);
  process.exit(1);
}
if (languageFilter !== null && !isCurriculumLanguage(languageFilter)) {
  console.error('--language must be ar or en');
  process.exit(1);
}

const catalogUrl = requiredEnv('CURRICULUM_CATALOG_URL');
const cacheDir = resolve(process.cwd(), requiredEnv('CURRICULUM_CACHE_DIR'));
const MIN_TEXT_CHARS = 5_000;
const DOWNLOAD_TIMEOUT_MS = 120_000;

async function fetchCatalog(): Promise<OfficialCatalogEntry[]> {
  const res = await fetch(catalogUrl, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Catalog request failed: HTTP ${res.status}`);
  }
  const raw = (await res.text()).replace(/^\uFEFF/, '');
  const data = JSON.parse(raw) as unknown;
  if (!Array.isArray(data)) {
    throw new Error('Official catalog is not a JSON array.');
  }
  return data as OfficialCatalogEntry[];
}

async function downloadPdf(book: CurriculumBook): Promise<string> {
  const pdfPath = join(cacheDir, `${book.displayName}.pdf`);
  if (existsSync(pdfPath)) {
    return pdfPath;
  }
  const partPath = `${pdfPath}.part`;
  try {
    const res = await fetch(book.url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
    if (!res.ok || !res.body) {
      throw new Error(`Download failed (HTTP ${res.status}) for ${book.url}`);
    }
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(partPath));
    renameSync(partPath, pdfPath);
    return pdfPath;
  } catch (error) {
    rmSync(partPath, { force: true });
    throw error;
  }
}

async function extractBookText(book: CurriculumBook, pdfPath: string): Promise<string> {
  const textPath = join(cacheDir, `${book.displayName}.txt`);
  if (existsSync(textPath)) {
    return readFileSync(textPath, 'utf8');
  }
  const { extractText, getDocumentProxy } = await import('unpdf');
  let pdf;
  try {
    pdf = await getDocumentProxy(new Uint8Array(readFileSync(pdfPath)));
  } catch (error) {
    // Re-download once if a previous interrupted run left a truncated/corrupt PDF in cache.
    console.warn(`Cached PDF for ${book.displayName} appears invalid; re-downloading once...`);
    rmSync(pdfPath, { force: true });
    const freshPdfPath = await downloadPdf(book);
    pdf = await getDocumentProxy(new Uint8Array(readFileSync(freshPdfPath)));
    void error;
  }
  const { text } = await extractText(pdf, { mergePages: false });
  const pages = text
    .map((page, index) => ({ page: index + 1, content: normalizeExtractedText(page) }))
    .filter((page) => page.content.length > 0)
    .map((page) => `[صفحة ${page.page}]\n${page.content}`);

  const editionLabel =
    book.language === 'en' && book.subject !== 'english' ? ' (باللغة الإنجليزية / English Edition)' : '';
  const header = [
    `كتاب الطالب - ${CURRICULUM_SUBJECT_LABELS[book.subject]}${editionLabel} - ${CURRICULUM_GRADE_LABELS[book.grade]} - الفصل الدراسي ${book.term === 1 ? 'الأول' : 'الثاني'}`,
    'المصدر: المكتبة الإلكترونية لوزارة التربية والتعليم المصرية',
    `الرابط: ${book.url}`,
  ].join('\n');
  const content = `${header}\n\n${pages.join('\n\n')}\n`;
  writeFileSync(textPath, content, 'utf8');
  return content;
}

async function main(): Promise<void> {
  mkdirSync(cacheDir, { recursive: true });

  const catalog = await fetchCatalog();
  const books = selectCurriculumBooks(catalog).filter(
    (book) =>
      (gradeFilter === null || book.grade === gradeFilter) &&
      (subjectFilter === null || book.subject === subjectFilter) &&
      (languageFilter === null || book.language === languageFilter),
  );
  console.log(`Official catalog: ${catalog.length} entries -> ${books.length} books in scope.`);

  if (dryRun) {
    for (const book of books) {
      console.log(`- ${book.displayName}  ${book.url}`);
    }
    return;
  }

  const ai = new GoogleGenAI({ apiKey: requiredEnv('GEMINI_API_KEY') });
  const storeName = await getOrCreateStore(ai, requiredEnv('CURRICULUM_EMBEDDING_MODEL'));
  const indexed = await listIndexedDisplayNames(ai, storeName);

  let added = 0;
  let skipped = 0;
  const failures: string[] = [];
  let totalTextBytes = 0;

  for (const [index, book] of books.entries()) {
    const label = `[${index + 1}/${books.length}] ${book.displayName}`;
    if (indexed.has(book.displayName)) {
      console.log(`${label}: already indexed, skipping`);
      skipped += 1;
      continue;
    }
    try {
      const pdfPath = await downloadPdf(book);
      const text = await extractBookText(book, pdfPath);
      if (text.length < MIN_TEXT_CHARS) {
        throw new Error(`extracted text is too short (${text.length} chars); the PDF may be scanned images`);
      }
      const bytes = new TextEncoder().encode(text);
      totalTextBytes += bytes.byteLength;
      process.stdout.write(`${label}: indexing ${(bytes.byteLength / 1024).toFixed(0)} KB of text... `);
      await uploadToFileSearchStore(ai, {
        storeName,
        bytes,
        mimeType: 'text/plain',
        displayName: book.displayName,
        customMetadata: [
          { key: 'grade', numericValue: book.grade },
          { key: 'subject', stringValue: book.subject },
          { key: 'language', stringValue: book.language },
          { key: 'term', numericValue: book.term },
          { key: 'source', stringValue: 'moe' },
          { key: 'source_url', stringValue: book.url },
        ],
      });
      console.log('done');
      added += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.log('');
      console.error(`${label}: FAILED - ${message}`);
      failures.push(book.displayName);
    }
  }

  console.log(
    `\nFinished: ${added} added, ${skipped} already indexed, ${failures.length} failed. ` +
      `Indexed text this run: ${(totalTextBytes / 1_048_576).toFixed(1)} MB.`,
  );
  console.log(`CURRICULUM_FILE_SEARCH_STORE=${storeName}`);
  if (failures.length > 0) {
    console.error(`Failed books: ${failures.join(', ')} (re-run the command to retry).`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
