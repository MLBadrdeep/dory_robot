/**
 * Pure domain logic for Dory's conversational initiative and natural curiosity nudges.
 * No React, browser APIs, or SDK imports.
 */

import {
  buildModeSwitchPrompt,
  buildOpeningPrompt,
  buildSilenceNudgePrompt,
} from '../../shared/doryScenario.ts';
import type { SessionStatus } from './sessionStatus.ts';

export { buildModeSwitchPrompt, buildOpeningPrompt, buildSilenceNudgePrompt };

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
  readonly mediaPlaying?: boolean;
}

/** True only when Dory is actively listening to an unmuted, idle child and hasn't nudged too much. */
export function shouldSendSilenceNudge(state: SilenceNudgeState): boolean {
  return (
    state.status === 'listening' &&
    !state.muted &&
    !state.mediaPlaying &&
    state.activeToolCount === 0 &&
    state.nudgesSent < MAX_SILENCE_NUDGES &&
    state.silenceMs >= SILENCE_NUDGE_MS
  );
}
