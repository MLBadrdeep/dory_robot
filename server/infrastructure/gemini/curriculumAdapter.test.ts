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

  it('handles missing grounding metadata', () => {
    expect(toCurriculumSources(undefined)).toEqual([]);
  });
});
