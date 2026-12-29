/**
 * Pure on-device Speaker Recognition, Proximity/Clarity Focus & Voice Lock DSP
 * (zero React/Web Audio/SDK imports).
 *
 * Uses a 512-point radix-2 FFT, 16-band Log-Mel filterbank (160–6800 Hz) with Cepstral Mean
 * Normalization + L2 normalization, autocorrelation F0 pitch & voicing clarity estimation,
 * spectral flatness/tonality, speech-band ratio, and adaptive noise-floor / closest-speaker
 * RMS tracking so Dory automatically focuses on the closest, clearest speaker — or optionally
 * locks onto an enrolled voiceprint.
 */

export const VOICEPRINT_STORAGE_KEY = 'dory.voiceprint';
export const VOICE_LOCK_ENABLED_KEY = 'dory.voiceLockEnabled';
export const VOICE_LOCK_SENSITIVITY_KEY = 'dory.voiceLockSensitivity';
export const VOICE_FOCUS_MODE_KEY = 'dory.voiceFocusMode';

export const VOICE_LOCK_SENSITIVITIES = ['relaxed', 'balanced', 'strict'] as const;
export type VoiceLockSensitivity = (typeof VOICE_LOCK_SENSITIVITIES)[number];

export const VOICE_FOCUS_MODES = ['closest', 'voiceprint'] as const;
export type VoiceFocusMode = (typeof VOICE_FOCUS_MODES)[number];

export const VOICE_FOCUS_MODE_LABELS: Readonly<Record<VoiceFocusMode, string>> = {
  closest: '🎯 الأقرب والأوضح تلقائياً (موصى به)',
  voiceprint: '🔒 بصمة صاحب الجهاز فقط',
};

export const VOICE_LOCK_THRESHOLDS: Readonly<Record<VoiceLockSensitivity, number>> = {
  relaxed: 0.62,
  balanced: 0.70,
  strict: 0.78,
};

export const VOICE_LOCK_LABELS: Readonly<Record<VoiceLockSensitivity, string>> = {
  relaxed: 'مرن (مساحة أوسع)',
  balanced: 'متوسط (موصى به)',
  strict: 'صارم (الأقرب والأوضح فقط)',
};

interface FocusThresholds {
  readonly openSnr: number;
  readonly openRelRatio: number;
  readonly openClarity: number;
  readonly minSpeechBand: number;
}

const FOCUS_THRESHOLDS: Readonly<Record<VoiceLockSensitivity, FocusThresholds>> = {
  relaxed: { openSnr: 1.65, openRelRatio: 0.25, openClarity: 0.40, minSpeechBand: 0.28 },
  balanced: { openSnr: 2.0, openRelRatio: 0.34, openClarity: 0.46, minSpeechBand: 0.32 },
  strict: { openSnr: 2.8, openRelRatio: 0.46, openClarity: 0.54, minSpeechBand: 0.36 },
};

/** ~0.6–1.5 seconds of clean voiced speech depending on frame size. */
export const REQUIRED_ENROLLMENT_FRAMES = 18;
const FFT_SIZE = 512;
const NUM_MEL_BANDS = 16;
const MIN_VOICE_RMS = 0.004;
const MIN_ENROLL_CLARITY = 0.40;
const HOLDOVER_MS = 380;
const EMA_ALPHA = 0.45;
const REJECT_STREAK_REQUIRED = 2;
const CLOSEST_DECAY_IDLE_MS = 1500;
const CLOSEST_DECAY_HALF_LIFE_MS = 5000;
const SUSTAIN_NOISE_MULT = 1.35;
const SUSTAIN_REL_RATIO = 0.12;
const TARGET_OUTPUT_RMS = 0.14;
const MIN_GAIN_REF_RMS = 0.015;
const MAX_OUTPUT_GAIN = 4.0;
const MODEL_SPEAKING_CLARITY_BONUS = 0.06;
const MODEL_SPEAKING_SNR_BONUS = 0.4;

export interface VoiceprintProfile {
  readonly deviceId: string;
  readonly ownerName: string;
  readonly enrolledAt: string;
  readonly sampleCount: number;
  readonly melMean: readonly number[];
  readonly meanF0Hz: number;
  readonly stdF0Hz: number;
  readonly meanCentroidHz: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

interface AcousticSignature {
  readonly melMean: readonly number[];
  readonly meanF0Hz: number;
  readonly stdF0Hz: number;
  readonly meanCentroidHz: number;
}

interface AcousticFeatures {
  readonly mel: number[];
  readonly f0Hz: number | null;
  readonly voicingCorr: number;
  readonly centroidHz: number;
  readonly rms: number;
  readonly speechBandRatio: number;
  readonly directRatio: number;
  readonly tonality: number;
  readonly clarityScore: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const hzToMel = (hz: number): number => 2595 * Math.log10(1 + hz / 700);
const melToHz = (mel: number): number => 700 * (10 ** (mel / 2595) - 1);

function buildMelFilterbank(sampleRate: number, fftSize: number, numBands: number): Float32Array[] {
  const numBins = fftSize / 2 + 1;
  const minMel = hzToMel(160);
  const maxMel = hzToMel(Math.min(6800, sampleRate / 2 - 100));
  const points: number[] = [];

  for (let i = 0; i <= numBands + 1; i += 1) {
    const mel = minMel + ((maxMel - minMel) * i) / (numBands + 1);
    const bin = Math.floor(((fftSize + 1) * melToHz(mel)) / sampleRate);
    points.push(Math.max(0, Math.min(numBins - 1, bin)));
  }

  const filters: Float32Array[] = [];
  for (let m = 1; m <= numBands; m += 1) {
    const f = new Float32Array(numBins);
    const left = points[m - 1]!;
    const center = points[m]!;
    const right = points[m + 1]!;
    const upDen = Math.max(1, center - left);
    const downDen = Math.max(1, right - center);
    for (let k = left; k < center; k += 1) {
      f[k] = (k - left) / upDen;
    }
    for (let k = center; k <= right; k += 1) {
      f[k] = Math.max(0, (right - k) / downDen);
    }
    filters.push(f);
  }
  return filters;
}

const melBankCache = new Map<number, Float32Array[]>();
function getMelBank(sampleRate: number): Float32Array[] {
  const key = Math.round(sampleRate);
  const cached = melBankCache.get(key);
  if (cached) return cached;
  const bank = buildMelFilterbank(key, FFT_SIZE, NUM_MEL_BANDS);
  melBankCache.set(key, bank);
  return bank;
}

/** In-place iterative radix-2 Cooley-Tukey FFT. */
function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 0; i < n; i += 1) {
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k += 1) {
        const angle = step * k;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const idx1 = start + k;
        const idx2 = idx1 + half;
        const tr = wr * re[idx2]! - wi * im[idx2]!;
        const ti = wr * im[idx2]! + wi * re[idx2]!;
        re[idx2] = re[idx1]! - tr;
        im[idx2] = im[idx1]! - ti;
        re[idx1] = re[idx1]! + tr;
        im[idx1] = im[idx1]! + ti;
      }
    }
  }
}

function estimateRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const s = samples[i]!;
    sum += s * s;
  }
  return Math.sqrt(sum / samples.length);
}

/** Normalized autocorrelation pitch & voicing clarity estimator (80–500 Hz). */
function estimateF0Hz(
  samples: Float32Array,
  sampleRate: number,
): { readonly f0Hz: number | null; readonly voicingCorr: number } {
  const minLag = Math.max(2, Math.floor(sampleRate / 500));
  const maxLag = Math.min(samples.length - 1, Math.floor(sampleRate / 80));
  if (maxLag <= minLag + 4) return { f0Hz: null, voicingCorr: 0 };

  const len = Math.min(samples.length, 1024);
  let energy0 = 0;
  for (let i = 0; i < len; i += 1) {
    const s = samples[i]!;
    energy0 += s * s;
  }
  if (energy0 < 1e-5) return { f0Hz: null, voicingCorr: 0 };

  let bestCorr = 0;
  let bestLag = -1;
  for (let lag = minLag; lag <= maxLag && lag < len - 16; lag += 1) {
    let dot = 0;
    let e1 = 0;
    let e2 = 0;
    const limit = len - lag;
    for (let i = 0; i < limit; i += 2) {
      const a = samples[i]!;
      const b = samples[i + lag]!;
      dot += a * b;
      e1 += a * a;
      e2 += b * b;
    }
    const corr = dot / (Math.sqrt(e1 * e2) + 1e-8);
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  const voicingCorr = clamp01(bestCorr);
  if (bestLag <= 0 || bestCorr < 0.42) {
    return { f0Hz: null, voicingCorr };
  }
  return { f0Hz: sampleRate / bestLag, voicingCorr };
}

function normalizeMel(vec: number[]): number[] {
  let mean = 0;
  for (let i = 0; i < vec.length; i += 1) mean += vec[i]!;
  mean /= vec.length;

  const out = vec.map((v) => v - mean);
  let normSq = 0;
  for (let i = 0; i < out.length; i += 1) normSq += out[i]! * out[i]!;
  const norm = Math.sqrt(normSq);
  if (norm < 1e-6) return out.map(() => 0);
  return out.map((v) => v / norm);
}

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na * nb);
  return denom < 1e-6 ? 0 : dot / denom;
}

/** Extracts volume-invariant Log-Mel signature, pitch F0, voicing, centroid, and clarity metrics. */
function analyzeAcousticFrame(samples: Float32Array, sampleRate: number): AcousticFeatures | null {
  const rms = estimateRms(samples);
  if (rms < MIN_VOICE_RMS || samples.length < FFT_SIZE) {
    return null;
  }

  const bank = getMelBank(sampleRate);
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const power = new Float32Array(FFT_SIZE / 2 + 1);
  const melAcc = new Float64Array(NUM_MEL_BANDS);

  const step = FFT_SIZE / 2;
  let frames = 0;
  let weightedFreqSum = 0;
  let magSum = 0;
  let totalPower = 0;
  let speechBandPower = 0;
  let lowMidSpeechPower = 0;
  let directPower = 0;
  let tonalityAcc = 0;

  for (let start = 0; start + FFT_SIZE <= samples.length; start += step) {
    im.fill(0);
    for (let i = 0; i < FFT_SIZE; i += 1) {
      const hann = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
      re[i] = samples[start + i]! * hann;
    }
    fftInPlace(re, im);

    let flatLogSum = 0;
    let flatLinSum = 0;
    let flatCount = 0;

    for (let k = 0; k < power.length; k += 1) {
      const freq = (k * sampleRate) / FFT_SIZE;
      const p = re[k]! * re[k]! + im[k]! * im[k]!;
      power[k] = p;
      const mag = Math.sqrt(p);
      weightedFreqSum += mag * freq;
      magSum += mag;

      if (freq > 60) {
        totalPower += p;
      }
      if (freq >= 300 && freq <= 3500) {
        speechBandPower += p;
      }
      if (freq >= 160 && freq <= 3500) {
        lowMidSpeechPower += p;
      }
      if (freq >= 900 && freq <= 4000) {
        directPower += p;
      }
      if (freq >= 180 && freq <= 4000) {
        flatLogSum += Math.log(p + 1e-12);
        flatLinSum += p + 1e-12;
        flatCount += 1;
      }
    }

    if (flatCount > 0) {
      const geomMean = Math.exp(flatLogSum / flatCount);
      const arithMean = flatLinSum / flatCount;
      tonalityAcc += clamp01(1 - geomMean / (arithMean + 1e-12));
    }

    for (let m = 0; m < NUM_MEL_BANDS; m += 1) {
      const filt = bank[m]!;
      let bandEnergy = 0;
      for (let k = 0; k < power.length; k += 1) {
        if (filt[k]! > 0) bandEnergy += filt[k]! * power[k]!;
      }
      melAcc[m] = melAcc[m]! + Math.log(Math.max(bandEnergy, 1e-10));
    }
    frames += 1;
  }

  if (frames === 0) return null;
  const rawMel: number[] = [];
  for (let m = 0; m < NUM_MEL_BANDS; m += 1) {
    rawMel.push(melAcc[m]! / frames);
  }

  const { f0Hz, voicingCorr } = estimateF0Hz(samples, sampleRate);
  const centroidHz = magSum > 1e-6 ? weightedFreqSum / magSum : 0;
  const speechBandRatio = totalPower > 1e-10 ? clamp01(speechBandPower / totalPower) : 0;
  const directRatio = lowMidSpeechPower > 1e-10 ? clamp01(directPower / lowMidSpeechPower) : 0;
  const tonality = tonalityAcc / frames;

  const voicedClarity =
    0.45 * voicingCorr +
    0.25 * speechBandRatio +
    0.20 * tonality +
    0.10 * clamp01(directRatio * 1.6);

  let clarityScore = voicedClarity;
  if (f0Hz === null && speechBandRatio >= 0.45 && tonality >= 0.45) {
    // Allow clear unvoiced consonants while capping below vowel certainty.
    const consonantClarity = Math.min(
      0.78,
      0.35 * speechBandRatio + 0.35 * tonality + 0.30 * clamp01(directRatio * 1.4),
    );
    clarityScore = Math.max(voicedClarity, consonantClarity);
  }

  return {
    mel: normalizeMel(rawMel),
    f0Hz,
    voicingCorr,
    centroidHz,
    rms,
    speechBandRatio,
    directRatio,
    tonality,
    clarityScore: clamp01(clarityScore),
  };
}

function scoreFeatures(features: AcousticFeatures, profile: AcousticSignature): number {
  const rawCosine = cosineSimilarity(features.mel, profile.melMean);
  const melScore = clamp01((rawCosine + 0.15) / 1.1);

  // Pitch similarity in semitones (strong separator between child, woman, and man voices).
  let pitchScore = 0.55;
  if (features.f0Hz && profile.meanF0Hz > 0) {
    const semitoneDiff = Math.abs(12 * Math.log2(features.f0Hz / profile.meanF0Hz));
    const tolerance = Math.max(
      3.2,
      profile.stdF0Hz > 0 ? 12 * Math.log2(1 + profile.stdF0Hz / profile.meanF0Hz) * 1.8 : 3.2,
    );
    pitchScore = Math.exp(-0.5 * (semitoneDiff / tolerance) ** 2);
  }

  // Spectral centroid similarity (captures voice brightness / vocal tract size).
  let centroidScore = 0.55;
  if (features.centroidHz > 0 && profile.meanCentroidHz > 0) {
    const ratioDiff = Math.abs(Math.log(features.centroidHz / profile.meanCentroidHz));
    centroidScore = Math.exp(-0.5 * (ratioDiff / 0.45) ** 2);
  }

  return 0.5 * melScore + 0.35 * pitchScore + 0.15 * centroidScore;
}

/** Accumulates clean voiced frames to learn the owner's voiceprint. */
export class SpeakerEnrollmentSession {
  private readonly requiredFrames: number;
  private readonly melFrames: number[][] = [];
  private readonly f0Values: number[] = [];
  private readonly centroids: number[] = [];

  constructor(requiredFrames = REQUIRED_ENROLLMENT_FRAMES) {
    this.requiredFrames = Math.max(6, requiredFrames);
  }

  addFrame(
    samples: Float32Array,
    sampleRate: number,
  ): { readonly accepted: boolean; readonly progress: number; readonly ready: boolean } {
    const features = analyzeAcousticFrame(samples, sampleRate);
    if (!features || features.clarityScore < MIN_ENROLL_CLARITY) {
      const progress = Math.min(1, this.melFrames.length / this.requiredFrames);
      return { accepted: false, progress, ready: this.melFrames.length >= this.requiredFrames };
    }

    this.melFrames.push(features.mel);
    if (features.f0Hz) {
      this.f0Values.push(features.f0Hz);
    }
    if (features.centroidHz > 0) {
      this.centroids.push(features.centroidHz);
    }

    const progress = Math.min(1, this.melFrames.length / this.requiredFrames);
    return { accepted: true, progress, ready: this.melFrames.length >= this.requiredFrames };
  }

  buildVoiceprint(deviceId: string, ownerName: string): VoiceprintProfile {
    const melSum = new Float64Array(NUM_MEL_BANDS);
    for (const frame of this.melFrames) {
      for (let i = 0; i < NUM_MEL_BANDS; i += 1) {
        melSum[i] = melSum[i]! + frame[i]!;
      }
    }
    const count = Math.max(1, this.melFrames.length);
    const melMean = normalizeMel(Array.from(melSum, (v) => v / count));

    const meanF0Hz =
      this.f0Values.length > 0
        ? this.f0Values.reduce((a, b) => a + b, 0) / this.f0Values.length
        : 0;
    const stdF0Hz =
      this.f0Values.length > 1
        ? Math.sqrt(
            this.f0Values.reduce((acc, v) => acc + (v - meanF0Hz) ** 2, 0) /
              this.f0Values.length,
          )
        : 0;
    const meanCentroidHz =
      this.centroids.length > 0
        ? this.centroids.reduce((a, b) => a + b, 0) / this.centroids.length
        : 0;

    return {
      deviceId,
      ownerName: ownerName.trim(),
      enrolledAt: new Date().toISOString(),
      sampleCount: this.melFrames.length,
      melMean,
      meanF0Hz,
      stdF0Hz,
      meanCentroidHz,
    };
  }
}

export type SpeakerGateDecision = 'silence' | 'match' | 'rejected';

export interface SpeakerGateResult {
  readonly decision: SpeakerGateDecision;
  readonly score: number | null;
  readonly allowAudio: boolean;
  readonly recommendedGain?: number;
  readonly rms?: number;
  readonly noiseFloor?: number;
  readonly closestRef?: number;
  readonly clarity?: number;
  readonly gateOpen?: boolean;
}

export interface ClosestSpeakerFocusOptions {
  readonly mode: VoiceFocusMode;
  readonly sensitivity: VoiceLockSensitivity;
  readonly voiceprint?: VoiceprintProfile | null;
}

export interface ClosestSpeakerEvaluateOptions {
  readonly isModelSpeaking?: boolean;
}

function voiceprintsEqual(a: VoiceprintProfile | null, b: VoiceprintProfile | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.enrolledAt === b.enrolledAt && a.deviceId === b.deviceId && a.sampleCount === b.sampleCount;
}

/**
 * Real-time speaker focus gate that either:
 * - `'closest'`: dynamically identifies and follows the closest, clearest speaker in the room
 *   (zero enrollment delay, rejects distant chatter and broadband noise, allows takeover if a
 *   closer & clearer speaker starts talking).
 * - `'voiceprint'`: locks onto an enrolled `VoiceprintProfile` with clarity & SNR gating.
 */
export class ClosestSpeakerFocusGate {
  private mode: VoiceFocusMode;
  private sensitivity: VoiceLockSensitivity;
  private voiceprint: VoiceprintProfile | null;

  private noiseFloorRms = 0.004;
  private closestSpeakerRms = 0;
  private outputGain = 1;
  private gateOpen = false;
  private lastAcceptedAt = 0;
  private lastEvalAt = 0;
  private smoothedScore: number | null = null;
  private rejectStreak = 0;

  constructor(options: ClosestSpeakerFocusOptions) {
    this.mode = options.mode;
    this.sensitivity = options.sensitivity;
    this.voiceprint = options.voiceprint ?? null;
  }

  setMode(mode: VoiceFocusMode): void {
    if (this.mode !== mode) {
      this.mode = mode;
      this.smoothedScore = null;
      this.rejectStreak = 0;
      this.gateOpen = false;
    }
  }

  setSensitivity(sensitivity: VoiceLockSensitivity): void {
    this.sensitivity = sensitivity;
  }

  setVoiceprint(profile: VoiceprintProfile | null): void {
    if (!voiceprintsEqual(this.voiceprint, profile)) {
      this.voiceprint = profile;
      this.smoothedScore = null;
      this.rejectStreak = 0;
    }
  }

  reset(): void {
    this.noiseFloorRms = 0.004;
    this.closestSpeakerRms = 0;
    this.outputGain = 1;
    this.gateOpen = false;
    this.lastAcceptedAt = 0;
    this.lastEvalAt = 0;
    this.smoothedScore = null;
    this.rejectStreak = 0;
  }

  private updateNoiseFloor(rms: number, clarityScore: number, isModelSpeaking: boolean): void {
    if (isModelSpeaking) return;
    if (rms < this.noiseFloorRms) {
      this.noiseFloorRms = 0.20 * rms + 0.80 * this.noiseFloorRms;
    } else if (!this.gateOpen && clarityScore < 0.32) {
      // Only let low-clarity steady noise nudge the noise floor upward slowly while closed.
      this.noiseFloorRms = 0.02 * rms + 0.98 * this.noiseFloorRms;
    }
    this.noiseFloorRms = Math.max(0.0015, Math.min(0.05, this.noiseFloorRms));
  }

  private decayClosestSpeaker(nowMs: number): void {
    if (this.closestSpeakerRms <= 0 || this.lastAcceptedAt <= 0) {
      return;
    }
    const idleMs = nowMs - this.lastAcceptedAt;
    if (idleMs <= CLOSEST_DECAY_IDLE_MS) {
      return;
    }
    const dt = this.lastEvalAt > 0 ? Math.max(0, Math.min(1000, nowMs - this.lastEvalAt)) : 32;
    const decayFactor = Math.pow(0.5, dt / CLOSEST_DECAY_HALF_LIFE_MS);
    this.closestSpeakerRms = Math.max(0, this.closestSpeakerRms * decayFactor);
    if (this.closestSpeakerRms < MIN_VOICE_RMS) {
      this.closestSpeakerRms = 0;
      this.outputGain = 1;
    }
  }

  private updateOutputGain(): void {
    if (this.closestSpeakerRms <= 0) {
      this.outputGain = 1;
      return;
    }
    const target = Math.max(
      1.0,
      Math.min(MAX_OUTPUT_GAIN, TARGET_OUTPUT_RMS / Math.max(this.closestSpeakerRms, MIN_GAIN_REF_RMS)),
    );
    this.outputGain = 0.15 * target + 0.85 * this.outputGain;
  }

  private updateClosestRms(rms: number, isFirstLock = false): void {
    if (this.closestSpeakerRms <= 0 || isFirstLock) {
      this.closestSpeakerRms = rms;
      this.outputGain = Math.max(
        1.0,
        Math.min(MAX_OUTPUT_GAIN, TARGET_OUTPUT_RMS / Math.max(rms, MIN_GAIN_REF_RMS)),
      );
    } else if (rms > this.closestSpeakerRms) {
      // Fast attack when a closer clear speaker talks.
      this.closestSpeakerRms = 0.50 * rms + 0.50 * this.closestSpeakerRms;
      this.updateOutputGain();
    } else {
      // Gentle adapt to natural speaking volume variations of the active speaker.
      this.closestSpeakerRms = 0.06 * rms + 0.94 * this.closestSpeakerRms;
      this.updateOutputGain();
    }
  }

  evaluate(
    samples: Float32Array,
    sampleRate: number,
    nowMs: number,
    options?: ClosestSpeakerEvaluateOptions,
  ): SpeakerGateResult {
    const isModelSpeaking = options?.isModelSpeaking ?? false;
    this.decayClosestSpeaker(nowMs);
    this.lastEvalAt = nowMs;

    const rms = estimateRms(samples);
    const features = analyzeAcousticFrame(samples, sampleRate);
    const th = FOCUS_THRESHOLDS[this.sensitivity];
    const snr = rms / Math.max(this.noiseFloorRms, 0.0015);
    const relativeCloseness =
      this.closestSpeakerRms > 0 ? rms / this.closestSpeakerRms : 1;
    const snrNorm = clamp01((snr - 1.2) / 5.0);
    const relNorm = clamp01((relativeCloseness - 0.12) / 0.88);
    const clarity = features?.clarityScore ?? 0;
    const focusScore = 0.55 * (0.55 * snrNorm + 0.45 * relNorm) + 0.45 * clarity;

    const withTelemetry = (result: SpeakerGateResult): SpeakerGateResult => ({
      ...result,
      rms,
      noiseFloor: this.noiseFloorRms,
      closestRef: this.closestSpeakerRms,
      clarity,
      gateOpen: this.gateOpen,
    });

    // Mode 1: Enrolled voiceprint lock (with clarity/SNR pre-check and target-only gain).
    if (this.mode === 'voiceprint' && this.voiceprint) {
      if (!features) {
        this.updateNoiseFloor(rms, 0, isModelSpeaking);
        const inHoldover = this.lastAcceptedAt > 0 && nowMs - this.lastAcceptedAt <= HOLDOVER_MS;
        return withTelemetry({
          decision: 'silence',
          score: this.smoothedScore,
          allowAudio: inHoldover,
          recommendedGain: inHoldover ? this.outputGain : 1,
        });
      }
      this.updateNoiseFloor(features.rms, features.clarityScore, isModelSpeaking);
      if (features.clarityScore < th.openClarity * 0.85 || snr < th.openSnr * 0.85) {
        return withTelemetry(this.rejectWithGrace(nowMs, focusScore));
      }

      const instant = scoreFeatures(features, this.voiceprint);
      this.smoothedScore =
        this.smoothedScore === null
          ? instant
          : EMA_ALPHA * instant + (1 - EMA_ALPHA) * this.smoothedScore;

      if (this.smoothedScore >= VOICE_LOCK_THRESHOLDS[this.sensitivity]) {
        this.lastAcceptedAt = nowMs;
        this.rejectStreak = 0;
        if (!isModelSpeaking) {
          this.updateClosestRms(features.rms);
        }
        return withTelemetry({
          decision: 'match',
          score: this.smoothedScore,
          allowAudio: true,
          recommendedGain: this.outputGain,
        });
      }
      return withTelemetry(this.rejectWithGrace(nowMs, this.smoothedScore));
    }

    // Mode 2: Automatic Closest & Clearest Speaker Focus with asymmetric attack/sustain hysteresis.
    // While OPEN, never chop soft syllables or unvoiced Arabic consonants mid-sentence!
    if (this.gateOpen) {
      const sustainFloor = Math.max(MIN_VOICE_RMS, this.noiseFloorRms * SUSTAIN_NOISE_MULT);
      const relSustainOk =
        this.closestSpeakerRms <= 0 || rms >= this.closestSpeakerRms * SUSTAIN_REL_RATIO;

      if (rms >= sustainFloor && relSustainOk) {
        this.lastAcceptedAt = nowMs;
        this.rejectStreak = 0;
        this.smoothedScore = focusScore;
        // Echo guard: never raise closestSpeakerRms while Dory's own speaker may be bleeding into the mic.
        if (!isModelSpeaking && features && features.clarityScore >= th.openClarity) {
          this.updateClosestRms(features.rms);
        }
        return withTelemetry({
          decision: 'match',
          score: focusScore,
          allowAudio: true,
          recommendedGain: this.outputGain,
        });
      }

      this.updateNoiseFloor(rms, clarity, isModelSpeaking);
      const inHoldover = this.lastAcceptedAt > 0 && nowMs - this.lastAcceptedAt <= HOLDOVER_MS;
      if (inHoldover) {
        return withTelemetry({
          decision: 'silence',
          score: this.smoothedScore,
          allowAudio: true,
          recommendedGain: this.outputGain,
        });
      }
      this.gateOpen = false;
      return withTelemetry({
        decision: 'silence',
        score: this.smoothedScore,
        allowAudio: false,
        recommendedGain: 1,
      });
    }

    // CLOSED — strict onset check to pick only the closest, clearest speaker.
    if (!features) {
      this.updateNoiseFloor(rms, 0, isModelSpeaking);
      return withTelemetry({
        decision: 'silence',
        score: this.smoothedScore,
        allowAudio: false,
        recommendedGain: 1,
      });
    }

    this.updateNoiseFloor(features.rms, features.clarityScore, isModelSpeaking);
    const requiredSnr = th.openSnr + (isModelSpeaking ? MODEL_SPEAKING_SNR_BONUS : 0);
    const requiredClarity = th.openClarity + (isModelSpeaking ? MODEL_SPEAKING_CLARITY_BONUS : 0);
    const passesOnset =
      snr >= requiredSnr &&
      relativeCloseness >= th.openRelRatio &&
      features.speechBandRatio >= th.minSpeechBand &&
      features.clarityScore >= requiredClarity;

    if (passesOnset) {
      this.gateOpen = true;
      this.lastAcceptedAt = nowMs;
      this.rejectStreak = 0;
      this.smoothedScore = focusScore;
      // Echo guard: only update closest reference when Dory is not speaking.
      if (!isModelSpeaking) {
        this.updateClosestRms(features.rms);
      }
      return withTelemetry({
        decision: 'match',
        score: focusScore,
        allowAudio: true,
        recommendedGain: this.outputGain,
      });
    }

    this.rejectStreak += 1;
    this.smoothedScore = focusScore;
    return withTelemetry({
      decision: 'rejected',
      score: focusScore,
      allowAudio: false,
      recommendedGain: 1,
    });
  }

  private rejectWithGrace(nowMs: number, score: number): SpeakerGateResult {
    this.rejectStreak += 1;
    this.smoothedScore = score;
    const stillInGrace =
      this.rejectStreak < REJECT_STREAK_REQUIRED &&
      this.lastAcceptedAt > 0 &&
      nowMs - this.lastAcceptedAt <= HOLDOVER_MS;

    return {
      decision: stillInGrace ? 'match' : 'rejected',
      score,
      allowAudio: stillInGrace,
      recommendedGain: stillInGrace ? this.outputGain : 1,
    };
  }
}

/** Real-time gate that lets only the enrolled voice through (with holdover for consonants). */
export class SpeakerVerificationGate {
  private profile: VoiceprintProfile;
  private threshold: number;
  private smoothedScore: number | null = null;
  private lastMatchAt = 0;
  private rejectStreak = 0;

  constructor(profile: VoiceprintProfile, sensitivity: VoiceLockSensitivity = 'balanced') {
    this.profile = profile;
    this.threshold = VOICE_LOCK_THRESHOLDS[sensitivity];
  }

  setSensitivity(sensitivity: VoiceLockSensitivity): void {
    this.threshold = VOICE_LOCK_THRESHOLDS[sensitivity];
  }

  setProfile(profile: VoiceprintProfile): void {
    this.profile = profile;
    this.reset();
  }

  reset(): void {
    this.smoothedScore = null;
    this.lastMatchAt = 0;
    this.rejectStreak = 0;
  }

  evaluate(
    samples: Float32Array,
    sampleRate: number,
    nowMs: number,
  ): SpeakerGateResult {
    const features = analyzeAcousticFrame(samples, sampleRate);
    if (!features) {
      // Allow short consonant gaps right after a matched word so speech is never chopped.
      const inHoldover = this.lastMatchAt > 0 && nowMs - this.lastMatchAt <= HOLDOVER_MS;
      return { decision: 'silence', score: this.smoothedScore, allowAudio: inHoldover };
    }

    const instant = scoreFeatures(features, this.profile);
    this.smoothedScore =
      this.smoothedScore === null
        ? instant
        : EMA_ALPHA * instant + (1 - EMA_ALPHA) * this.smoothedScore;

    if (this.smoothedScore >= this.threshold) {
      this.lastMatchAt = nowMs;
      this.rejectStreak = 0;
      return { decision: 'match', score: this.smoothedScore, allowAudio: true };
    }

    this.rejectStreak += 1;
    const stillInGrace =
      this.rejectStreak < REJECT_STREAK_REQUIRED &&
      this.lastMatchAt > 0 &&
      nowMs - this.lastMatchAt <= HOLDOVER_MS;

    return {
      decision: stillInGrace ? 'match' : 'rejected',
      score: this.smoothedScore,
      allowAudio: stillInGrace,
    };
  }
}

function getStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  return globalThis.localStorage ?? null;
}

export function loadVoiceprint(storage?: StorageLike | null): VoiceprintProfile | null {
  const raw = getStorage(storage)?.getItem(VOICEPRINT_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<VoiceprintProfile>;
    if (!Array.isArray(parsed.melMean) || parsed.melMean.length !== NUM_MEL_BANDS) {
      return null;
    }
    return {
      deviceId: typeof parsed.deviceId === 'string' ? parsed.deviceId : '',
      ownerName: typeof parsed.ownerName === 'string' ? parsed.ownerName : '',
      enrolledAt: typeof parsed.enrolledAt === 'string' ? parsed.enrolledAt : '',
      sampleCount: typeof parsed.sampleCount === 'number' ? parsed.sampleCount : 0,
      melMean: parsed.melMean.map((v) => Number(v) || 0),
      meanF0Hz: Number(parsed.meanF0Hz) || 0,
      stdF0Hz: Number(parsed.stdF0Hz) || 0,
      meanCentroidHz: Number(parsed.meanCentroidHz) || 0,
    };
  } catch {
    return null;
  }
}

export function saveVoiceprint(profile: VoiceprintProfile, storage?: StorageLike | null): void {
  getStorage(storage)?.setItem(VOICEPRINT_STORAGE_KEY, JSON.stringify(profile));
}

export function clearVoiceprint(storage?: StorageLike | null): void {
  const store = getStorage(storage);
  if (!store) return;
  if (store.removeItem) {
    store.removeItem(VOICEPRINT_STORAGE_KEY);
  } else {
    store.setItem(VOICEPRINT_STORAGE_KEY, '');
  }
}

export function loadVoiceLockEnabled(storage?: StorageLike | null): boolean {
  const raw = getStorage(storage)?.getItem(VOICE_LOCK_ENABLED_KEY);
  if (raw === null || raw === undefined) return true;
  return raw !== 'false';
}

export function saveVoiceLockEnabled(enabled: boolean, storage?: StorageLike | null): void {
  getStorage(storage)?.setItem(VOICE_LOCK_ENABLED_KEY, String(enabled));
}

export function loadVoiceLockSensitivity(storage?: StorageLike | null): VoiceLockSensitivity {
  const raw = getStorage(storage)?.getItem(VOICE_LOCK_SENSITIVITY_KEY);
  return raw && (VOICE_LOCK_SENSITIVITIES as readonly string[]).includes(raw)
    ? (raw as VoiceLockSensitivity)
    : 'balanced';
}

export function saveVoiceLockSensitivity(
  sensitivity: VoiceLockSensitivity,
  storage?: StorageLike | null,
): void {
  getStorage(storage)?.setItem(VOICE_LOCK_SENSITIVITY_KEY, sensitivity);
}

export function loadVoiceFocusMode(storage?: StorageLike | null): VoiceFocusMode {
  const raw = getStorage(storage)?.getItem(VOICE_FOCUS_MODE_KEY);
  return raw && (VOICE_FOCUS_MODES as readonly string[]).includes(raw)
    ? (raw as VoiceFocusMode)
    : 'closest';
}

export function saveVoiceFocusMode(mode: VoiceFocusMode, storage?: StorageLike | null): void {
  getStorage(storage)?.setItem(VOICE_FOCUS_MODE_KEY, mode);
}
