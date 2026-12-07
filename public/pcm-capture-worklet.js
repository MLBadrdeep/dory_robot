/**
 * AudioWorklet processor that buffers mono mic input into ~2048-sample frames
 * and posts Float32Array copies to the main thread for 16 kHz PCM conversion.
 */
class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.bufferSize = 2048;
    this.buffer = new Float32Array(this.bufferSize);
    this.offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    const channel = input?.[0];
    if (!channel || channel.length === 0) {
      return true;
    }

    let readIndex = 0;
    while (readIndex < channel.length) {
      const remaining = this.bufferSize - this.offset;
      const toCopy = Math.min(remaining, channel.length - readIndex);
      this.buffer.set(channel.subarray(readIndex, readIndex + toCopy), this.offset);
      this.offset += toCopy;
      readIndex += toCopy;

      if (this.offset >= this.bufferSize) {
        const chunk = this.buffer.slice(0);
        this.port.postMessage(chunk, [chunk.buffer]);
        this.offset = 0;
      }
    }

    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
