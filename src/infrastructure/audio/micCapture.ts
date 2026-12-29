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
/** ~64 ms chunks at 16 kHz regardless of hardware sample rate (16 / 44.1 / 48 kHz). */
const TARGET_FRAME_SAMPLES = 1024;

export interface MicCaptureOptions {
  readonly sampleRate: number;
  readonly onAudioChunk: (base64Pcm: string, rmsLevel: number, samples: Float32Array) => void;
  readonly onError?: (error: Error) => void;
}

type AudioContextCtor = typeof AudioContext;

function createMobileSafeAudioContext(desiredSampleRate: number): AudioContext {
  const Ctor: AudioContextCtor | undefined =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  if (!Ctor) {
    throw new Error('AudioContext is not supported in this browser.');
  }
  try {
    return new Ctor({ sampleRate: desiredSampleRate });
  } catch {
    // Older iOS Safari / Android WebViews may reject explicit non-hardware sample rates.
    return new Ctor();
  }
}

/**
 * Captures microphone audio via AudioWorklet (with ScriptProcessor fallback for older
 * mobile browsers), downsamples to the configured rate (mono), encodes as 16-bit PCM base64,
 * and emits raw Float32 samples for on-device speaker verification.
 */
export class MicCapture implements AudioInput {
  private readonly onAudioChunk: (base64Pcm: string, rmsLevel: number, samples: Float32Array) => void;
  private readonly onError?: (error: Error) => void;
  private readonly sampleRate: number;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptNode: ScriptProcessorNode | null = null;
  private silentGainNode: GainNode | null = null;
  private muted = false;
  private currentLevel = 0;
  private pendingSamples: Float32Array = new Float32Array(0);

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
          // Keep AGC off so inverse-square distance loudness cues remain intact for closest-speaker focus.
          autoGainControl: false,
        },
      });
      this.mediaStream = stream;

      const context = createMobileSafeAudioContext(this.sampleRate);
      this.audioContext = context;

      if (context.state === 'suspended') {
        await context.resume();
      }

      const source = context.createMediaStreamSource(stream);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;

      const handleRawSamples = (rawSamples: Float32Array) => {
        if (this.muted) {
          this.currentLevel = 0;
          return;
        }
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

        const merged =
          this.pendingSamples.length === 0
            ? samples
            : (() => {
                const combined = new Float32Array(this.pendingSamples.length + samples.length);
                combined.set(this.pendingSamples, 0);
                combined.set(samples, this.pendingSamples.length);
                return combined;
              })();

        let offset = 0;
        while (merged.length - offset >= TARGET_FRAME_SAMPLES) {
          const frame = merged.slice(offset, offset + TARGET_FRAME_SAMPLES);
          offset += TARGET_FRAME_SAMPLES;
          const rms = computeRmsLevel(frame);
          this.currentLevel = rms;
          const pcm16 = float32ToInt16Pcm(frame);
          const base64 = int16ToBase64(pcm16);
          this.onAudioChunk(base64, rms, frame);
        }

        this.pendingSamples =
          offset < merged.length ? merged.slice(offset) : new Float32Array(0);
      };

      let attachedWorklet = false;
      if (context.audioWorklet) {
        try {
          await context.audioWorklet.addModule(WORKLET_URL);
          const worklet = new AudioWorkletNode(context, WORKLET_PROCESSOR);
          worklet.port.onmessage = (event: MessageEvent<Float32Array>) => handleRawSamples(event.data);
          source.connect(worklet);
          worklet.connect(silentGain);
          this.workletNode = worklet;
          attachedWorklet = true;
        } catch {
          attachedWorklet = false;
        }
      }

      if (!attachedWorklet) {
        // Fallback for mobile WebViews or older iOS Safari without AudioWorklet.
        const processor = context.createScriptProcessor(1024, 1, 1);
        processor.onaudioprocess = (event: AudioProcessingEvent) => {
          const input = event.inputBuffer.getChannelData(0);
          handleRawSamples(new Float32Array(input));
        };
        source.connect(processor);
        processor.connect(silentGain);
        this.scriptNode = processor;
      }

      silentGain.connect(context.destination);

      this.sourceNode = source;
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
      this.pendingSamples = new Float32Array(0);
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
    this.pendingSamples = new Float32Array(0);

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      this.workletNode.disconnect();
      this.workletNode = null;
    }

    if (this.scriptNode) {
      this.scriptNode.onaudioprocess = null;
      this.scriptNode.disconnect();
      this.scriptNode = null;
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
