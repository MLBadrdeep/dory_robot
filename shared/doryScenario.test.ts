import { describe, expect, it } from 'vitest';
import {
  buildGradeInstruction,
  buildModeInstruction,
  buildModeSwitchPrompt,
  buildOpeningPrompt,
  buildProfileInstruction,
  buildSilenceNudgePrompt,
  DORY_SCENARIO,
} from './doryScenario.ts';

describe('doryScenario', () => {
  it('uses a playful child-like vocal tone and Egyptian habibi/habibti without hero words', () => {
    expect(DORY_SCENARIO).toContain('بنوتة صغيرة/طفلة');
    expect(DORY_SCENARIO).toContain('يا حبيبي');
    expect(DORY_SCENARIO).toContain('يا حبيبتي');
    expect(DORY_SCENARIO).not.toContain('بطل');
    expect(DORY_SCENARIO).not.toContain('بطلة');
  });

  it('captures personality, all 5 knowledge domains, school/friends check-ins, device memory, and social tools', () => {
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
      'save_child_profile',
      'المدرسة',
      'أصحابه',
      'social_list_posts',
      'social_create_post',
      'social_like_post',
      'confirmed: true',
      'play_media',
      'stop_media',
      'المنشاوي المعلم',
    ]) {
      expect(DORY_SCENARIO).toContain(term);
    }
  });

  it('builds profile instructions for both new devices and remembered children', () => {
    const newChild = buildProfileInstruction({ name: '' }, { facebook: false, instagram: false });
    expect(newChild).toContain('save_child_profile');
    expect(newChild).toContain('مش مربوطة');

    const knownChild = buildProfileInstruction(
      {
        name: 'آدم',
        gender: 'boy',
        grade: 4,
        likes: 'الفضاء',
        favoriteGames: 'ماينكرافت',
        friends: 'يوسف',
      },
      { facebook: true, instagram: true, facebookName: 'صفحة آدم', instagramUsername: 'adam_kids' },
    );
    expect(knownChild).toContain('آدم');
    expect(knownChild).toContain('يا حبيبي');
    expect(knownChild).toContain('الصف الرابع الابتدائي');
    expect(knownChild).toContain('الفضاء');
    expect(knownChild).toContain('ماينكرافت');
    expect(knownChild).toContain('يوسف');
    expect(knownChild).toContain('صفحة آدم');
    expect(knownChild).toContain('@adam_kids');
  });

  it('builds non-empty prompts for grades, modes, openings, silence nudges, and mode switches', () => {
    expect(buildGradeInstruction(1)).toContain('الصف الأول الابتدائي');
    expect(buildGradeInstruction(5)).toContain('المناقشات');
    expect(buildModeInstruction('friend')).toContain('مقلب لفظي بريء');
    expect(buildModeInstruction('learning')).toContain('Learning Mode');
    expect(buildOpeningPrompt('friend', 3)).toContain('لأول مرة');
    expect(buildOpeningPrompt('friend', 3, { name: 'ملك', gender: 'girl' })).toContain('ملك');
    expect(buildOpeningPrompt('friend', 3, { name: 'ملك', gender: 'girl' })).toContain('يا حبيبتي');
    expect(buildOpeningPrompt('learning', 4, { name: 'آدم', gender: 'boy' })).toContain('Learning Mode');
    expect(buildSilenceNudgePrompt('friend', 0)).toContain('فزورة');
    expect(buildSilenceNudgePrompt('learning', 0)).toContain('وضع المذاكرة');
    expect(buildSilenceNudgePrompt('friend', 1)).toContain('هدوء');
    expect(buildModeSwitchPrompt('friend')).toContain('Friend Mode');
    expect(buildModeSwitchPrompt('learning')).toContain('Learning Mode');
  });
});
