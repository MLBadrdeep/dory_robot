import { describe, expect, it } from 'vitest';
import { toCurriculumSources } from './curriculumAdapter.ts';

describe('toCurriculumSources', () => {
  it('labels sources from metadata, de-duplicates and caps the list', () => {
    const chunk = (grade: number, subject: string, page?: number) => ({
      retrievedContext: {
        title: 'moe-g4-science-t1',
        pageNumber: page,
        customMetadata: [
          { key: 'grade', numericValue: grade },
          { key: 'subject', stringValue: subject },
        ],
      },
    });

    const sources = toCurriculumSources([
      chunk(4, 'science', 12),
      chunk(4, 'science', 12),
      chunk(4, 'science', 13),
      { retrievedContext: { title: 'teacher: worksheet' } },
      chunk(4, 'arabic', 2),
      { web: { uri: 'https://example.com' } },
    ]);

    expect(sources).toEqual([
      { title: 'كتاب العلوم - الصف الرابع الابتدائي', grade: 4, subject: 'science', page: 12 },
      { title: 'كتاب العلوم - الصف الرابع الابتدائي', grade: 4, subject: 'science', page: 13 },
      { title: 'teacher: worksheet', grade: null, subject: null, page: null },
    ]);
  });

  it('labels English math and science editions distinctly', () => {
    const sources = toCurriculumSources([
      {
        retrievedContext: {
          title: 'moe-g4-math-en-t1',
          pageNumber: 5,
          customMetadata: [
            { key: 'grade', numericValue: 4 },
            { key: 'subject', stringValue: 'math' },
            { key: 'language', stringValue: 'en' },
          ],
        },
      },
      {
        retrievedContext: {
          title: 'moe-g5-science-en-t1',
          pageNumber: 8,
          customMetadata: [
            { key: 'grade', numericValue: 5 },
            { key: 'subject', stringValue: 'science' },
          ],
        },
      },
    ]);

    expect(sources).toEqual([
      { title: 'كتاب الرياضيات (إنجليزي) - الصف الرابع الابتدائي', grade: 4, subject: 'math', page: 5 },
      { title: 'كتاب العلوم (إنجليزي) - الصف الخامس الابتدائي', grade: 5, subject: 'science', page: 8 },
    ]);
  });

  it('handles missing grounding metadata', () => {
    expect(toCurriculumSources(undefined)).toEqual([]);
  });
});
