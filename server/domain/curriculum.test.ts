import { describe, expect, it } from 'vitest';
import {
  buildCurriculumFilter,
  gradeInstruction,
  modeInstruction,
  normalizeExtractedText,
  parseOfficialGrade,
  parseOfficialSubject,
  selectCurriculumBooks,
} from './curriculum.ts';

const BASE = 'https://elearnningcontent.blob.core.windows.net/elearnningcontent/2026_2027/Primary';

describe('curriculum domain', () => {
  it('builds File Search metadata filters', () => {
    expect(buildCurriculumFilter(4)).toBe('grade = 4');
    expect(buildCurriculumFilter(6, 'social_studies')).toBe('grade = 6 AND subject = "social_studies"');
  });

  it('describes the student grade and boy/girl detection for the system instruction', () => {
    expect(gradeInstruction(3)).toContain('الصف الثالث الابتدائي');
    expect(gradeInstruction(3)).toContain('ولد ولا بنت');
    expect(gradeInstruction(3)).toContain('search_curriculum');
  });

  it('describes both Friend and Learning starting modes', () => {
    expect(modeInstruction('friend')).toContain('Friend Mode');
    expect(modeInstruction('learning')).toContain('Learning Mode');
    expect(modeInstruction('learning')).toContain('search_curriculum');
  });

  it('maps official MoE grade and subject names (Arabic editions only)', () => {
    expect(parseOfficialGrade('  الصف   الرابع الابتدائي ')).toBe(4);
    expect(parseOfficialGrade('الصف الأول الابتدائي')).toBeNull();
    expect(parseOfficialSubject('العلوم باللغة العربية')).toBe('science');
    expect(parseOfficialSubject('العلوم باللغة الإنجليزية')).toBeNull();
    expect(parseOfficialSubject('اللغة الإنجليزية-لغة أجنبية أولى')).toBe('english');
  });

  it('selects in-scope student books from the official catalog and de-duplicates', () => {
    const books = selectCurriculumBooks([
      {
        stage: 'الابتدائية',
        grade: 'الصف الرابع الابتدائي',
        term: 'الفصل الدراسى الأول',
        subject: 'العلوم باللغة العربية',
        type: 'كتاب الطالب',
        link: `${BASE}/Primary4/Term1/StudentBook/Science_Ar_prim4_t1.pdf`,
      },
      {
        grade: 'الصف الرابع الابتدائي',
        term: 'الفصل الدراسى الأول',
        subject: 'العلوم باللغة العربية',
        type: 'كتاب الطالب',
        link: `${BASE}/Primary4/Term1/StudentBook/duplicate.pdf`,
      },
      {
        grade: 'الصف الخامس الابتدائي',
        subject: 'اللغة العربية',
        type: 'محتوى تفاعلي',
        link: `${BASE}/Primary5/Term1/InteractiveContent/index.html`,
      },
      {
        grade: 'الصف الثاني الابتدائي',
        subject: 'اللغة العربية',
        type: 'كتاب الطالب',
        link: `${BASE}/Primary2/Term1/StudentBook/Arabic.pdf`,
      },
      {
        grade: 'الصف السادس الابتدائي',
        term: 'الفصل الدراسي الثاني',
        subject: 'التربية الدينية المسيحية',
        type: 'كتاب الطالب',
        link: `${BASE}/Primary6/Term2/StudentBook/Christian.pdf`,
      },
    ]);

    expect(books).toEqual([
      {
        grade: 4,
        subject: 'science',
        term: 1,
        url: `${BASE}/Primary4/Term1/StudentBook/Science_Ar_prim4_t1.pdf`,
        displayName: 'moe-g4-science-t1',
      },
      {
        grade: 6,
        subject: 'christian',
        term: 2,
        url: `${BASE}/Primary6/Term2/StudentBook/Christian.pdf`,
        displayName: 'moe-g6-christian-t2',
      },
    ]);
  });

  it('normalizes extracted PDF text: presentation forms, decorative glyphs, tashkeel, whitespace', () => {
    const raw = 'ﻗَﺎلَ   اﻷَبُ:\u00a0ﻓِﻲ ﻫَﺬَا اﻟْﻴَﻮْمِ ㅐ⹐\n\n\n\n ﺳَﺘَﻘَﻊُ ';
    expect(normalizeExtractedText(raw)).toBe('قال الأب: في هذا اليوم\n\nستقع');
  });

  it('repairs reversed lam-alef after the definite article', () => {
    expect(normalizeExtractedText('واإلبداعي واحترام الرأي اآلخر وحب االستطالع واألمانة')).toBe(
      'والإبداعي واحترام الرأي الآخر وحب الاستطالع والأمانة',
    );
  });
});
