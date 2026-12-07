import type { SessionStatus } from '../../domain/sessionStatus.ts';

export type Rgb = readonly [number, number, number];

export interface ScenePalette {
  readonly core: Rgb;
  readonly accent: Rgb;
  readonly glow: Rgb;
}

/** Visual identity per state (design, not configuration). */
export const STATE_PALETTES: Readonly<Record<SessionStatus | 'muted', ScenePalette>> = {
  idle: { core: [129, 140, 248], accent: [99, 102, 241], glow: [165, 180, 252] },
  connecting: { core: [56, 189, 248], accent: [129, 140, 248], glow: [186, 230, 253] },
  listening: { core: [34, 211, 238], accent: [45, 212, 191], glow: [165, 243, 252] },
  speaking: { core: [217, 70, 239], accent: [168, 85, 247], glow: [245, 208, 254] },
  error: { core: [244, 63, 94], accent: [249, 115, 22], glow: [254, 205, 211] },
  muted: { core: [100, 116, 139], accent: [71, 85, 105], glow: [148, 163, 184] },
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
