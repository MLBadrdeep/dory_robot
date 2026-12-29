import { describe, expect, it } from 'vitest';
import {
  buildModeSwitchPrompt,
  buildOpeningPrompt,
  buildSilenceNudgePrompt,
  MAX_SILENCE_NUDGES,
  shouldSendSilenceNudge,
  SILENCE_NUDGE_MS,
} from './initiative.ts';

describe('initiative domain', () => {
  it('builds opening prompts for both modes with grade context', () => {
    const friend = buildOpeningPrompt('friend', 4);
    expect(friend).toContain('[مبادرة من النظام]');
    expect(friend).toContain('وضع الصداقة');
    expect(friend).toContain('الصف الرابع الابتدائي');

    const learning = buildOpeningPrompt('learning', null);
    expect(learning).toContain('[مبادرة من النظام]');
    expect(learning).toContain('وضع المذاكرة');
  });

  it('builds distinct first and second silence nudges', () => {
    const first = buildSilenceNudgePrompt('friend', 0);
    const second = buildSilenceNudgePrompt('friend', 1);
    expect(first).not.toBe(second);
    expect(first).toContain('فزورة');
    expect(second).toContain('من غير ضغط');
  });

  it('builds mode switch prompts for mid-call transitions', () => {
    expect(buildModeSwitchPrompt('learning')).toContain('وضع المذاكرة');
    expect(buildModeSwitchPrompt('friend')).toContain('وضع الصداقة');
  });

  it('only sends silence nudges when listening, unmuted, idle, and under the cap', () => {
    const ready = {
      status: 'listening' as const,
      muted: false,
      activeToolCount: 0,
      silenceMs: SILENCE_NUDGE_MS,
      nudgesSent: 0,
    };

    expect(shouldSendSilenceNudge(ready)).toBe(true);
    expect(shouldSendSilenceNudge({ ...ready, silenceMs: SILENCE_NUDGE_MS - 1 })).toBe(false);
    expect(shouldSendSilenceNudge({ ...ready, muted: true })).toBe(false);
    expect(shouldSendSilenceNudge({ ...ready, status: 'speaking' })).toBe(false);
    expect(shouldSendSilenceNudge({ ...ready, status: 'idle' })).toBe(false);
    expect(shouldSendSilenceNudge({ ...ready, activeToolCount: 1 })).toBe(false);
    expect(shouldSendSilenceNudge({ ...ready, mediaPlaying: true })).toBe(false);
    expect(shouldSendSilenceNudge({ ...ready, nudgesSent: MAX_SILENCE_NUDGES })).toBe(false);
  });
});
