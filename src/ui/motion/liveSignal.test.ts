import { describe, expect, it } from 'vitest';
import { HISTORY_LENGTH, initialSignal, stepLiveSignal } from './liveSignal.ts';

const step = (s: ReturnType<typeof initialSignal>, over: Partial<Parameters<typeof stepLiveSignal>[1]> = {}) =>
  stepLiveSignal(s, { frame: s.frame + 1, status: 'listening', muted: false, rawLevel: 0, ...over });

describe('stepLiveSignal', () => {
  it('never mutates the previous signal', () => {
    const prev = initialSignal();
    const snapshot = structuredClone(prev);
    step(prev, { rawLevel: 1 });

    expect(prev).toEqual(snapshot);
  });

  it('attacks fast and releases slowly', () => {
    const up = step(initialSignal('listening'), { rawLevel: 1 });
    const down = step(up, { rawLevel: 0 });

    expect(up.level).toBeCloseTo(0.38, 5);
    expect(up.level - down.level).toBeLessThan(up.level * 0.1);
  });

  it('ignores audio while muted or not live', () => {
    expect(step(initialSignal(), { muted: true, rawLevel: 1 }).level).toBe(0);
    expect(step(initialSignal(), { status: 'idle', rawLevel: 1 }).level).toBe(0);
  });

  it('keeps a fixed-length waveform history', () => {
    let s = initialSignal('listening');
    for (let i = 0; i < 5; i += 1) {
      s = step(s, { rawLevel: 1 });
    }
    expect(s.history).toHaveLength(HISTORY_LENGTH);
    expect(s.history.at(-1)).toBe(s.level);
  });

  it('records state changes and session start', () => {
    const a = step(initialSignal('idle'), { status: 'connecting' });
    const b = step(a, { status: 'listening' });
    const c = step(b, { status: 'speaking' });
    const d = step(c, { status: 'idle' });

    expect(a.statusChangedAt).toBe(a.clock);
    expect(b.sessionStartedAt).toBe(b.clock);
    expect(c.sessionStartedAt).toBe(b.clock);
    expect(d.sessionStartedAt).toBeNull();
  });
});
