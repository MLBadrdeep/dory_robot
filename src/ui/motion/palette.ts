import type { SessionStatus } from '../../domain/sessionStatus.ts';

export type Rgb = readonly [number, number, number];

export interface ScenePalette {
  readonly core: Rgb;
  readonly accent: Rgb;
  readonly glow: Rgb;
}

/** Cheerful, bright storybook palettes per session state. */
export const STATE_PALETTES: Readonly<Record<SessionStatus | 'muted', ScenePalette>> = {
  idle: { core: [29, 161, 242], accent: [46, 196, 182], glow: [125, 211, 252] },
  connecting: { core: [255, 183, 3], accent: [29, 161, 242], glow: [254, 240, 138] },
  listening: { core: [46, 196, 182], accent: [16, 185, 129], glow: [153, 246, 228] },
  speaking: { core: [255, 107, 107], accent: [255, 159, 67], glow: [255, 204, 188] },
  error: { core: [239, 68, 68], accent: [249, 115, 22], glow: [254, 202, 202] },
  muted: { core: [148, 163, 184], accent: [100, 116, 139], glow: [203, 213, 225] },
};

export function paletteFor(status: SessionStatus, muted: boolean): ScenePalette {
  return muted && (status === 'listening' || status === 'speaking')
    ? STATE_PALETTES.muted
    : STATE_PALETTES[status];
}

/** Moves `from` toward `to` by `t` (0..1). Returns a new tuple. */
export function lerpRgb(from: Rgb, to: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [
    from[0] + (to[0] - from[0]) * k,
    from[1] + (to[1] - from[1]) * k,
    from[2] + (to[2] - from[2]) * k,
  ];
}

export function lerpPalette(from: ScenePalette, to: ScenePalette, t: number): ScenePalette {
  return {
    core: lerpRgb(from.core, to.core, t),
    accent: lerpRgb(from.accent, to.accent, t),
    glow: lerpRgb(from.glow, to.glow, t),
  };
}

export function rgba(c: Rgb, alpha: number): string {
  return `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`;
}
