import { describe, expect, it } from 'vitest';
import {
  clearVoiceprint,
  ClosestSpeakerFocusGate,
  loadVoiceFocusMode,
  loadVoiceLockEnabled,
  loadVoiceprint,
  REQUIRED_ENROLLMENT_FRAMES,
  saveVoiceFocusMode,
  saveVoiceLockEnabled,
  saveVoiceprint,
  SpeakerEnrollmentSession,
  SpeakerVerificationGate,
  type StorageLike,
} from './speakerLock.ts';

function synthVoiceFrame(
  sampleRate: number,
  f0Hz: number,
  harmonics: readonly number[],
  amplitude: number,
  phaseOffset: number,
  length = 2048,
): Float32Array {
  const frame = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = (i + phaseOffset) / sampleRate;
    let sample = 0;
    for (let h = 0; h < harmonics.length; h += 1) {
      sample += harmonics[h]! * Math.sin(2 * Math.PI * f0Hz * (h + 1) * t);
    }
    frame[i] = sample * amplitude;
  }
  return frame;
}

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

describe('speakerLock', () => {
  const SR = 16_000;
  // Bright child-like voice (high F0 + strong upper harmonics)
  const childHarmonics = [0.6, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2];
  // Deeper adult male voice (low F0 + dominant lower harmonics)
  const adultHarmonics = [0.9, 0.55, 0.25, 0.1, 0.04, 0.02];

  it('enrolls the first speaker and matches their voice even at lower volume', () => {
    const session = new SpeakerEnrollmentSession(REQUIRED_ENROLLMENT_FRAMES);
    let last = { accepted: false, progress: 0, ready: false };
    for (let i = 0; i < REQUIRED_ENROLLMENT_FRAMES; i += 1) {
      const frame = synthVoiceFrame(SR, 290, childHarmonics, 0.22, i * 2048);
      last = session.addFrame(frame, SR);
    }
    expect(last.ready).toBe(true);
    expect(last.progress).toBe(1);

    const vp = session.buildVoiceprint('dev-1', 'ملك');
    expect(vp.ownerName).toBe('ملك');
    expect(vp.melMean).toHaveLength(16);
    expect(vp.meanF0Hz).toBeGreaterThan(250);

    const gate = new SpeakerVerificationGate(vp, 'balanced');
    // Same child voice at half volume (distance/volume invariance)
    const quieterChild = synthVoiceFrame(SR, 292, childHarmonics, 0.11, 50_000);
    const verdict = gate.evaluate(quieterChild, SR, 1000);
    expect(verdict.decision).toBe('match');
    expect(verdict.allowAudio).toBe(true);
  });

  it('rejects a different speaker voice after consecutive voiced frames', () => {
    const session = new SpeakerEnrollmentSession(10);
    for (let i = 0; i < 10; i += 1) {
      session.addFrame(synthVoiceFrame(SR, 290, childHarmonics, 0.22, i * 2048), SR);
    }
    const vp = session.buildVoiceprint('dev-1', 'ملك');
    const gate = new SpeakerVerificationGate(vp, 'balanced');

    const adultFrame1 = synthVoiceFrame(SR, 115, adultHarmonics, 0.25, 0);
    const adultFrame2 = synthVoiceFrame(SR, 115, adultHarmonics, 0.25, 2048);

    gate.evaluate(adultFrame1, SR, 1000);
    const second = gate.evaluate(adultFrame2, SR, 1150);
    expect(second.decision).toBe('rejected');
    expect(second.allowAudio).toBe(false);
  });

  it('classifies quiet frames as silence and holds briefly after a matched word', () => {
    const session = new SpeakerEnrollmentSession(8);
    for (let i = 0; i < 8; i += 1) {
      session.addFrame(synthVoiceFrame(SR, 290, childHarmonics, 0.22, i * 2048), SR);
    }
    const gate = new SpeakerVerificationGate(session.buildVoiceprint('dev-1', 'آدم'), 'balanced');

    const silence = new Float32Array(2048);
    expect(gate.evaluate(silence, SR, 500)).toMatchObject({ decision: 'silence', allowAudio: false });

    expect(gate.evaluate(synthVoiceFrame(SR, 290, childHarmonics, 0.22, 0), SR, 1000).allowAudio).toBe(
      true,
    );
    // Short consonant gap right after a matched word stays open
    expect(gate.evaluate(silence, SR, 1200)).toMatchObject({ decision: 'silence', allowAudio: true });
    // After holdover expires, silence closes cleanly
    expect(gate.evaluate(silence, SR, 2000)).toMatchObject({ decision: 'silence', allowAudio: false });
  });

  it('persists voiceprint and defaults voiceLockEnabled to true', () => {
    const store = memoryStorage();
    expect(loadVoiceLockEnabled(store)).toBe(true);
    expect(loadVoiceprint(store)).toBeNull();

    const session = new SpeakerEnrollmentSession(8);
    for (let i = 0; i < 8; i += 1) {
      session.addFrame(synthVoiceFrame(SR, 280, childHarmonics, 0.2, i * 2048), SR);
    }
    const vp = session.buildVoiceprint('dev-9', 'يوسف');
    saveVoiceprint(vp, store);
    saveVoiceLockEnabled(false, store);

    expect(loadVoiceprint(store)?.ownerName).toBe('يوسف');
    expect(loadVoiceLockEnabled(store)).toBe(false);

    clearVoiceprint(store);
    expect(loadVoiceprint(store)).toBeNull();
  });

  it('defaults voiceFocusMode to closest and persists voiceprint mode', () => {
    const store = memoryStorage();
    expect(loadVoiceFocusMode(store)).toBe('closest');

    saveVoiceFocusMode('voiceprint', store);
    expect(loadVoiceFocusMode(store)).toBe('voiceprint');
  });
});

function synthWhiteNoise(amplitude: number, seedStart: number, length = 1024): Float32Array {
  const frame = new Float32Array(length);
  let state = seedStart >>> 0;
  for (let i = 0; i < length; i += 1) {
    // Simple deterministic LCG in [-1, 1]
    state = (1664525 * state + 1013904223) >>> 0;
    frame[i] = ((state / 0xffffffff) * 2 - 1) * amplitude;
  }
  return frame;
}

describe('ClosestSpeakerFocusGate', () => {
  const SR = 16_000;
  const childHarmonics = [0.6, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2];
  const adultHarmonics = [0.9, 0.55, 0.25, 0.1, 0.04, 0.02];

  it('accepts a close clear speaker immediately on the first frame', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });
    const closeChild = synthVoiceFrame(SR, 290, childHarmonics, 0.22, 0, 512);

    const verdict = gate.evaluate(closeChild, SR, 1000);
    expect(verdict.decision).toBe('match');
    expect(verdict.allowAudio).toBe(true);
  });

  it('accepts a quiet close mic and recommends clean target-only gain boost', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });
    const quietClose = synthVoiceFrame(SR, 290, childHarmonics, 0.025, 0, 512);

    const verdict = gate.evaluate(quietClose, SR, 1000);
    expect(verdict.decision).toBe('match');
    expect(verdict.allowAudio).toBe(true);
    expect(verdict.recommendedGain ?? 1).toBeGreaterThan(1.5);
  });

  it('keeps gate open for soft syllables and unvoiced low-voicing speech mid-sentence', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });
    const closeChild = synthVoiceFrame(SR, 290, childHarmonics, 0.22, 0, 512);
    expect(gate.evaluate(closeChild, SR, 1000).allowAudio).toBe(true);

    // Mid-sentence consonant/soft breath: broadband unvoiced energy at moderate RMS.
    const consonantBurst = synthWhiteNoise(0.05, 42, 512);
    expect(gate.evaluate(consonantBurst, SR, 1032)).toMatchObject({
      decision: 'match',
      allowAudio: true,
    });
  });

  it('rejects a distant quieter background speaker when the gate is closed', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });
    const silence = new Float32Array(512);

    for (let i = 0; i < 6; i += 1) {
      const closeChild = synthVoiceFrame(SR, 290, childHarmonics, 0.24, i * 512, 512);
      gate.evaluate(closeChild, SR, 1000 + i * 32);
    }

    // Wait past 380 ms holdover so the gate closes cleanly.
    expect(gate.evaluate(silence, SR, 1700).allowAudio).toBe(false);

    const distantAdult = synthVoiceFrame(SR, 115, adultHarmonics, 0.05, 0, 512);
    const verdict = gate.evaluate(distantAdult, SR, 1732);
    expect(verdict.decision).toBe('rejected');
    expect(verdict.allowAudio).toBe(false);
  });

  it('rejects high-RMS broadband noise when closed without raising closest-speaker reference', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });

    const loudNoise1 = synthWhiteNoise(0.35, 1, 512);
    const loudNoise2 = synthWhiteNoise(0.35, 999, 512);
    expect(gate.evaluate(loudNoise1, SR, 1000).allowAudio).toBe(false);
    expect(gate.evaluate(loudNoise2, SR, 1032).allowAudio).toBe(false);

    // A normal close clear speaker right after noise still passes immediately.
    const closeChild = synthVoiceFrame(SR, 290, childHarmonics, 0.14, 0, 512);
    expect(gate.evaluate(closeChild, SR, 1064)).toMatchObject({
      decision: 'match',
      allowAudio: true,
    });
  });

  it('closes holdover cleanly after 380 ms of silence', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });
    const closeChild = synthVoiceFrame(SR, 290, childHarmonics, 0.22, 0, 512);
    const silence = new Float32Array(512);

    expect(gate.evaluate(closeChild, SR, 1000).allowAudio).toBe(true);
    expect(gate.evaluate(silence, SR, 1280)).toMatchObject({ decision: 'silence', allowAudio: true });
    expect(gate.evaluate(silence, SR, 1420)).toMatchObject({ decision: 'silence', allowAudio: false });
  });

  it('does not let loud speaker echo while model is speaking inflate closestRef', () => {
    const gate = new ClosestSpeakerFocusGate({ mode: 'closest', sensitivity: 'balanced' });
    const silence = new Float32Array(512);

    // Establish normal child speaking volume (~0.10 amplitude).
    const normalChild = synthVoiceFrame(SR, 290, childHarmonics, 0.10, 0, 512);
    const initial = gate.evaluate(normalChild, SR, 1000);
    expect(initial.allowAudio).toBe(true);
    const refBefore = initial.closestRef ?? 0;

    // Close gate after silence.
    expect(gate.evaluate(silence, SR, 1600).allowAudio).toBe(false);

    // Loud speaker echo arrives while Dory is speaking.
    const loudEcho = synthVoiceFrame(SR, 240, childHarmonics, 0.55, 0, 512);
    const duringModel = gate.evaluate(loudEcho, SR, 1632, { isModelSpeaking: true });
    expect(duringModel.closestRef).toBeCloseTo(refBefore, 4);

    // Close gate again, then child replies at normal volume -> must still be heard immediately!
    expect(gate.evaluate(silence, SR, 2200).allowAudio).toBe(false);
    const childReply = synthVoiceFrame(SR, 290, childHarmonics, 0.10, 1024, 512);
    expect(gate.evaluate(childReply, SR, 2232)).toMatchObject({
      decision: 'match',
      allowAudio: true,
    });
  });
});
