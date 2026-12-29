import type { AudioOutput } from '../../application/ports.ts';
import { base64ToInt16, computeRmsLevel, int16PcmToFloat32 } from '../../domain/pcm.ts';
import { StreamingChildVoiceShifter, VOICE_STYLE_PRESETS } from '../../domain/voicePitch.ts';

export interface PcmAudioPlayerOptions {
  readonly sampleRate: number;
  readonly pitchFactor?: number;
  readonly onPlaybackStateChange?: (playing: boolean) => void;
}

/**
 * Gapless 16-bit PCM audio player with real-time WSOLA child-voice pitch/formant shifting
 * and bright kid-timbre EQ, routed through an AnalyserNode so Dory reacts to her spoken audio.
 */
type AudioContextCtor = typeof AudioContext;

function createPlaybackAudioContext(desiredSampleRate: number): AudioContext {
  const Ctor: AudioContextCtor | undefined =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('AudioContext is not supported in this browser.');
  }
  try {
    return new Ctor({ sampleRate: desiredSampleRate });
  } catch {
    return new Ctor();
  }
}

export class PcmAudioPlayer implements AudioOutput {
  private readonly audioContext: AudioContext;
  private readonly highpassFilter: BiquadFilterNode;
  private readonly presenceFilter: BiquadFilterNode;
  private readonly analyser: AnalyserNode;
  private readonly timeDomainBuffer: Float32Array<ArrayBuffer>;
  private readonly activeSources = new Set<AudioBufferSourceNode>();
  private readonly shifter: StreamingChildVoiceShifter;
  private readonly onPlaybackStateChange?: (playing: boolean) => void;
  private readonly sampleRate: number;
  private nextStartTime = 0;
  private closed = false;

  constructor(options: PcmAudioPlayerOptions) {
    const pitchFactor = options.pitchFactor ?? VOICE_STYLE_PRESETS.child.factor;
    this.onPlaybackStateChange = options.onPlaybackStateChange;
    this.sampleRate = options.sampleRate;
    this.shifter = new StreamingChildVoiceShifter(this.sampleRate, pitchFactor);
    this.audioContext = createPlaybackAudioContext(this.sampleRate);

    this.highpassFilter = this.audioContext.createBiquadFilter();
    this.highpassFilter.type = 'highpass';
    this.highpassFilter.Q.value = 0.7;

    this.presenceFilter = this.audioContext.createBiquadFilter();
    this.presenceFilter.type = 'peaking';
    this.presenceFilter.frequency.value = 3200;
    this.presenceFilter.Q.value = 1.0;

    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 1024;
    this.analyser.smoothingTimeConstant = 0.65;

    this.highpassFilter.connect(this.presenceFilter);
    this.presenceFilter.connect(this.analyser);
    this.analyser.connect(this.audioContext.destination);

    this.applyEqForFactor(pitchFactor);
    this.timeDomainBuffer = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
  }

  private applyEqForFactor(factor: number): void {
    const active = factor > 1.001;
    this.highpassFilter.frequency.value = active ? 155 : 20;
    this.presenceFilter.gain.value = active ? 2.5 : 0;
  }

  /** Updates the child-voice pitch/formant factor live mid-call. */
  setPitchFactor(factor: number): void {
    if (this.closed) {
      return;
    }
    this.shifter.setPitchFactor(factor);
    this.applyEqForFactor(factor);
  }

  /**
   * Resumes the underlying AudioContext (call synchronously inside a user gesture).
   */
  async resume(): Promise<void> {
    if (!this.closed && this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
  }

  /**
   * Decodes a base64 little-endian Int16 PCM chunk and schedules gapless playback.
   */
  enqueueBase64Pcm(base64: string): void {
    if (this.closed || !base64) {
      return;
    }

    const pcm16 = base64ToInt16(base64);
    if (pcm16.length === 0) {
      return;
    }

    const rawFloat32 = int16PcmToFloat32(pcm16);
    const shifted = this.shifter.process(rawFloat32);
    if (shifted.length === 0) {
      return;
    }

    const audioBuffer = this.audioContext.createBuffer(1, shifted.length, this.sampleRate);
    audioBuffer.copyToChannel(new Float32Array(shifted), 0);

    const source = this.audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.highpassFilter);

    const now = this.audioContext.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + audioBuffer.duration;

    const wasPlaying = this.activeSources.size > 0;
    this.activeSources.add(source);
    if (!wasPlaying) {
      this.onPlaybackStateChange?.(true);
    }

    source.onended = () => {
      this.activeSources.delete(source);
      source.disconnect();
      if (this.activeSources.size === 0) {
        this.nextStartTime = 0;
        this.onPlaybackStateChange?.(false);
      }
    };

    source.start(startAt);
  }

  /**
   * Immediately halts queued and active playback (for user barge-in / interruption).
   */
  interrupt(): void {
    const hadActive = this.activeSources.size > 0;
    for (const source of this.activeSources) {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore if source already finished
      }
      source.disconnect();
    }
    this.activeSources.clear();
    this.shifter.reset();
    this.nextStartTime = 0;

    if (hadActive) {
      this.onPlaybackStateChange?.(false);
    }
  }

  /**
   * Returns true while any scheduled audio chunk is actively playing.
   */
  isPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  /**
   * Computes current output RMS level in `[0, 1]` from the AnalyserNode.
   */
  getOutputLevel(): number {
    if (this.closed || this.activeSources.size === 0) {
      return 0;
    }
    this.analyser.getFloatTimeDomainData(this.timeDomainBuffer);
    return computeRmsLevel(this.timeDomainBuffer);
  }

  /**
   * Stops playback and closes the AudioContext.
   */
  async close(): Promise<void> {
    if (this.closed) {
      return;
    }
    this.closed = true;
    this.interrupt();
    this.highpassFilter.disconnect();
    this.presenceFilter.disconnect();
    this.analyser.disconnect();
    if (this.audioContext.state !== 'closed') {
      await this.audioContext.close();
    }
  }
}
