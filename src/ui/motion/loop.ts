/** Shared timing for the experience composition (30 FPS halves main-thread SVG CPU load). */
export const FPS = 30;
/** 10 s loop. Every ambient motion completes whole cycles per loop → seamless. */
export const LOOP = 300;
export const TAU = Math.PI * 2;

/** sin wave completing `cycles` full turns per loop. */
export const loopWave = (frame: number, cycles: number, offset = 0): number =>
  Math.sin((frame / LOOP) * cycles * TAU + offset);

/** 0..1 sawtooth completing `cycles` per loop. */
export const loopSaw = (frame: number, cycles: number, offset = 0): number => {
  const v = (frame / LOOP) * cycles + offset;
  return v - Math.floor(v);
};

export const fract = (v: number): number => v - Math.floor(v);

export const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
