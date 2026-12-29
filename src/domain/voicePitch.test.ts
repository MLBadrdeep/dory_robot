import { describe, expect, it } from 'vitest';
import { StreamingChildVoiceShifter } from './voicePitch.ts';

function estimateFrequencyHz(samples: Float32Array, sampleRate: number): number {
  let crossings = 0;
  let first = -1;
  let last = -1;
  for (let i = 1; i < samples.length; i += 1) {
    if (samples[i - 1]! <= 0 && samples[i]! > 0) {
      if (first === -1) first = i;
      last = i;
      crossings += 1;
    }
  }
  if (crossings < 2 || last <= first) return 0;
  return ((crossings - 1) * sampleRate) / (last - first);
}

function runSineTest(sampleRate: number, inputHz: number, factor: number): Float32Array {
  const shifter = new StreamingChildVoiceShifter(sampleRate, factor);
  const totalSamples = Math.floor(sampleRate * 0.5);
  const chunkSize = 480; // 20 ms chunks at 24 kHz
  const outParts: Float32Array[] = [];

  for (let start = 0; start < totalSamples; start += chunkSize) {
    const len = Math.min(chunkSize, totalSamples - start);
    const chunk = new Float32Array(len);
    for (let i = 0; i < len; i += 1) {
      chunk[i] = 0.5 * Math.sin((2 * Math.PI * inputHz * (start + i)) / sampleRate);
    }
    const processed = shifter.process(chunk);
    if (processed.length > 0) {
      outParts.push(processed);
    }
  }

  const totalOut = outParts.reduce((acc, p) => acc + p.length, 0);
  const out = new Float32Array(totalOut);
  let offset = 0;
  for (const part of outParts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

describe('StreamingChildVoiceShifter', () => {
  it('passes audio through unchanged when pitch factor is 1.0', () => {
    const shifter = new StreamingChildVoiceShifter(24_000, 1.0);
    const input = new Float32Array([0, 0.25, -0.25, 0.5]);
    expect(shifter.process(input)).toBe(input);
  });

  it('shifts pitch upward by factor while keeping 1.0x speaking speed', () => {
    const sampleRate = 24_000;
    const inputHz = 220;

    for (const factor of [1.2, 1.26]) {
      const out = runSineTest(sampleRate, inputHz, factor);
      expect(out.length).toBeGreaterThan(sampleRate * 0.5 * 0.85);
      expect(out.length).toBeLessThan(sampleRate * 0.5 * 1.1);

      for (const sample of out) {
        expect(Number.isFinite(sample)).toBe(true);
        expect(Math.abs(sample)).toBeLessThanOrEqual(1);
      }

      // Measure steady-state middle segment to skip initial prime transient
      const mid = out.slice(Math.floor(out.length * 0.2), Math.floor(out.length * 0.85));
      const measuredHz = estimateFrequencyHz(mid, sampleRate);
      const expectedHz = inputHz * factor;
      expect(measuredHz).toBeGreaterThan(expectedHz * 0.92);
      expect(measuredHz).toBeLessThan(expectedHz * 1.08);
    }
  });

  it('supports live setPitchFactor and clean reset', () => {
    const shifter = new StreamingChildVoiceShifter(24_000, 1.2);
    shifter.setPitchFactor(1.0);
    expect(shifter.getPitchFactor()).toBe(1.0);
    const sample = new Float32Array([0.1, 0.2]);
    expect(shifter.process(sample)).toBe(sample);
    shifter.reset();
    shifter.setPitchFactor(1.26);
    expect(shifter.getPitchFactor()).toBe(1.26);
  });
});
