/**
 * Centre layer: the glass neuro-brain (moved from the old standalone scene).
 *
 * Sub-layers (back → front): bloom + counter-rotating rings, 120-bar voice ring,
 * frosted halo with travelling specular, glass hemispheres with flowing gyri,
 * synapses with pulses (inward while listening, outward while speaking),
 * twinkling neurons, and the corpus core with squash & stretch on loud audio.
 * Enters with a heavy spring scale so it "lands" after the tissue fades in.
 */
import { useMemo } from 'react';
import { random, spring } from 'remotion';
import type { SessionStatus } from '../../../domain/sessionStatus.ts';
import type { LiveSignal } from '../liveSignal.ts';
import { FPS, fract, LOOP, loopWave, TAU } from '../loop.ts';
import {
  generateNeurons,
  gyriPaths,
  hemispherePath,
  wireSynapses,
  type Ellipse,
  type Neuron,
} from '../neuralGraph.ts';
import { rgba } from '../palette.ts';

interface Props {
  readonly frame: number;
  readonly size: number;
  readonly signal: LiveSignal;
  readonly status: SessionStatus;
}

const C = 500;
const LEFT: Ellipse = { cx: C - 112, cy: C + 6, rx: 168, ry: 238 };
const RIGHT: Ellipse = { cx: C + 112, cy: C + 6, rx: 168, ry: 238 };
const CORE = { x: C, y: C + 6 };
const BARS = 120;

export function BrainCore({ frame, size, signal, status }: Props) {
  const graph = useMemo(() => {
    const neurons: Neuron[] = [
      ...generateNeurons(34, LEFT, 'left', random),
      ...generateNeurons(34, RIGHT, 'right', random, 34),
    ];
    return {
      neurons,
      byId: new Map(neurons.map((n) => [n.id, n] as const)),
      synapses: wireSynapses(neurons, CORE, 3, 6, random),
      leftPath: hemispherePath(LEFT, 'left'),
      rightPath: hemispherePath(RIGHT, 'right'),
      leftGyri: gyriPaths(LEFT, 9, 'left', random),
      rightGyri: gyriPaths(RIGHT, 9, 'right', random),
      barShape: Array.from({ length: BARS }, (_, i) => 0.45 + random(`bar-${i}`) * 0.55),
    };
  }, []);

  const { level, energy, palette } = signal;
  const breath = loopWave(frame, 4) * 0.5 + 0.5;
  const outward = status === 'speaking';
  const pulseShare = 0.2 + energy * 0.8;
  const coreR = 24 + level * 26 + breath * 3;
  const coreStretch = 1 + level * 0.12;

  // Heavy spring: large object, lands with weight after a short delay.
  const enter = spring({ frame: signal.clock - 12, fps: FPS, config: { damping: 30, stiffness: 80, mass: 3 } });

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: size,
        height: size,
        transform: `translate(-50%, -50%) scale(${0.82 + enter * 0.18})`,
        opacity: enter,
      }}
    >
      <svg viewBox="0 0 1000 1000" width="100%" height="100%">
        <defs>
          <radialGradient id="b-bloom" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={rgba(palette.core, 0.34 + energy * 0.3)} />
            <stop offset="55%" stopColor={rgba(palette.accent, 0.08 + energy * 0.08)} />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <linearGradient id="b-lobe" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={rgba(palette.glow, 0.16)} />
            <stop offset="60%" stopColor={rgba(palette.accent, 0.07)} />
            <stop offset="100%" stopColor={rgba(palette.core, 0.12)} />
          </linearGradient>
          <radialGradient id="b-core" cx="40%" cy="38%" r="65%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.95)" />
            <stop offset="35%" stopColor={rgba(palette.glow, 0.9)} />
            <stop offset="100%" stopColor={rgba(palette.core, 0.15)} />
          </radialGradient>
          <radialGradient id="b-halo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={rgba(palette.glow, 0.6)} />
            <stop offset="100%" stopColor={rgba(palette.glow, 0)} />
          </radialGradient>
          <radialGradient id="b-coreHalo" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={rgba(palette.core, 0.55 + level * 0.35)} />
            <stop offset="100%" stopColor={rgba(palette.core, 0)} />
          </radialGradient>
          <clipPath id="b-clipLeft">
            <path d={graph.leftPath} />
          </clipPath>
          <clipPath id="b-clipRight">
            <path d={graph.rightPath} />
          </clipPath>
        </defs>

        {/* 1. Atmosphere */}
        <circle cx={C} cy={C} r={470 + breath * 12 + level * 20} fill="url(#b-bloom)" />
        <g transform={`rotate(${(frame / LOOP) * 360} ${C} ${C})`}>
          <circle cx={C} cy={C} r={448} fill="none" stroke={rgba(palette.glow, 0.16)}
            strokeWidth={1.2} strokeDasharray="2 14" />
        </g>
        <g transform={`rotate(${-(frame / LOOP) * 720} ${C} ${C})`}>
          <circle cx={C} cy={C} r={470} fill="none" stroke={rgba(palette.accent, 0.22)}
            strokeWidth={1} strokeDasharray="60 22 6 22" />
        </g>

        {/* Connecting: scanning sweep arc */}
        {status === 'connecting' ? (
          <g transform={`rotate(${(frame / LOOP) * 360 * 5} ${C} ${C})`}>
            <path d={`M ${C} ${C - 410} A 410 410 0 0 1 ${C + 410 * Math.sin(1.1)} ${C - 410 * Math.cos(1.1)}`}
              fill="none" stroke={rgba(palette.glow, 0.85)} strokeWidth={3} strokeLinecap="round" />
          </g>
        ) : null}

        {/* 2. Voice ring */}
        <g>
          {graph.barShape.map((shape, i) => {
            const a = (i / BARS) * TAU - Math.PI / 2;
            const ripple = loopWave(frame, 6, i * 0.35) * 0.5 + 0.5;
            const len = 5 + energy * 10 + level * 78 * shape * (0.55 + ripple * 0.45);
            const r0 = 392;
            return (
              <line key={i}
                x1={C + Math.cos(a) * r0} y1={C + Math.sin(a) * r0}
                x2={C + Math.cos(a) * (r0 + len)} y2={C + Math.sin(a) * (r0 + len)}
                stroke={rgba(i % 2 === 0 ? palette.core : palette.glow, 0.25 + energy * 0.6)}
                strokeWidth={3} strokeLinecap="round" />
            );
          })}
        </g>

        {/* 3. Glass halo with a travelling specular sweep */}
        <circle cx={C} cy={C} r={372} fill="rgba(255,255,255,0.025)"
          stroke="rgba(255,255,255,0.10)" strokeWidth={1.5} />
        <g transform={`rotate(${(frame / LOOP) * 360 * 2} ${C} ${C})`}>
          <path d={`M ${C - 372 * Math.sin(0.5)} ${C - 372 * Math.cos(0.5)} A 372 372 0 0 1 ${C + 372 * Math.sin(0.5)} ${C - 372 * Math.cos(0.5)}`}
            fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth={2} strokeLinecap="round" />
        </g>

        {/* 4. Hemispheres: glass lobes + flowing gyri */}
        {([['left', graph.leftPath, graph.leftGyri], ['right', graph.rightPath, graph.rightGyri]] as const).map(
          ([side, path, gyri]) => (
            <g key={side}>
              <path d={path} fill="none" stroke={rgba(palette.glow, 0.12 + energy * 0.12)} strokeWidth={10} />
              <path d={path} fill="url(#b-lobe)" stroke={rgba(palette.glow, 0.45 + energy * 0.35)}
                strokeWidth={2} />
              <g clipPath={`url(#b-clip${side === 'left' ? 'Left' : 'Right'})`}>
                {gyri.map((d, i) => (
                  <path key={i} d={d} fill="none"
                    stroke={rgba(palette.accent, 0.16 + energy * 0.22)} strokeWidth={1.4}
                    strokeDasharray="26 14"
                    // 10 dash periods (40px) per loop → seamless flow, alternating direction.
                    strokeDashoffset={(frame / LOOP) * 400 * (i % 2 === 0 ? 1 : -1)} />
                ))}
              </g>
            </g>
          ),
        )}

        {/* 5. Synapses + pulses */}
        <g>
          {graph.synapses.map((syn, i) => {
            const a = graph.byId.get(syn.from)!;
            const b = graph.byId.get(syn.to)!;
            return (
              <line key={`w${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                stroke={rgba(syn.bridge ? palette.glow : palette.core, (syn.bridge ? 0.2 : 0.1) + energy * 0.25)}
                strokeWidth={syn.bridge ? 1.4 : 1} />
            );
          })}
        </g>
        <g>
          {graph.synapses.map((syn, i) => {
            if (syn.phase > pulseShare) {
              return null;
            }
            const a = graph.byId.get(syn.from)!;
            const b = graph.byId.get(syn.to)!;
            const p = fract(signal.pulseClock + syn.phase);
            const t = outward ? 1 - p : p; // listening: toward the core · speaking: away from it
            const fade = Math.sin(p * Math.PI); // ease in/out along the wire
            return (
              <g key={`p${i}`} opacity={fade * (0.5 + energy * 0.5)}>
                <circle cx={a.x + (b.x - a.x) * t} cy={a.y + (b.y - a.y) * t} r={(2.2 + energy * 2.4) * 3.2} fill="url(#b-halo)" />
                <circle cx={a.x + (b.x - a.x) * t} cy={a.y + (b.y - a.y) * t} r={2.2 + energy * 2.4} fill={rgba(palette.glow, 1)} />
              </g>
            );
          })}
        </g>

        {/* 6. Neurons */}
        <g>
          {graph.neurons.map((n) => {
            const twinkle = loopWave(frame, 5, n.phase * TAU) * 0.5 + 0.5;
            return (
              <circle key={n.id} cx={n.x} cy={n.y} r={2.4 + twinkle * 1.6 + level * 2}
                fill={rgba(palette.glow, 0.35 + twinkle * 0.35 + energy * 0.3)} />
            );
          })}
        </g>

        {/* 7. Core orb */}
        <circle cx={CORE.x} cy={CORE.y} r={coreR * 3.4} fill="url(#b-coreHalo)" />
        <ellipse cx={CORE.x} cy={CORE.y} rx={coreR * coreStretch} ry={coreR / coreStretch}
          fill="url(#b-core)" stroke="rgba(255,255,255,0.55)" strokeWidth={1.2} />
      </svg>
    </div>
  );
}
