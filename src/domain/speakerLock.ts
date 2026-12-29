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
  readonly minSnr: number;
  readonly minRelRatio: number;
  readonly minClarity: number;
  readonly minFocus: number;
}

const FOCUS_THRESHOLDS: Readonly<Record<VoiceLockSensitivity, FocusThresholds>> = {
  relaxed: { minSnr: 2.0, minRelRatio: 0.34, minClarity: 0.38, minFocus: 0.42 },
  balanced: { minSnr: 2.5, minRelRatio: 0.45, minClarity: 0.45, minFocus: 0.50 },
  strict: { minSnr: 3.2, minRelRatio: 0.56, minClarity: 0.52, minFocus: 0.58 },
};

/** ~1.2–2.3 seconds of clean voiced speech depending on frame size. */
export const REQUIRED_ENROLLMENT_FRAMES = 18;
const FFT_SIZE = 512;
const NUM_MEL_BANDS = 16;
const MIN_VOICE_RMS = 0.012;
const MIN_ENROLL_CLARITY = 0.40;
const HOLDOVER_MS = 260;
const EMA_ALPHA = 0.45;
const REJECT_STREAK_REQUIRED = 2;
const ACTIVE_SPEAKER_IDLE_MS = 4500;
const CLOSEST_DECAY_IDLE_MS = 3000;
const CLOSEST_DECAY_HALF_LIFE_MS = 10_000;
const TAKEOVER_RMS_RATIO = 1.25;
const TAKEOVER_STREAK_REQUIRED = 2;
const MODEL_SPEAKING_BARGE_BONUS = 0.08;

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

interface ActiveSpeakerState {
  melMean: number[];
  meanF0Hz: number;
  stdF0Hz: number;
  f0M2: number;
  f0Count: number;
  meanCentroidHz: number;
  frameCount: number;
  lastHeardAt: number;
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

  private noiseFloorRms = 0.008;
  private closestSpeakerRms = 0;
  private lastAcceptedAt = 0;
  private lastEvalAt = 0;
  private smoothedScore: number | null = null;
  private rejectStreak = 0;
  private takeoverStreak = 0;
  private activeSpeaker: ActiveSpeakerState | null = null;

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
      this.takeoverStreak = 0;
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
    this.noiseFloorRms = 0.008;
    this.closestSpeakerRms = 0;
    this.lastAcceptedAt = 0;
    this.lastEvalAt = 0;
    this.smoothedScore = null;
    this.rejectStreak = 0;
    this.takeoverStreak = 0;
    this.activeSpeaker = null;
  }

  private updateNoiseFloor(rms: number, clarityScore: number, isModelSpeaking: boolean): void {
    if (isModelSpeaking) return;
    if (rms < this.noiseFloorRms) {
      this.noiseFloorRms = 0.25 * rms + 0.75 * this.noiseFloorRms;
    } else if (clarityScore < 0.35) {
      // Only let low-clarity steady noise nudge the noise floor upward slowly.
      this.noiseFloorRms = 0.03 * rms + 0.97 * this.noiseFloorRms;
    }
    this.noiseFloorRms = Math.max(0.003, Math.min(0.08, this.noiseFloorRms));
  }

  private decayClosestSpeaker(nowMs: number): void {
    if (this.closestSpeakerRms <= 0 || this.lastAcceptedAt <= 0) {
      return;
    }
    const idleMs = nowMs - this.lastAcceptedAt;
    if (idleMs <= CLOSEST_DECAY_IDLE_MS) {
      return;
    }
    const dt = this.lastEvalAt > 0 ? Math.max(0, Math.min(1000, nowMs - this.lastEvalAt)) : 64;
    const decayFactor = Math.pow(0.5, dt / CLOSEST_DECAY_HALF_LIFE_MS);
    this.closestSpeakerRms = Math.max(0, this.closestSpeakerRms * decayFactor);
    if (this.closestSpeakerRms < MIN_VOICE_RMS) {
      this.closestSpeakerRms = 0;
    }
  }

  private seedActiveSpeaker(features: AcousticFeatures, nowMs: number): void {
    this.activeSpeaker = {
      melMean: [...features.mel],
      meanF0Hz: features.f0Hz ?? 0,
      stdF0Hz: 0,
      f0M2: 0,
      f0Count: features.f0Hz ? 1 : 0,
      meanCentroidHz: features.centroidHz,
      frameCount: 1,
      lastHeardAt: nowMs,
    };
  }

  private updateActiveSpeaker(features: AcousticFeatures, nowMs: number): void {
    if (!this.activeSpeaker) {
      this.seedActiveSpeaker(features, nowMs);
      return;
    }

    const alpha = Math.max(0.08, 1 / Math.min(20, this.activeSpeaker.frameCount + 1));
    const updatedMel = this.activeSpeaker.melMean.map(
      (v, i) => (1 - alpha) * v + alpha * (features.mel[i] ?? 0),
    );
    this.activeSpeaker.melMean = normalizeMel(updatedMel);

    if (features.f0Hz) {
      this.activeSpeaker.f0Count += 1;
      const n = this.activeSpeaker.f0Count;
      const delta = features.f0Hz - this.activeSpeaker.meanF0Hz;
      this.activeSpeaker.meanF0Hz += delta / n;
      const delta2 = features.f0Hz - this.activeSpeaker.meanF0Hz;
      this.activeSpeaker.f0M2 += delta * delta2;
      this.activeSpeaker.stdF0Hz = n > 1 ? Math.sqrt(this.activeSpeaker.f0M2 / n) : 0;
    }

    if (features.centroidHz > 0) {
      this.activeSpeaker.meanCentroidHz =
        this.activeSpeaker.meanCentroidHz > 0
          ? (1 - alpha) * this.activeSpeaker.meanCentroidHz + alpha * features.centroidHz
          : features.centroidHz;
    }

    this.activeSpeaker.frameCount += 1;
    this.activeSpeaker.lastHeardAt = nowMs;
  }

  private updateClosestRms(rms: number, isTakeover: boolean): void {
    if (this.closestSpeakerRms <= 0 || isTakeover || rms > this.closestSpeakerRms) {
      // Fast attack when a closer clear speaker talks (or on takeover).
      this.closestSpeakerRms =
        this.closestSpeakerRms <= 0 || isTakeover ? rms : 0.65 * rms + 0.35 * this.closestSpeakerRms;
    } else {
      // Gentle adapt to natural speaking volume variations of the active speaker.
      this.closestSpeakerRms = 0.08 * rms + 0.92 * this.closestSpeakerRms;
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
    if (!features) {
      this.updateNoiseFloor(rms, 0, isModelSpeaking);
      this.takeoverStreak = 0;
      const inHoldover = this.lastAcceptedAt > 0 && nowMs - this.lastAcceptedAt <= HOLDOVER_MS;
      return { decision: 'silence', score: this.smoothedScore, allowAudio: inHoldover };
    }

    this.updateNoiseFloor(features.rms, features.clarityScore, isModelSpeaking);

    const th = FOCUS_THRESHOLDS[this.sensitivity];
    const snr = features.rms / Math.max(this.noiseFloorRms, 0.004);
    const relativeCloseness =
      this.closestSpeakerRms > 0 ? features.rms / this.closestSpeakerRms : 1;
    const snrNorm = clamp01((snr - 1.2) / 5.0);
    const relNorm = clamp01((relativeCloseness - 0.15) / 0.85);
    const proximityScore = 0.55 * snrNorm + 0.45 * relNorm;
    const focusScore = 0.55 * proximityScore + 0.45 * features.clarityScore;

    // Mode 1: Enrolled voiceprint lock (with clarity/SNR pre-check).
    if (this.mode === 'voiceprint' && this.voiceprint) {
      if (features.clarityScore < th.minClarity * 0.85 || snr < th.minSnr * 0.85) {
        return this.rejectWithGrace(nowMs, focusScore);
      }

      const instant = scoreFeatures(features, this.voiceprint);
      this.smoothedScore =
        this.smoothedScore === null
          ? instant
          : EMA_ALPHA * instant + (1 - EMA_ALPHA) * this.smoothedScore;

      if (this.smoothedScore >= VOICE_LOCK_THRESHOLDS[this.sensitivity]) {
        this.lastAcceptedAt = nowMs;
        this.rejectStreak = 0;
        this.updateClosestRms(features.rms, false);
        return { decision: 'match', score: this.smoothedScore, allowAudio: true };
      }
      return this.rejectWithGrace(nowMs, this.smoothedScore);
    }

    // Mode 2: Automatic Closest & Clearest Speaker Focus.
    if (features.clarityScore < th.minClarity) {
      this.takeoverStreak = 0;
      return this.rejectWithGrace(nowMs, focusScore);
    }

    const requiredFocus = isModelSpeaking ? th.minFocus + MODEL_SPEAKING_BARGE_BONUS : th.minFocus;
    const isCloseAndClear =
      snr >= th.minSnr &&
      relativeCloseness >= th.minRelRatio &&
      focusScore >= requiredFocus;

    const active = this.activeSpeaker;
    const activeRecent =
      active !== null && nowMs - active.lastHeardAt < ACTIVE_SPEAKER_IDLE_MS;
    const voiceMatch =
      active !== null && active.frameCount >= 4 ? scoreFeatures(features, active) : null;

    // Voice-match continuity keeps slightly softer word endings of the same identified speaker.
    if (
      voiceMatch !== null &&
      voiceMatch >= 0.68 &&
      snr >= th.minSnr * 0.75 &&
      relativeCloseness >= th.minRelRatio * 0.70 &&
      !isModelSpeaking
    ) {
      this.takeoverStreak = 0;
      this.rejectStreak = 0;
      this.lastAcceptedAt = nowMs;
      this.smoothedScore = focusScore;
      this.updateClosestRms(features.rms, false);
      if (features.voicingCorr >= 0.48) {
        this.updateActiveSpeaker(features, nowMs);
      } else if (this.activeSpeaker) {
        this.activeSpeaker.lastHeardAt = nowMs;
      }
      return { decision: 'match', score: focusScore, allowAudio: true };
    }

    // Competing different voice while active speaker was recently talking.
    if (activeRecent && voiceMatch !== null && voiceMatch < 0.55) {
      const genuinelyCloser =
        this.closestSpeakerRms > 0 &&
        features.rms >= this.closestSpeakerRms * TAKEOVER_RMS_RATIO &&
        features.clarityScore >= th.minClarity &&
        focusScore >= requiredFocus;

      if (genuinelyCloser) {
        this.takeoverStreak += 1;
        this.rejectStreak = 0;
        this.lastAcceptedAt = nowMs;
        this.smoothedScore = focusScore;
        if (this.takeoverStreak >= TAKEOVER_STREAK_REQUIRED) {
          this.seedActiveSpeaker(features, nowMs);
          this.updateClosestRms(features.rms, true);
          this.takeoverStreak = 0;
        }
        return { decision: 'match', score: focusScore, allowAudio: true };
      }

      this.takeoverStreak = 0;
      return this.rejectWithGrace(nowMs, focusScore);
    }

    if (!isCloseAndClear) {
      this.takeoverStreak = 0;
      return this.rejectWithGrace(nowMs, focusScore);
    }

    // Active speaker has been silent long enough: let a new close & clear speaker take over cleanly.
    if (active !== null && !activeRecent && voiceMatch !== null && voiceMatch < 0.55) {
      this.takeoverStreak += 1;
      this.rejectStreak = 0;
      this.lastAcceptedAt = nowMs;
      this.smoothedScore = focusScore;
      if (this.takeoverStreak >= TAKEOVER_STREAK_REQUIRED) {
        this.seedActiveSpeaker(features, nowMs);
        this.updateClosestRms(features.rms, true);
        this.takeoverStreak = 0;
      }
      return { decision: 'match', score: focusScore, allowAudio: true };
    }

    // First-frame immediate accept for a close, clear speaker (zero enrollment delay).
    this.takeoverStreak = 0;
    this.rejectStreak = 0;
    this.lastAcceptedAt = nowMs;
    this.smoothedScore = focusScore;
    this.updateClosestRms(features.rms, false);
    if (features.voicingCorr >= 0.48) {
      this.updateActiveSpeaker(features, nowMs);
    } else if (this.activeSpeaker) {
      this.activeSpeaker.lastHeardAt = nowMs;
    }

    return { decision: 'match', score: focusScore, allowAudio: true };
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
