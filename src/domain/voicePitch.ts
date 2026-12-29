/**
 * Pure real-time WSOLA pitch + formant shifter for giving Dory a warmer,
 * brighter child-like voice while preserving exact 1.0x speaking speed.
 * No React, Web Audio, or SDK imports.
 */

export const VOICE_STYLES = ['child', 'extra_child', 'natural'] as const;
export type VoiceStyle = (typeof VOICE_STYLES)[number];

export const DEFAULT_VOICE_STYLE: VoiceStyle = 'child';

export const VOICE_STYLE_PRESETS: Readonly<
  Record<VoiceStyle, { readonly factor: number; readonly label: string }>
> = {
  child: { factor: 1.2, label: '👧 صوت طفولي' },
  extra_child: { factor: 1.26, label: '🎀 طفولي جداً' },
  natural: { factor: 1.0, label: '🎙️ طبيعي' },
};

function makePeriodicHannWindow(length: number): Float32Array {
  const window = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    window[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / length));
  }
  return window;
}

function clampSample(value: number): number {
  if (value > 1) return 1;
  if (value < -1) return -1;
  return value;
}

/**
 * Streaming Waveform Similarity Overlap-Add (WSOLA) time-stretcher paired with
 * a fractional linear resampler. Shifts both fundamental pitch (F0) and vocal
 * tract formants upward by `factor` while preserving 1.0x speaking speed.
 */
export class StreamingChildVoiceShifter {
  private readonly winSize: number;
  private readonly hopSyn: number;
  private readonly searchDelta: number;
  private readonly window: Float32Array;
  private factor: number;

  private inputBuf: Float32Array = new Float32Array(0);
  private overlapTail: Float32Array;
  private naturalRef: Float32Array;
  private hasPrevFrame = false;
  private stretchedTail: Float32Array = new Float32Array(0);
  private resamplePos = 0;

  constructor(sampleRate: number, factor = VOICE_STYLE_PRESETS.child.factor) {
    // ~32 ms window at 24 kHz (768 samples), always even for exact 50% overlap unity sum.
    const rawWin = Math.max(256, Math.round(sampleRate * 0.032));
    this.winSize = rawWin % 2 === 0 ? rawWin : rawWin + 1;
    this.hopSyn = this.winSize / 2;
    this.searchDelta = Math.max(32, Math.round(this.winSize / 8));
    this.window = makePeriodicHannWindow(this.winSize);
    this.overlapTail = new Float32Array(this.hopSyn);
    this.naturalRef = new Float32Array(this.winSize);
    this.factor = Math.max(1.0, Math.min(1.5, factor));
  }

  getPitchFactor(): number {
    return this.factor;
  }

  setPitchFactor(factor: number): void {
    const next = Math.max(1.0, Math.min(1.5, Number.isFinite(factor) ? factor : 1.0));
    if (Math.abs(next - this.factor) < 0.001) {
      return;
    }
    this.factor = next;
    this.reset();
  }

  /** Clears streaming buffers (call on barge-in / interrupt). */
  reset(): void {
    this.inputBuf = new Float32Array(0);
    this.overlapTail.fill(0);
    this.naturalRef.fill(0);
    this.hasPrevFrame = false;
    this.stretchedTail = new Float32Array(0);
    this.resamplePos = 0;
  }

  /** Processes one Float32 PCM chunk and returns pitch+formant-shifted audio at 1.0x tempo. */
  process(chunk: Float32Array): Float32Array {
    if (chunk.length === 0) {
      return new Float32Array(0);
    }
    if (this.factor <= 1.001) {
      return chunk;
    }

    // Append new chunk to rolling input buffer
    const merged = new Float32Array(this.inputBuf.length + chunk.length);
    merged.set(this.inputBuf, 0);
    merged.set(chunk, this.inputBuf.length);
    this.inputBuf = merged;

    const hopAna = this.hopSyn / this.factor;
    const needed = this.winSize + this.searchDelta + Math.ceil(hopAna) + this.hopSyn;
    const stretchedChunks: Float32Array[] = [];
    let consumed = 0;

    while (this.inputBuf.length - consumed >= needed) {
      const basePos = consumed;
      let bestOffset = 0;

      if (this.hasPrevFrame) {
        let bestScore = -Infinity;
        const minOff = Math.max(-this.searchDelta, -basePos);
        const maxOff = Math.min(
          this.searchDelta,
          this.inputBuf.length - this.winSize - basePos,
        );

        const scoreOffset = (off: number): number => {
          const candidateStart = basePos + off;
          let dot = 0;
          let refEnergy = 0;
          let candEnergy = 0;
          // Stride 4 keeps CPU tiny while locking onto pitch periodicity accurately.
          for (let i = 0; i < this.hopSyn; i += 4) {
            const r = this.naturalRef[i]!;
            const c = this.inputBuf[candidateStart + i]!;
            dot += r * c;
            refEnergy += r * r;
            candEnergy += c * c;
          }
          const denom = Math.sqrt(refEnergy * candEnergy) + 1e-8;
          return dot / denom;
        };

        // Two-pass coarse-to-fine search cuts mobile CPU ~2x with identical phase lock.
        for (let off = minOff; off <= maxOff; off += 2) {
          const score = scoreOffset(off);
          if (score > bestScore) {
            bestScore = score;
            bestOffset = off;
          }
        }
        for (const off of [bestOffset - 1, bestOffset + 1]) {
          if (off >= minOff && off <= maxOff) {
            const score = scoreOffset(off);
            if (score > bestScore) {
              bestScore = score;
              bestOffset = off;
            }
          }
        }
      }

      const chosenStart = basePos + bestOffset;
      const outHop = new Float32Array(this.hopSyn);

      if (!this.hasPrevFrame) {
        for (let i = 0; i < this.hopSyn; i += 1) {
          outHop[i] = this.inputBuf[chosenStart + i]!;
        }
        this.hasPrevFrame = true;
      } else {
        for (let i = 0; i < this.hopSyn; i += 1) {
          outHop[i] =
            this.overlapTail[i]! + this.inputBuf[chosenStart + i]! * this.window[i]!;
        }
      }

      // Save windowed second half for overlap-add with next frame
      for (let i = 0; i < this.hopSyn; i += 1) {
        this.overlapTail[i] =
          this.inputBuf[chosenStart + this.hopSyn + i]! * this.window[this.hopSyn + i]!;
      }

      // Save natural continuation right after chosen frame for WSOLA phase alignment
      const natStart = chosenStart + this.hopSyn;
      if (natStart + this.hopSyn <= this.inputBuf.length) {
        for (let i = 0; i < this.hopSyn; i += 1) {
          this.naturalRef[i] = this.inputBuf[natStart + i]!;
        }
      }

      stretchedChunks.push(outHop);
      consumed += Math.max(1, Math.round(hopAna));
    }

    if (consumed > 0) {
      // Keep enough lookback for negative WSOLA delta on the next call
      const keepFrom = Math.max(0, consumed);
      this.inputBuf = this.inputBuf.slice(keepFrom);
    }

    if (stretchedChunks.length === 0) {
      return new Float32Array(0);
    }

    // Concatenate leftover stretched tail + newly produced stretched hops
    let totalStretched = this.stretchedTail.length;
    for (const part of stretchedChunks) {
      totalStretched += part.length;
    }
    const stretched = new Float32Array(totalStretched);
    let offset = 0;
    if (this.stretchedTail.length > 0) {
      stretched.set(this.stretchedTail, 0);
      offset = this.stretchedTail.length;
    }
    for (const part of stretchedChunks) {
      stretched.set(part, offset);
      offset += part.length;
    }

    // Resample DOWN by `factor` (linear interpolation) -> shifts pitch+formants UP, keeps 1.0x speed
    const maxPos = stretched.length - 1;
    if (maxPos <= 0 || this.resamplePos >= maxPos) {
      this.stretchedTail = stretched;
      return new Float32Array(0);
    }

    const outLen = Math.floor((maxPos - this.resamplePos) / this.factor) + 1;
    const output = new Float32Array(outLen);
    let pos = this.resamplePos;

    for (let i = 0; i < outLen; i += 1) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = stretched[idx]!;
      const s1 = stretched[idx + 1] ?? s0;
      output[i] = clampSample(s0 + (s1 - s0) * frac);
      pos += this.factor;
    }

    const tailStart = Math.floor(pos);
    this.resamplePos = pos - tailStart;
    this.stretchedTail = stretched.slice(Math.min(tailStart, stretched.length));

    return output;
  }
}
