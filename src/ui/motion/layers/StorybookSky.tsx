/**
 * Background layer: bright, warm storybook daytime sky for kids.
 *
 *  - Soft sky-blue to warm cream vertical gradient
 *  - Cheerful glowing sun in the top-left corner with gently rotating rays
 *  - Fluffy drifting white clouds
 *  - Twinkling golden 4-point stars and gentle pastel floating bubbles
 *  - Soft layered mint/green rolling hills along the bottom edge
 */
import { useMemo } from 'react';
import { random } from 'remotion';
import type { LiveSignal } from '../liveSignal.ts';
import { fract, loopSaw, loopWave, TAU } from '../loop.ts';
import { rgba } from '../palette.ts';

interface Props {
  readonly frame: number;
  readonly width: number;
  readonly height: number;
  readonly signal: LiveSignal;
}

interface Cloud {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly speed: number;
}

interface Star {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly phase: number;
}

interface Bubble {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly phase: number;
  readonly color: string;
}

const BUBBLE_COLORS = ['#7DD3FC', '#FDE68A', '#99F6E4', '#FBCFE8'] as const;

function CloudShape({ x, y, scale }: { readonly x: number; readonly y: number; readonly scale: number }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${scale.toFixed(2)})`}>
      <ellipse cx="0" cy="0" rx="54" ry="20" fill="#FFFFFF" opacity="0.92" />
      <circle cx="-26" cy="-12" r="22" fill="#FFFFFF" opacity="0.95" />
      <circle cx="4" cy="-22" r="28" fill="#FFFFFF" opacity="0.96" />
      <circle cx="30" cy="-10" r="20" fill="#FFFFFF" opacity="0.92" />
    </g>
  );
}

function FourPointStar({ x, y, r, opacity }: { readonly x: number; readonly y: number; readonly r: number; readonly opacity: number }) {
  const inner = r * 0.32;
  const d = `M${x},${y - r} L${x + inner},${y - inner} L${x + r},${y} L${x + inner},${y + inner} L${x},${y + r} L${x - inner},${y + inner} L${x - r},${y} L${x - inner},${y - inner} Z`;
  return <path d={d} fill="#FFB703" opacity={opacity} />;
}

export function StorybookSky({ frame, width, height, signal }: Props) {
  const unit = Math.min(width, height) / 900;

  const clouds = useMemo<Cloud[]>(
    () => [
      { x: 0.12, y: 0.24, scale: 1.05, speed: 1 },
      { x: 0.78, y: 0.18, scale: 0.9, speed: 1 },
      { x: 0.45, y: 0.36, scale: 0.72, speed: 2 },
      { x: 0.88, y: 0.44, scale: 1.12, speed: 1 },
      { x: 0.22, y: 0.54, scale: 0.65, speed: 2 },
    ],
    [],
  );

  const stars = useMemo<Star[]>(
    () =>
      Array.from({ length: 14 }, (_, i) => ({
        x: 0.06 + random(`dory-star-x-${i}`) * 0.88,
        y: 0.08 + random(`dory-star-y-${i}`) * 0.58,
        size: 6 + random(`dory-star-s-${i}`) * 10,
        phase: random(`dory-star-p-${i}`) * TAU,
      })),
    [],
  );

  const bubbles = useMemo<Bubble[]>(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        x: random(`dory-bub-x-${i}`),
        y: random(`dory-bub-y-${i}`),
        r: 7 + random(`dory-bub-r-${i}`) * 14,
        phase: random(`dory-bub-p-${i}`),
        color: BUBBLE_COLORS[i % BUBBLE_COLORS.length]!,
      })),
    [],
  );

  const { energy, palette } = signal;
  const sunX = width * 0.1;
  const sunY = height * 0.18;
  const sunR = Math.max(28, 44 * unit);
  const rayAngle = loopSaw(frame, 1) * 360;

  // Gentle rolling hills anchored to the bottom of the viewport.
  const h1 = height * 0.83;
  const h2 = height * 0.88;
  const hillBack = `M0,${h1 + 20} Q${width * 0.25},${h1 - 46 * unit} ${width * 0.52},${h1 + 12 * unit} T${width},${h1 - 14 * unit} L${width},${height} L0,${height} Z`;
  const hillFront = `M0,${h2} Q${width * 0.3},${h2 + 34 * unit} ${width * 0.62},${h2 - 22 * unit} T${width},${h2 + 16 * unit} L${width},${height} L0,${height} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: 'absolute', inset: 0 }}>
      <defs>
        <linearGradient id="sky-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#BFE9FF" />
          <stop offset="48%" stopColor="#E4F6FF" />
          <stop offset="86%" stopColor="#FFF7DF" />
          <stop offset="100%" stopColor="#FFEFCA" />
        </linearGradient>
        <radialGradient id="sky-state-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={rgba(palette.glow, 0.32 + energy * 0.16)} />
          <stop offset="55%" stopColor={rgba(palette.glow, 0.14 + energy * 0.08)} />
          <stop offset="100%" stopColor={rgba(palette.glow, 0)} />
        </radialGradient>
        <radialGradient id="sun-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(255, 210, 76, 0.72)" />
          <stop offset="55%" stopColor="rgba(255, 226, 130, 0.22)" />
          <stop offset="100%" stopColor="rgba(255, 226, 130, 0)" />
        </radialGradient>
        <linearGradient id="hill-back" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#A7F3D0" />
          <stop offset="100%" stopColor="#6EE7B7" />
        </linearGradient>
        <linearGradient id="hill-front" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>

      {/* Daytime sky */}
      <rect width={width} height={height} fill="url(#sky-grad)" />

      {/* Soft radial tint glow synced to Dory's active state */}
      <circle
        cx={width / 2}
        cy={height / 2}
        r={Math.min(width, height) * (0.5 + energy * 0.08)}
        fill="url(#sky-state-glow)"
      />

      {/* Cheerful sun */}
      <g>
        <circle cx={sunX} cy={sunY} r={sunR * 3.1} fill="url(#sun-glow)" />
        <g transform={`translate(${sunX} ${sunY}) rotate(${rayAngle.toFixed(1)})`}>
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * TAU;
            const r1 = sunR * 1.24;
            const r2 = sunR * (i % 2 === 0 ? 1.56 : 1.42);
            return (
              <line
                key={i}
                x1={Math.cos(a) * r1}
                y1={Math.sin(a) * r1}
                x2={Math.cos(a) * r2}
                y2={Math.sin(a) * r2}
                stroke="#FFB703"
                strokeWidth={Math.max(3, 5 * unit)}
                strokeLinecap="round"
                opacity="0.7"
              />
            );
          })}
        </g>
        <circle cx={sunX} cy={sunY} r={sunR} fill="#FFD166" />
        <circle cx={sunX - sunR * 0.22} cy={sunY - sunR * 0.22} r={sunR * 0.45} fill="#FFF3B0" opacity="0.6" />
      </g>

      {/* Drifting fluffy clouds */}
      {clouds.map((c, i) => {
        const span = width + 260;
        const rawX = fract(c.x + loopSaw(frame, c.speed) * 0.22) * span - 130;
        const bobY = c.y * height + loopWave(frame, 2, i * 1.3) * 8 * unit;
        return <CloudShape key={i} x={rawX} y={bobY} scale={c.scale * Math.max(0.65, unit * 1.05)} />;
      })}

      {/* Twinkling golden stars */}
      {stars.map((s, i) => {
        const tw = loopWave(frame, 3, s.phase) * 0.5 + 0.5;
        return (
          <FourPointStar
            key={i}
            x={s.x * width}
            y={s.y * height}
            r={s.size * unit * (0.7 + tw * 0.45)}
            opacity={0.35 + tw * 0.55}
          />
        );
      })}

      {/* Pastel floating bubbles */}
      {bubbles.map((b, i) => {
        const y = fract(b.y - loopSaw(frame, 1) * (0.35 + (i % 3) * 0.15)) * (height * 0.85);
        const x = b.x * width + loopWave(frame, 2, b.phase * TAU) * 14 * unit;
        const r = b.r * unit * (0.9 + energy * 0.25);
        return (
          <g key={i} opacity={0.42}>
            <circle cx={x} cy={y} r={r} fill={b.color} />
            <circle cx={x - r * 0.3} cy={y - r * 0.3} r={r * 0.28} fill="#FFFFFF" opacity="0.8" />
          </g>
        );
      })}

      {/* Rolling hills */}
      <path d={hillBack} fill="url(#hill-back)" opacity="0.72" />
      <path d={hillFront} fill="url(#hill-front)" opacity="0.62" />
    </svg>
  );
}
