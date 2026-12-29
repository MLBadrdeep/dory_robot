import { describe, expect, it } from 'vitest';
import {
  base64ToInt16,
  computeRmsLevel,
  createSilenceBase64,
  downsampleFloat32,
  encodeGainedPcmBase64,
  float32ToInt16Pcm,
  int16PcmToFloat32,
  int16ToBase64,
} from './pcm.ts';

describe('PCM audio utilities', () => {
  it('converts Float32 samples to Int16 PCM with safe clamping', () => {
    const input = new Float32Array([-1.5, -1, -0.5, 0, 0.5, 1, 1.5, Number.NaN]);
    const pcm = float32ToInt16Pcm(input);

    expect(Array.from(pcm)).toEqual([-32768, -32768, -16384, 0, 16384, 32767, 32767, 0]);
  });

  it('roundtrips Int16 PCM through Float32 accurately', () => {
    const original = new Int16Array([-32768, -16384, 0, 16384, 32767]);
    const float32 = int16PcmToFloat32(original);
    const roundtripped = float32ToInt16Pcm(float32);

    expect(Array.from(roundtripped)).toEqual(Array.from(original));
  });

  it('downsamples 48 kHz audio to 16 kHz and preserves signal without mutating input', () => {
    const input = new Float32Array(480);
    for (let i = 0; i < input.length; i += 1) {
      input[i] = 0.5;
    }
    const snapshot = new Float32Array(input);

    const downsampled = downsampleFloat32(input, 48000, 16000);

    expect(downsampled.length).toBe(160);
    expect(downsampled[0]).toBeCloseTo(0.5, 5);
    expect(downsampled[159]).toBeCloseTo(0.5, 5);
    expect(Array.from(input)).toEqual(Array.from(snapshot));
  });

  it('returns a fresh copy when sample rates already match', () => {
    const input = new Float32Array([0.1, -0.2, 0.3]);
    const result = downsampleFloat32(input, 16000, 16000);

    expect(result).not.toBe(input);
    expect(Array.from(result)).toEqual(Array.from(input));
  });

  it('roundtrips Int16 PCM through base64 in little-endian byte order', () => {
    const original = new Int16Array([-32768, -1234, 0, 42, 256, 32767]);
    const encoded = int16ToBase64(original);
    const decoded = base64ToInt16(encoded);

    expect(Array.from(decoded)).toEqual(Array.from(original));
  });

  it('handles empty buffers gracefully', () => {
    expect(downsampleFloat32(new Float32Array(0), 48000, 16000).length).toBe(0);
    expect(int16ToBase64(new Int16Array(0))).toBe('');
    expect(base64ToInt16('').length).toBe(0);
    expect(computeRmsLevel(new Float32Array(0))).toBe(0);
  });

  it('computes RMS levels bounded in [0, 1]', () => {
    const silence = new Float32Array([0, 0, 0, 0]);
    const fullScale = new Float32Array([1, -1, 1, -1]);
    const clipped = new Float32Array([3, -3]);

    expect(computeRmsLevel(silence)).toBe(0);
    expect(computeRmsLevel(fullScale)).toBeCloseTo(1, 5);
    expect(computeRmsLevel(clipped)).toBe(1);
  });

  it('creates cached base64 digital silence chunks of exact sample count', () => {
    expect(createSilenceBase64(0)).toBe('');
    expect(createSilenceBase64(-10)).toBe('');

    const first = createSilenceBase64(1024);
    const second = createSilenceBase64(1024);
    expect(first).toBe(second);

    const decoded = base64ToInt16(first);
    expect(decoded.length).toBe(1024);
    expect(decoded.every((s) => s === 0)).toBe(true);
  });

  it('boosts quiet PCM cleanly with soft-knee limiting and no integer overflow', () => {
    const quiet = new Float32Array([0, 0.05, -0.05, 0.1]);
    const boosted = int16PcmToFloat32(base64ToInt16(encodeGainedPcmBase64(quiet, 3)));
    expect(computeRmsLevel(boosted)).toBeGreaterThan(computeRmsLevel(quiet) * 2.5);
    expect(boosted[1]).toBeCloseTo(0.15, 2);

    const hot = new Float32Array([0.6, -0.9, 1.0, -1.0]);
    const limited = base64ToInt16(encodeGainedPcmBase64(hot, 4));
    for (const s of limited) {
      expect(s).toBeGreaterThanOrEqual(-32768);
      expect(s).toBeLessThanOrEqual(32767);
    }
    expect(encodeGainedPcmBase64(new Float32Array(0), 2)).toBe('');
  });
});
