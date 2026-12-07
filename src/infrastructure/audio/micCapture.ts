import type { AudioInput } from '../../application/ports.ts';
import {
  computeRmsLevel,
  downsampleFloat32,
  float32ToInt16Pcm,
  int16ToBase64,
} from '../../domain/pcm.ts';

/** Path and processor name of the AudioWorklet in /public (code contract, not config). */
const WORKLET_URL = '/pcm-capture-worklet.js';
const WORKLET_PROCESSOR = 'pcm-capture-processor';

export interface MicCaptureOptions {
  readonly sampleRate: number;
  readonly onAudioChunk: (base64Pcm: string, rmsLevel: number) => void;
  readonly onError?: (error: Error) => void;
}

/**
 * Captures microphone audio via AudioWorklet, downsamples to the configured rate (mono),
 * encodes as 16-bit little-endian PCM base64, and reports live RMS levels.
 */
export class MicCapture implements AudioInput {
  private readonly onAudioChunk: (base64Pcm: string, rmsLevel: number) => void;
  private readonly onError?: (error: Error) => void;
  private readonly sampleRate: number;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;
  private muted = false;
  private currentLevel = 0;

  constructor(options: MicCaptureOptions) {
    this.onAudioChunk = options.onAudioChunk;
    this.onError = options.onError;
    this.sampleRate = options.sampleRate;
  }

  /**
   * Requests microphone access and begins streaming PCM chunks.
   */
  async start(): Promise<void> {
    if (this.audioContext) {
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.mediaStream = stream;

      const context = new AudioContext({ sampleRate: this.sampleRate });
      this.audioContext = context;

      if (context.state === 'suspended') {
        await context.resume();
      }

      await context.audioWorklet.addModule(WORKLET_URL);

      const source = context.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(context, WORKLET_PROCESSOR);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;

      worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (this.muted) {
          this.currentLevel = 0;
          return;
        }

        const rawSamples = event.data;
        if (!(rawSamples instanceof Float32Array) || rawSamples.length === 0) {
          return;
        }

        const samples =
          context.sampleRate === this.sampleRate
            ? rawSamples
            : downsampleFloat32(rawSamples, context.sampleRate, this.sampleRate);

        if (samples.length === 0) {
          return;
        }

        const rms = computeRmsLevel(samples);
        this.currentLevel = rms;
        const pcm16 = float32ToInt16Pcm(samples);
        const base64 = int16ToBase64(pcm16);
        this.onAudioChunk(base64, rms);
      };

      source.connect(worklet);
      worklet.connect(silentGain);
      silentGain.connect(context.destination);

      this.sourceNode = source;
      this.workletNode = worklet;
      this.silentGainNode = silentGain;
    } catch (error) {
      await this.stop();
      const normalized =
        error instanceof Error ? error : new Error('Failed to start microphone capture.');
      this.onError?.(normalized);
      throw normalized;
    }
  }

  /**
   * Mutes or unmutes outgoing microphone audio chunks.
   */
  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.currentLevel = 0;
    }
  }

  /**
   * Returns the latest microphone RMS level in `[0, 1]`.
   */
  getInputLevel(): number {
    return this.muted ? 0 : this.currentLevel;
  }

  /**
   * Tears down the audio graph and releases microphone hardware tracks.
   */
  async stop(): Promise<void> {
    this.currentLevel = 0;

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }

    if (this.silentGainNode) {
      this.silentGainNode.disconnect();
      this.silentGainNode = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.audioContext) {
      const ctx = this.audioContext;
      this.audioContext = null;
      if (ctx.state !== 'closed') {
        await ctx.close();
      }
    }
  }
}
