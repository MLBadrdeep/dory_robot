/**
 * Background layer: dark neural tissue. Three depth planes of neuron cells
 * (glowing soma + swaying dendrites) wired by curved axons carrying light pulses.
 * Far plane is faint and slow, near plane is large, translucent and drifts the
 * most (parallax). The whole tissue tints toward the state palette.
 */
import { useMemo } from 'react';
import { random } from 'remotion';
import { axonControl, generateField, quadPoint, type Cell, type Depth } from '../neuralField.ts';
import { lerpRgb, rgba, type Rgb } from '../palette.ts';
import type { LiveSignal } from '../liveSignal.ts';
import { fract, loopSaw, loopWave, TAU } from '../loop.ts';

interface Props {
  readonly frame: number;
  readonly width: number;
  readonly height: number;
  readonly signal: LiveSignal;
}

const TISSUE: Rgb = [72, 92, 210];
/** Depth is faked with opacity + parallax drift (no per-frame blur filters: too costly full-screen). */
const DEPTH_STYLE: Readonly<Record<Depth, { opacity: number; drift: number }>> = {
  0: { opacity: 0.32, drift: 6 },
  1: { opacity: 0.7, drift: 12 },
  2: { opacity: 0.42, drift: 22 },
};
const DUST = 80;

/** Local-space dendrite paths for one cell (built once per viewport size). */
function dendritePaths(cell: Cell, r: number): string[] {
  return cell.dendrites.flatMap((d) => {
    const dir = { x: Math.cos(d.angle), y: Math.sin(d.angle) };
    const perp = { x: -dir.y, y: dir.x };
    const start = { x: dir.x * r, y: dir.y * r };
    const end = { x: dir.x * r * d.length, y: dir.y * r * d.length };
    const ctrl = {
      x: (start.x + end.x) / 2 + perp.x * d.bend * r * 1.6,
      y: (start.y + end.y) / 2 + perp.y * d.bend * r * 1.6,
    };
    const main = `M${start.x.toFixed(1)},${start.y.toFixed(1)} Q${ctrl.x.toFixed(1)},${ctrl.y.toFixed(1)} ${end.x.toFixed(1)},${end.y.toFixed(1)}`;
    if (!d.fork) {
      return [main];
    }
    const mid = quadPoint(start, ctrl, end, 0.6);
    const fa = d.angle + 0.55 * Math.sign(d.bend || 1);
    const fEnd = { x: mid.x + Math.cos(fa) * r * d.length * 0.4, y: mid.y + Math.sin(fa) * r * d.length * 0.4 };
    return [main, `M${mid.x.toFixed(1)},${mid.y.toFixed(1)} L${fEnd.x.toFixed(1)},${fEnd.y.toFixed(1)}`];
  });
}

export function NeuralTissue({ frame, width, height, signal }: Props) {
  const unit = height / 1080;
  const field = useMemo(() => generateField(random), []);
  const geometry = useMemo(
    () =>
      field.cells.map((c) => ({
        cell: c,
        r: c.radius * unit,
        paths: dendritePaths(c, c.radius * unit),
      })),
    [field, unit],
  );
  const byId = useMemo(() => new Map(field.cells.map((c) => [c.id, c] as const)), [field]);
  const dust = useMemo(
    () =>
      Array.from({ length: DUST }, (_, i) => ({
        x: random(`dust-x-${i}`),
        y: random(`dust-y-${i}`),
        cycles: 1 + Math.floor(random(`dust-s-${i}`) * 2),
        size: 0.6 + random(`dust-r-${i}`) * 1.6,
        phase: random(`dust-p-${i}`),
      })),
    [],
  );

  const { energy, level, palette } = signal;
  const tint = lerpRgb(TISSUE, palette.accent, 0.45);
  const glow = lerpRgb([165, 180, 252], palette.glow, 0.6);
  const pulseShare = 0.3 + energy * 0.7;

  const drift = (depth: Depth) => {
    const a = DEPTH_STYLE[depth].drift * unit;
    return { x: loopWave(frame, 1, depth * 1.7) * a, y: loopWave(frame, 1, depth * 2.9 + 1) * a * 0.6 };
  };
  const pos = (c: Cell) => ({ x: c.x * width, y: c.y * height });

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <radialGradient id="tissue-bg" cx="50%" cy="48%" r="75%">
          <stop offset="0%" stopColor={rgba(lerpRgb([16, 20, 52], tint, 0.12), 1)} />
          <stop offset="55%" stopColor="#060818" />
          <stop offset="100%" stopColor="#020309" />
        </radialGradient>
        <radialGradient id="soma" cx="45%" cy="40%" r="60%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
          <stop offset="35%" stopColor={rgba(glow, 0.85)} />
          <stop offset="100%" stopColor={rgba(tint, 0)} />
        </radialGradient>
        <radialGradient id="tissue-halo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={rgba(glow, 0.55)} />
          <stop offset="100%" stopColor={rgba(glow, 0)} />
        </radialGradient>
      </defs>

      <rect width={width} height={height} fill="url(#tissue-bg)" />

      {([0, 1, 2] as const).map((depth) => {
        const style = DEPTH_STYLE[depth];
        const d = drift(depth);
        const cells = geometry.filter((g) => g.cell.depth === depth);
        const axons = field.axons.filter((a) => byId.get(a.from)!.depth === depth);
        return (
          <g key={depth} opacity={style.opacity * (0.75 + energy * 0.35)}
            transform={`translate(${d.x.toFixed(2)} ${d.y.toFixed(2)})`}>
            {/* Axons */}
            {axons.map((ax, i) => {
              const a = pos(byId.get(ax.from)!);
              const b = pos(byId.get(ax.to)!);
              const c = axonControl(a, b, ax.curve);
              return (
                <path key={`ax${i}`} d={`M${a.x},${a.y} Q${c.x},${c.y} ${b.x},${b.y}`} fill="none"
                  stroke={rgba(tint, 0.22 + energy * 0.25)} strokeWidth={(0.8 + depth * 0.5) * unit} />
              );
            })}
            {/* Axon pulses */}
            <g>
              {axons.map((ax, i) => {
                if (ax.phase > pulseShare) {
                  return null;
                }
                const a = pos(byId.get(ax.from)!);
                const b = pos(byId.get(ax.to)!);
                const c = axonControl(a, b, ax.curve);
                const p = fract(signal.pulseClock * 0.6 + ax.phase);
                const pt = quadPoint(a, c, b, i % 2 === 0 ? p : 1 - p);
                const r = (1.6 + depth + level * 2) * unit;
                const alpha = Math.sin(p * Math.PI) * (0.6 + energy * 0.4);
                return (
                  <g key={`pl${i}`} opacity={alpha}>
                    <circle cx={pt.x} cy={pt.y} r={r * 4} fill="url(#tissue-halo)" />
                    <circle cx={pt.x} cy={pt.y} r={r} fill={rgba(glow, 1)} />
                  </g>
                );
              })}
            </g>
            {/* Cells */}
            {cells.map(({ cell, r, paths }) => {
              const p = pos(cell);
              const sway = loopWave(frame, 2, cell.phase * TAU) * 4;
              const fire = loopWave(frame, 3, cell.phase * TAU) * 0.5 + 0.5;
              return (
                <g key={cell.id} transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${sway.toFixed(2)})`}>
                  {paths.map((d, k) => (
                    <path key={k} d={d} fill="none" stroke={rgba(tint, 0.35 + fire * 0.25)}
                      strokeWidth={Math.max(0.6, r * 0.16)} strokeLinecap="round" />
                  ))}
                  <circle r={r * (2.2 + fire * 0.8 + level)} fill={rgba(glow, 0.06 + fire * 0.08)} />
                  <circle r={r} fill="url(#soma)" />
                  <circle r={r * 1.25} fill="none" stroke={rgba(glow, 0.25 + fire * 0.3)} strokeWidth={0.8 * unit} />
                </g>
              );
            })}
          </g>
        );
      })}

      {/* Floating neurotransmitter dust (wraps seamlessly every loop) */}
      <g>
        {dust.map((p, i) => {
          const y = fract(p.y - loopSaw(frame, p.cycles)) * height;
          const x = p.x * width + loopWave(frame, 2, p.phase * TAU) * 10 * unit;
          return <circle key={i} cx={x} cy={y} r={p.size * unit} fill={rgba(glow, 0.15 + p.phase * 0.35)} />;
        })}
      </g>

      {/* Vignette */}
      <rect width={width} height={height} fill="url(#tissue-vignette)" />
      <defs>
        <radialGradient id="tissue-vignette" cx="50%" cy="50%" r="72%">
          <stop offset="60%" stopColor="rgba(0,0,0,0)" />
          <stop offset="100%" stopColor="rgba(0,0,0,0.65)" />
        </radialGradient>
      </defs>
    </svg>
  );
}
