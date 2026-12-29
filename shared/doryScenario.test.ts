import { describe, expect, it } from 'vitest';
import {
  buildGradeInstruction,
  buildModeInstruction,
  buildModeSwitchPrompt,
  buildOpeningPrompt,
  buildSilenceNudgePrompt,
  DORY_SCENARIO,
} from './doryScenario.ts';

describe('doryScenario', () => {
  it('captures the upgraded social, spontaneous, curious, witty personality and all 5 knowledge domains', () => {
    for (const term of [
      'عفوية',
      'فضولية',
      'سريعة البديهة',
      'المناقشة',
      'ثقافة عامة',
      'علوم',
      'تاريخ',
      'جغرافيا',
      'فلك',
      'نكت',
      'مفاجآت',
      'مقالب لفظية بريئة',
      'بريء 100%',
    ]) {
      expect(DORY_SCENARIO).toContain(term);
    }
  });

  it('retains core curriculum, bilingual, grade 1-6, and boy/girl detection rules', () => {
    expect(DORY_SCENARIO).toContain('Bilingual Arabic & English');
    expect(DORY_SCENARIO).toContain('من الصف الأول للسادس الابتدائي');
    expect(DORY_SCENARIO).toContain('search_curriculum');
    expect(DORY_SCENARIO).toContain('ولد ولا بنت');
    expect(DORY_SCENARIO).toContain('[مبادرة من النظام]');
  });

  it('builds non-empty prompts for grades, modes, openings, silence nudges, and mode switches', () => {
    expect(buildGradeInstruction(1)).toContain('الصف الأول الابتدائي');
    expect(buildGradeInstruction(5)).toContain('المناقشات');
    expect(buildModeInstruction('friend')).toContain('مقلب لفظي بريء');
    expect(buildModeInstruction('learning')).toContain('Learning Mode');
    expect(buildOpeningPrompt('friend', 3)).toContain('مقلب لفظي بريء');
    expect(buildOpeningPrompt('learning', 4)).toContain('Learning Mode');
    expect(buildSilenceNudgePrompt('friend', 0)).toContain('مقلب لفظي');
    expect(buildSilenceNudgePrompt('learning', 0)).toContain('وضع المذاكرة');
    expect(buildSilenceNudgePrompt('friend', 1)).toContain('هدوء');
    expect(buildModeSwitchPrompt('friend')).toContain('Friend Mode');
    expect(buildModeSwitchPrompt('learning')).toContain('Learning Mode');
  });
});
