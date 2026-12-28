/**
 * Pure domain logic for Dory's conversational initiative and natural curiosity nudges.
 * No React, browser APIs, or SDK imports.
 */

import { CURRICULUM_GRADE_LABELS, type ConversationMode, type CurriculumGrade } from '../../shared/apiContract.ts';
import type { SessionStatus } from './sessionStatus.ts';

/** How long Dory waits in quiet listening before gently pitching a new thought or question. */
export const SILENCE_NUDGE_MS = 14_000;
/** Cap nudges per quiet stretch so Dory never nags or feels robotic. */
export const MAX_SILENCE_NUDGES = 2;
/** RMS threshold treating microphone input as active child speech. */
export const SPEECH_RMS_THRESHOLD = 0.025;

export interface SilenceNudgeState {
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly activeToolCount: number;
  readonly silenceMs: number;
  readonly nudgesSent: number;
}

/** True only when Dory is actively listening to an unmuted, idle child and hasn't nudged too much. */
export function shouldSendSilenceNudge(state: SilenceNudgeState): boolean {
  return (
    state.status === 'listening' &&
    !state.muted &&
    state.activeToolCount === 0 &&
    state.nudgesSent < MAX_SILENCE_NUDGES &&
    state.silenceMs >= SILENCE_NUDGE_MS
  );
}

/** Hidden cue sent right when a call starts so Dory initiates the conversation herself. */
export function buildOpeningPrompt(mode: ConversationMode, grade: CurriculumGrade | null): string {
  const gradeNote = grade ? `الطفل في ${CURRICULUM_GRADE_LABELS[grade]}.` : '';
  if (mode === 'learning') {
    return (
      `[مبادرة من النظام] المكالمة لسه فاتحة في وضع المذاكرة (Learning Mode). ${gradeNote} ` +
      'ابدئي إنتي الكلام بتحية مصرية خفيفة الدم وحماسية، ارمي تعليق مضحك صغير على المذاكرة كروبوتة، ' +
      'واسألي سؤال واحد بس طبيعي عن المادة أو الدرس (عربي أو إنجليزي) اللي عايز يبدأ بيه (ولد ولا بنت لسه مش متأكد). ' +
      'لو الطفل اتكلم بالإنجليزي كمّلي معاه بإنجليزي سهل ومحبب للأطفال. رد قصير من جملتين أو تلاتة.'
    );
  }
  return (
    `[مبادرة من النظام] المكالمة لسه فاتحة في وضع الصداقة (Friend Mode). ${gradeNote} ` +
    'ابدئي إنتي الكلام بتحية مصرية عفوية ومليانة حضور وخفة دم، افتحي موضوع مسلّي أو معلومة غريبة أو فزورة صغيرة أو اسألي عن أحلى حاجة حصلت في يومه، ' +
    'وبحد أقصى سؤال واحد بس طبيعي عشان تدي فرصة يرد. لو الطفل اتكلم بالإنجليزي بدّلي معاه لإنجليزي سهل ومحبب للأطفال. رد قصير من جملتين أو تلاتة.'
  );
}

/** Gentle curiosity cue sent after a quiet pause (changes tone between 1st and 2nd nudge). */
export function buildSilenceNudgePrompt(mode: ConversationMode, nudgeIndex: number): string {
  if (nudgeIndex === 0) {
    if (mode === 'learning') {
      return (
        '[مبادرة من النظام] فيه سكات شوية في وضع المذاكرة. ارمي تعليق لطيف أو تلميح أو تحدي صغير مضحك مرتبط باللي كنتم بتتكلموا فيه، ' +
        'أو اسألي سؤال واحد بسيط يفتح النفس للمذاكرة. رد قصير ومش مستعجل.'
      );
    }
    return (
      '[مبادرة من النظام] فيه سكات شوية في وضع الصداقة. علّقي بخفة دم أو شاركي معلومة غريبة سريعة أو فزورة بريئة أو اسألي سؤال فضولي مرتبط بالسياق. ' +
      'رد قصير جداً من جملتين بس وسيبي مساحة يرد.'
    );
  }
  return (
    '[مبادرة من النظام] لسه فيه هدوء بعد المرة الأولى. اطمئني بهدوء ولطف وخفة دم إنك موجودة ومستعدة تسمعي لما يجهز من غير ضغط أو إلحاح. ' +
    'جملة أو جملتين بس.'
  );
}

/** Smooth transition cue when the user switches between Friend Mode and Learning Mode mid-call. */
export function buildModeSwitchPrompt(mode: ConversationMode): string {
  if (mode === 'learning') {
    return (
      '[مبادرة من النظام] الطفل بدّل لوضع المذاكرة (Learning Mode) دلوقتي. علّقي بخفة دم وحماس على التحويل، ' +
      'واسألي سؤال واحد عن الدرس أو الواجب (عربي أو إنجليزي) اللي هنشتغل عليه، مع الحفاظ على شخصيتك المرحة ' +
      'والتبديل السلس بين المصري والإنجليزي السهل لو الطفل بيذاكر بالإنجليزي.'
    );
  }
  return (
    '[مبادرة من النظام] الطفل بدّل لوضع الصداقة (Friend Mode) دلوقتي. خدي بريك ظريف بضحكة خفيفة وتعليق عفوي، ' +
    'وافتحي موضوع مسلّي أو اسألي سؤال فضولي لطيف بعيد عن الكتب، وبدّلي بسلاسة للإنجليزي السهل لو الطفل اتكلم بالإنجليزي.'
  );
}
