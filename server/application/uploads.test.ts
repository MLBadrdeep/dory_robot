import { describe, expect, it, vi } from 'vitest';
import {
  FileTooLargeError,
  InvalidRequestError,
  UnauthorizedError,
  UnsupportedFileTypeError,
} from '../domain/errors.ts';
import type { CurriculumLibrary, FileAnalyzer, UploadedFile } from './ports.ts';
import { createAddCurriculumDocument, createAnalyzeUpload, parseOptionalGrade } from './uploads.ts';

const PNG: UploadedFile = {
  fileName: '  homework.png ',
  mimeType: 'image/png',
  bytes: new Uint8Array([1, 2, 3]),
};

describe('parseOptionalGrade', () => {
  it('accepts 1-6 as numbers or strings and treats empty as null', () => {
    expect(parseOptionalGrade('1')).toBe(1);
    expect(parseOptionalGrade(6)).toBe(6);
    expect(parseOptionalGrade('')).toBeNull();
    expect(parseOptionalGrade(undefined)).toBeNull();
    expect(() => parseOptionalGrade('0')).toThrow(InvalidRequestError);
    expect(() => parseOptionalGrade('7')).toThrow(InvalidRequestError);
  });
});

describe('createAnalyzeUpload', () => {
  const makeAnalyzer = () => ({ analyze: vi.fn(async () => 'سؤال: اجمع 2 + 3') }) satisfies FileAnalyzer;

  it('validates and forwards the file and grade to the analyzer', async () => {
    const analyzer = makeAnalyzer();
    const analyze = createAnalyzeUpload({ analyzer, maxBytes: 10 });

    await expect(analyze(PNG, '3')).resolves.toEqual({ fileName: 'homework.png', content: 'سؤال: اجمع 2 + 3' });
    expect(analyzer.analyze).toHaveBeenCalledWith(
      { fileName: 'homework.png', mimeType: 'image/png', bytes: PNG.bytes },
      3,
    );
  });

  it('rejects empty, oversized and unsupported files', async () => {
    const analyze = createAnalyzeUpload({ analyzer: makeAnalyzer(), maxBytes: 2 });

    await expect(analyze({ ...PNG, bytes: new Uint8Array() }, null)).rejects.toBeInstanceOf(InvalidRequestError);
    await expect(analyze(PNG, null)).rejects.toBeInstanceOf(FileTooLargeError);
    await expect(
      analyze({ ...PNG, mimeType: 'application/zip', bytes: new Uint8Array([1]) }, null),
    ).rejects.toBeInstanceOf(UnsupportedFileTypeError);
  });
});

describe('createAddCurriculumDocument', () => {
  const makeLibrary = () => ({ addDocument: vi.fn(async () => undefined) }) satisfies CurriculumLibrary;
  const input = {
    passcode: 'correct-passcode-1',
    file: { ...PNG, mimeType: 'application/pdf', fileName: 'worksheet.pdf' },
    grade: '4',
    subject: 'science',
    title: 'النبات',
  };

  it('checks the passcode before anything else', async () => {
    const library = makeLibrary();
    const add = createAddCurriculumDocument({ library, maxBytes: 10, adminPasscode: 'correct-passcode-1' });

    await expect(add({ ...input, passcode: 'wrong' })).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(add({ ...input, passcode: '' })).rejects.toBeInstanceOf(UnauthorizedError);
    expect(library.addDocument).not.toHaveBeenCalled();
  });

  it('requires grade and subject, then adds the document with a readable name', async () => {
    const library = makeLibrary();
    const add = createAddCurriculumDocument({ library, maxBytes: 10, adminPasscode: 'correct-passcode-1' });

    await expect(add({ ...input, grade: '' })).rejects.toBeInstanceOf(InvalidRequestError);
    await expect(add({ ...input, subject: 'music' })).rejects.toBeInstanceOf(InvalidRequestError);

    const result = await add(input);
    expect(result).toEqual({
      displayName: 'teacher: النبات (الصف الرابع الابتدائي - العلوم)',
      grade: 4,
      subject: 'science',
    });
    expect(library.addDocument).toHaveBeenCalledWith({
      file: { fileName: 'worksheet.pdf', mimeType: 'application/pdf', bytes: PNG.bytes },
      displayName: 'teacher: النبات (الصف الرابع الابتدائي - العلوم)',
      grade: 4,
      subject: 'science',
    });
  });
});
