/**
 * Pure PCM audio conversion, downsampling, base64 encoding, and RMS level utilities.
 * Zero browser, DOM, or Web Audio dependencies.
 */

const INT16_MAX = 32767;
const INT16_MIN = -32768;
const BASE64_CHUNK_SIZE = 0x8000;

/**
 * Downsamples mono Float32 audio from `inputSampleRate` to `targetSampleRate`
 * using box-car averaging over each target sample window.
 * Always returns a new Float32Array without mutating `input`.
 */
export function downsampleFloat32(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate: number,
): Float32Array {
  if (inputSampleRate <= 0 || targetSampleRate <= 0) {
    throw new RangeError('Sample rates must be positive numbers.');
  }

  if (input.length === 0) {
    return new Float32Array(0);
  }

  if (inputSampleRate === targetSampleRate) {
    return new Float32Array(input);
  }

  if (targetSampleRate > inputSampleRate) {
    throw new RangeError(
      `Upsampling from ${inputSampleRate} Hz to ${targetSampleRate} Hz is not supported.`,
    );
  }

  const ratio = inputSampleRate / targetSampleRate;
  const outputLength = Math.floor(input.length / ratio);
  if (outputLength === 0) {
    return new Float32Array(0);
  }

  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(Math.floor((i + 1) * ratio), input.length);
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j] ?? 0;
      count += 1;
    }
    output[i] = count > 0 ? sum / count : 0;
  }

  return output;
}

/**
 * Converts normalized Float32 samples (`[-1, 1]`) into signed 16-bit PCM (`Int16Array`),
 * clamping out-of-range inputs safely.
 */
export function float32ToInt16Pcm(samples: Float32Array): Int16Array {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const raw = samples[i] ?? 0;
    const clamped = Math.max(-1, Math.min(1, Number.isFinite(raw) ? raw : 0));
    pcm[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * INT16_MAX);
  }
  return pcm;
}

/**
 * Converts signed 16-bit PCM samples (`Int16Array`) into normalized Float32 samples (`[-1, 1]`).
 */
export function int16PcmToFloat32(pcm16: Int16Array): Float32Array {
  const float32 = new Float32Array(pcm16.length);
  for (let i = 0; i < pcm16.length; i += 1) {
    const sample = pcm16[i] ?? 0;
    float32[i] = sample < 0 ? sample / 32768 : sample / INT16_MAX;
  }
  return float32;
}

/**
 * Encodes an `Int16Array` (little-endian PCM) to a base64 string using chunked conversion
 * to avoid call-stack overflow on large buffers.
 */
export function int16ToBase64(pcm16: Int16Array): string {
  const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
  if (bytes.length === 0) {
    return '';
  }

  const chunks: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK_SIZE) {
    const slice = bytes.subarray(offset, offset + BASE64_CHUNK_SIZE);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

/**
 * Decodes a base64-encoded little-endian 16-bit PCM buffer into an `Int16Array`.
 */
export function base64ToInt16(base64: string): Int16Array {
  if (base64.length === 0) {
    return new Int16Array(0);
  }

  const binary = atob(base64);
  const byteLength = binary.length - (binary.length % 2);
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  const sampleCount = byteLength / 2;
  const view = new DataView(bytes.buffer);
  const pcm = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    pcm[i] = view.getInt16(i * 2, true);
  }
  return pcm;
}

/**
 * Computes normalized RMS audio level clamped to `[0, 1]`.
 */
export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) {
    return 0;
  }

  let sumSquares = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i] ?? 0;
    const safe = Number.isFinite(s) ? s : 0;
    sumSquares += safe * safe;
  }

  const rms = Math.sqrt(sumSquares / samples.length);
  return Math.max(0, Math.min(1, rms));
}

const silenceBase64Cache = new Map<number, string>();

/**
 * Returns a cached base64-encoded silent 16-bit PCM chunk with `sampleCount` zero samples.
 * Keeps Gemini Live's server-side VAD clock advancing when local gating suppresses noise/other speakers.
 */
export function createSilenceBase64(sampleCount: number): string {
  const count = Math.floor(sampleCount);
  if (count <= 0) {
    return '';
  }
  const cached = silenceBase64Cache.get(count);
  if (cached !== undefined) {
    return cached;
  }
  const encoded = int16ToBase64(new Int16Array(count));
  silenceBase64Cache.set(count, encoded);
  return encoded;
}

/**
 * Applies linear gain with a soft-knee limiter above 0.85 and encodes to base64 Int16 PCM.
 * Used for boosting quiet close microphones without clipping or amplifying rejected background audio.
 */
export function encodeGainedPcmBase64(samples: Float32Array, gain: number): string {
  if (samples.length === 0) {
    return '';
  }
  const safeGain = Number.isFinite(gain) ? Math.max(0, Math.min(8, gain)) : 1;
  if (Math.abs(safeGain - 1) < 0.001) {
    return int16ToBase64(float32ToInt16Pcm(samples));
  }
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const raw = (samples[i] ?? 0) * safeGain;
    const abs = Math.abs(raw);
    if (abs <= 0.85) {
      out[i] = Number.isFinite(raw) ? raw : 0;
    } else if (Number.isFinite(raw)) {
      out[i] = Math.sign(raw) * (0.85 + 0.15 * Math.tanh((abs - 0.85) / 0.15));
    } else {
      out[i] = 0;
    }
  }
  return int16ToBase64(float32ToInt16Pcm(out));
}

export { INT16_MAX, INT16_MIN };
