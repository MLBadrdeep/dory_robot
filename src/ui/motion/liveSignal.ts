/**
 * Pure per-frame smoothing of the live session into one "signal" every layer reads.
 * Fast-attack / slow-release level, gliding energy and palette, a pulse clock,
 * a waveform history and clocks for entrance + state-change animations.
 */
import type { SessionStatus } from '../../domain/sessionStatus.ts';
import { lerpPalette, paletteFor, type ScenePalette } from './palette.ts';

export const HISTORY_LENGTH = 160;

/** Base "aliveness" per state before audio is added. */
export const BASE_ENERGY: Readonly<Record<SessionStatus, number>> = {
  idle: 0.16,
  connecting: 0.38,
  listening: 0.26,
  speaking: 0.32,
  error: 0.1,
};

export interface LiveSignal {
  readonly frame: number;
  /** Frames since the experience mounted (never loops: drives entrances). */
  readonly clock: number;
  readonly status: SessionStatus;
  /** `clock` value when `status` last changed (drives the state ripple). */
  readonly statusChangedAt: number;
  /** `clock` value when the current live session started, or null. */
  readonly sessionStartedAt: number | null;
  readonly level: number;
  readonly energy: number;
  readonly pulseClock: number;
  readonly palette: ScenePalette;
  readonly history: readonly number[];
}

export interface LiveInput {
  readonly frame: number;
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly rawLevel: number;
}

export function initialSignal(status: SessionStatus = 'idle'): LiveSignal {
  return {
    frame: -1,
    clock: 0,
    status,
    statusChangedAt: 0,
    sessionStartedAt: null,
    level: 0,
    energy: BASE_ENERGY[status],
    pulseClock: 0,
    palette: paletteFor(status, false),
    history: Array.from({ length: HISTORY_LENGTH }, () => 0),
  };
}

const isLive = (s: SessionStatus) => s === 'listening' || s === 'speaking';

/** Advances the signal by one frame. Pure: returns a new object, never mutates `prev`. */
export function stepLiveSignal(prev: LiveSignal, input: LiveInput): LiveSignal {
  const clock = prev.clock + 1;
  const live = isLive(input.status) && !input.muted;
  const raw = live ? Math.max(0, Math.min(1, input.rawLevel)) : 0;
  const level = prev.level + (raw - prev.level) * (raw > prev.level ? 0.38 : 0.07);
  const targetEnergy = (input.muted ? 0.08 : BASE_ENERGY[input.status]) + level * 0.85;
  const energy = prev.energy + (targetEnergy - prev.energy) * 0.08;
  const changed = input.status !== prev.status;

  let sessionStartedAt = prev.sessionStartedAt;
  if (isLive(input.status) && sessionStartedAt === null) {
    sessionStartedAt = clock;
  } else if (!isLive(input.status) && input.status !== 'connecting') {
    sessionStartedAt = null;
  }

  return {
    frame: input.frame,
    clock,
    status: input.status,
    statusChangedAt: changed ? clock : prev.statusChangedAt,
    sessionStartedAt,
    level,
    energy,
    pulseClock: prev.pulseClock + 0.004 + energy * 0.02,
    palette: lerpPalette(prev.palette, paletteFor(input.status, input.muted), 0.06),
    history: [...prev.history.slice(1), level],
  };
}
