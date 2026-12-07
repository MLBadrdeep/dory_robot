/**
 * Foreground layer: futuristic glass HUD in the free space around the brain.
 *
 *  - Corner brackets + edge rulers that draw on at entrance (snappy springs, staggered)
 *  - Top-centre neural-link label with extending rails (replaces the old header)
 *  - Left glass cards:  NEURAL SIGNAL oscilloscope · SYNAPTIC LOAD segmented meter
 *  - Right glass cards: LINK telemetry + session timer · CORTEX SCAN radar
 *  - Bottom-left brand block, bottom-right live hex data stream
 *  - Full-screen scan line and a state-change ripple from the core
 * Cards are real DOM glass (backdrop-filter) over the animated tissue.
 */
import type { CSSProperties, ReactNode } from 'react';
import { useMemo } from 'react';
import { random, spring } from 'remotion';
import type { PublicAssistantProfile } from '../../../../shared/apiContract.ts';
import { describeStatus, type SessionStatus } from '../../../domain/sessionStatus.ts';
import type { LiveSignal } from '../liveSignal.ts';
import { clamp01, FPS, LOOP, loopSaw, loopWave, TAU } from '../loop.ts';
import { rgba } from '../palette.ts';

interface Props {
  readonly frame: number;
  readonly width: number;
  readonly height: number;
  readonly brainSize: number;
  readonly signal: LiveSignal;
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly activeTools: readonly string[];
  readonly profile: PublicAssistantProfile;
}

const TOOL_HUD_LABELS: Readonly<Record<string, string>> = {
  get_unread_emails: '◈ GMAIL',
  get_calendar_events: '◈ CALENDAR',
  get_youtube_analytics: '◈ YOUTUBE',
};

function formatToolPill(toolName: string): string {
  return TOOL_HUD_LABELS[toolName] ?? `◈ ${toolName.toUpperCase()}`;
}

const MONO = "'JetBrains Mono', 'SF Mono', ui-monospace, Menlo, monospace";
const CARD_W = 268;

/** Snappy staggered entrance (0..1). */
const makeEnter = (clock: number) => (delay: number) =>
  spring({ frame: clock - delay, fps: FPS, config: { damping: 22, stiffness: 140 } });

function GlassCard({ title, value, style, children, accent }: {
  readonly title: string;
  readonly value?: string;
  readonly style: CSSProperties;
  readonly children: ReactNode;
  readonly accent: string;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        width: CARD_W,
        padding: '14px 16px 16px',
        borderRadius: 18,
        background: 'linear-gradient(135deg, rgba(255,255,255,0.09), rgba(255,255,255,0.03))',
        border: '1px solid rgba(255,255,255,0.13)',
        boxShadow: '0 24px 60px -24px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.12)',
        backdropFilter: 'blur(18px) saturate(160%)',
        WebkitBackdropFilter: 'blur(18px) saturate(160%)',
        color: '#e6ebff',
        fontFamily: MONO,
        ...style,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
        <span style={{ fontSize: 10, letterSpacing: '0.22em', color: 'rgba(226,232,255,0.6)' }}>
          <span style={{ color: accent }}>◆ </span>
          {title}
        </span>
        {value ? <span style={{ fontSize: 13, fontWeight: 600, color: accent }}>{value}</span> : null}
      </div>
      {children}
    </div>
  );
}

export function Hud({
  frame,
  width,
  height,
  brainSize,
  signal,
  status,
  muted,
  activeTools,
  profile,
}: Props) {
  const enter = makeEnter(signal.clock);
  const { palette, energy, level, history } = signal;
  const accent = rgba(palette.glow, 0.95);
  const accentSoft = rgba(palette.core, 0.5);
  const m = Math.round(Math.max(20, width * 0.022));
  const showSides = width >= 1080;
  const showStream = width >= 760;
  const compact = width < 760;

  const blips = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        a: random(`blip-a-${i}`) * TAU,
        r: 0.25 + random(`blip-r-${i}`) * 0.7,
      })),
    [],
  );

  // ---- Oscilloscope path (level history → carrier wave envelope)
  const scopeW = CARD_W - 32;
  const scopeH = 64;
  const carrier = (frame / LOOP) * TAU * 24;
  const scope = history
    .map((v, i) => {
      const x = (i / (history.length - 1)) * scopeW;
      const amp = (0.06 + v) * scopeH * 0.46;
      const y = scopeH / 2 + Math.sin(i * 0.55 + carrier) * amp;
      return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join('');

  // ---- Session timer
  const seconds =
    signal.sessionStartedAt === null ? 0 : Math.floor((signal.clock - signal.sessionStartedAt) / FPS);
  const timer = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  // ---- Radar
  const sweep = (frame / LOOP) * TAU * 3;
  const radarR = 54;

  // ---- State ripple from the core
  const rippleAge = signal.clock - signal.statusChangedAt;
  const ripple = signal.clock > 30 && rippleAge < 70 ? rippleAge / 70 : null;

  // ---- Scan line
  const scanY = loopSaw(frame, 2) * height;

  const statusText = describeStatus(status, muted, profile.name).toUpperCase();
  const segments = 24;
  const lit = Math.round(clamp01(energy) * segments);
  const firing = Math.round(8 + energy * 92);

  const slideIn = (delay: number, dir: 1 | -1): CSSProperties => {
    const e = enter(delay);
    return { opacity: e, transform: `translateX(${(1 - e) * 40 * dir}px)` };
  };

  return (
    <>
      {/* Scan line + state ripple + frame (SVG overlay) */}
      <svg width={width} height={height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <defs>
          <linearGradient id="hud-scan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={rgba(palette.glow, 0)} />
            <stop offset="100%" stopColor={rgba(palette.glow, 0.09)} />
          </linearGradient>
        </defs>
        <rect x={0} y={scanY - 90} width={width} height={90} fill="url(#hud-scan)" />
        <line x1={0} x2={width} y1={scanY} y2={scanY} stroke={rgba(palette.glow, 0.18)} strokeWidth={1} />

        {ripple !== null ? (
          <circle cx={width / 2} cy={height / 2} r={brainSize * (0.36 + ripple * 0.5)} fill="none"
            stroke={rgba(palette.glow, (1 - ripple) * 0.6)} strokeWidth={2 + (1 - ripple) * 4} />
        ) : null}

        {/* Corner brackets draw on */}
        {([[m, m, 1, 1], [width - m, m, -1, 1], [m, height - m, 1, -1], [width - m, height - m, -1, -1]] as const).map(
          ([x, y, sx, sy], i) => {
            const len = 34 * enter(6 + i * 4);
            return (
              <path key={i} d={`M${x},${y + sy * len} L${x},${y} L${x + sx * len},${y}`} fill="none"
                stroke={accent} strokeWidth={1.6} strokeLinecap="round" />
            );
          },
        )}

        {/* Edge rulers with drifting ticks */}
        {[m - 6, width - m + 6].map((x, side) => (
          <g key={side} opacity={0.5 * enter(14)}>
            {Array.from({ length: 34 }, (_, i) => {
              const y = height * 0.2 + ((i * (height * 0.6)) / 34 + loopSaw(frame, 1) * ((height * 0.6) / 34));
              const major = i % 5 === 0;
              return (
                <line key={i} x1={x} x2={x + (side === 0 ? 1 : -1) * (major ? 10 : 5)} y1={y} y2={y}
                  stroke={major ? accent : accentSoft} strokeWidth={1} />
              );
            })}
          </g>
        ))}
      </svg>

      {/* Top-centre neural link label (replaces the header) */}
      <div style={{
        position: 'absolute', top: m + 6, left: '50%',
        transform: `translateX(-50%) translateY(${(1 - enter(10)) * -16}px)`, opacity: enter(10),
        display: 'flex', alignItems: 'center', gap: 14, fontFamily: MONO, fontSize: 11,
        letterSpacing: '0.3em', color: 'rgba(226,232,255,0.75)', whiteSpace: 'nowrap',
      }}>
        <span style={{ width: 90 * enter(16), height: 1, background: `linear-gradient(90deg, transparent, ${accent})` }} />
        <span>
          <span style={{ color: accent }}>◈</span> NEURAL LINK · {statusText}
        </span>
        <span style={{ width: 90 * enter(16), height: 1, background: `linear-gradient(90deg, ${accent}, transparent)` }} />
      </div>

      {/* Active Google tool indicator */}
      {activeTools.length > 0 ? (
        <div
          aria-live="polite"
          style={{
            position: 'absolute',
            top: m + 32,
            left: '50%',
            transform: 'translateX(-50%)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 12px',
            borderRadius: 999,
            background: 'linear-gradient(135deg, rgba(255,255,255,0.11), rgba(255,255,255,0.04))',
            border: `1px solid ${rgba(palette.glow, 0.35)}`,
            boxShadow: `0 10px 28px -12px ${rgba(palette.glow, 0.65)}, inset 0 1px 0 rgba(255,255,255,0.15)`,
            backdropFilter: 'blur(16px) saturate(160%)',
            WebkitBackdropFilter: 'blur(16px) saturate(160%)',
            fontFamily: MONO,
            fontSize: 10,
            fontWeight: 600,
            letterSpacing: '0.2em',
            color: accent,
            whiteSpace: 'nowrap',
          }}
        >
          {activeTools.map((tool) => formatToolPill(tool)).join(' · ')}
        </div>
      ) : null}

      {showSides ? (
        <>
          {/* LEFT: oscilloscope */}
          <GlassCard title="NEURAL SIGNAL" value={`${Math.round(level * 100)}%`} accent={accent}
            style={{ left: m + 20, top: height * 0.2, ...slideIn(18, -1) }}>
            <svg width={scopeW} height={scopeH} style={{ display: 'block' }}>
              {[0.25, 0.5, 0.75].map((f) => (
                <line key={f} x1={0} x2={scopeW} y1={scopeH * f} y2={scopeH * f} stroke="rgba(255,255,255,0.06)" />
              ))}
              <path d={scope} fill="none" stroke={accent} strokeWidth={1.6} />
              <path d={scope} fill="none" stroke={rgba(palette.glow, 0.25)} strokeWidth={5} />
            </svg>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 10, color: 'rgba(226,232,255,0.55)' }}>
              <span>IN {profile.audio.inputSampleRate / 1000} kHz</span>
              <span>OUT {profile.audio.outputSampleRate / 1000} kHz</span>
            </div>
          </GlassCard>

          {/* LEFT: synaptic load meter */}
          <GlassCard title="SYNAPTIC LOAD" value={`${firing} Hz`} accent={accent}
            style={{ left: m + 20, top: height * 0.2 + 150, ...slideIn(24, -1) }}>
            <div style={{ display: 'flex', gap: 3, height: 26, alignItems: 'flex-end' }}>
              {Array.from({ length: segments }, (_, i) => {
                const on = i < lit;
                const h = 8 + (loopWave(frame, 4, i * 0.6) * 0.5 + 0.5) * 18 * (on ? 1 : 0.3);
                return (
                  <span key={i} style={{
                    flex: 1, height: h, borderRadius: 2,
                    background: on ? `linear-gradient(180deg, ${accent}, ${accentSoft})` : 'rgba(255,255,255,0.08)',
                    boxShadow: on ? `0 0 8px ${rgba(palette.glow, 0.5)}` : 'none',
                  }} />
                );
              })}
            </div>
            <div style={{ marginTop: 10, height: 3, borderRadius: 2, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
              <div style={{ width: `${Math.round(energy * 100)}%`, height: '100%', background: accent }} />
            </div>
          </GlassCard>

          {/* RIGHT: link telemetry */}
          <GlassCard title="LINK" value={timer} accent={accent}
            style={{ right: m + 20, top: height * 0.2, ...slideIn(20, 1) }}>
            {([
              ['STATE', status.toUpperCase()],
              ['MIC', muted ? 'MUTED' : status === 'listening' || status === 'speaking' ? 'OPEN' : 'STANDBY'],
              ['LANG', profile.languageCode.toUpperCase()],
              ['ENERGY', `${Math.round(energy * 100)}`],
            ] as const).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, padding: '4px 0', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
                <span style={{ color: 'rgba(226,232,255,0.5)' }}>{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </GlassCard>

          {/* RIGHT: cortex radar */}
          <GlassCard title="CORTEX SCAN" accent={accent}
            style={{ right: m + 20, top: height * 0.2 + 168, ...slideIn(26, 1) }}>
            <svg width={CARD_W - 32} height={radarR * 2 + 8} style={{ display: 'block' }}>
              <g transform={`translate(${(CARD_W - 32) / 2} ${radarR + 4})`}>
                {[1, 0.66, 0.33].map((f) => (
                  <circle key={f} r={radarR * f} fill="none" stroke="rgba(255,255,255,0.1)" />
                ))}
                <line x1={-radarR} x2={radarR} y1={0} y2={0} stroke="rgba(255,255,255,0.06)" />
                <line y1={-radarR} y2={radarR} x1={0} x2={0} stroke="rgba(255,255,255,0.06)" />
                <path d={`M0,0 L${Math.cos(sweep) * radarR},${Math.sin(sweep) * radarR} A${radarR},${radarR} 0 0 0 ${Math.cos(sweep - 0.7) * radarR},${Math.sin(sweep - 0.7) * radarR} Z`}
                  fill={rgba(palette.glow, 0.18)} />
                <line x1={0} y1={0} x2={Math.cos(sweep) * radarR} y2={Math.sin(sweep) * radarR} stroke={accent} strokeWidth={1.4} />
                {blips.map((b, i) => {
                  const behind = (((sweep - b.a) % TAU) + TAU) % TAU;
                  const glow = Math.max(0, 1 - behind / 2.2);
                  return (
                    <circle key={i} cx={Math.cos(b.a) * b.r * radarR} cy={Math.sin(b.a) * b.r * radarR}
                      r={1.8 + glow * 2.2} fill={rgba(palette.glow, 0.15 + glow * 0.85)} />
                  );
                })}
              </g>
            </svg>
          </GlassCard>
        </>
      ) : null}

      {/* Bottom-left brand block */}
      {/* Narrow screens: brand moves to the top so it never collides with the dock. */}
      <div style={{ position: 'absolute', left: m + 20, ...(compact ? { top: m + 44 } : { bottom: m + 14 }), ...slideIn(30, -1) }}>
        <div style={{ fontFamily: MONO, fontSize: 10, letterSpacing: '0.3em', color: accent }}>◈ ASSISTANT</div>
        <div style={{ fontSize: compact ? 22 : 30, fontWeight: 200, letterSpacing: '0.32em', color: '#f1f4ff', textShadow: `0 0 24px ${rgba(palette.glow, 0.45)}` }}>
          {profile.name.toUpperCase()}
        </div>
        <div dir="auto" style={{ fontSize: 13, color: 'rgba(226,232,255,0.6)', marginTop: 2 }}>{profile.tagline}</div>
      </div>

      {/* Bottom-right live data stream */}
      {showStream ? (
        <div style={{
          position: 'absolute', right: m + 20, bottom: m + 14, textAlign: 'right',
          fontFamily: MONO, fontSize: 10, lineHeight: '15px', color: 'rgba(226,232,255,0.42)', ...slideIn(34, 1),
        }}>
          {Array.from({ length: 6 }, (_, i) => {
            const tick = Math.floor(signal.clock / 8) + i;
            const hex = (k: number) => Math.floor(random(`hex-${tick}-${k}`) * 0xffff).toString(16).padStart(4, '0').toUpperCase();
            return (
              <div key={i} style={{ opacity: 0.4 + (i / 6) * 0.6 }}>
                {hex(1)} {hex(2)} <span style={{ color: i === 5 ? accent : undefined }}>{hex(3)}</span>
              </div>
            );
          })}
          <div style={{ marginTop: 4, color: accent, letterSpacing: '0.2em' }}>SYN·{String(firing).padStart(3, '0')}</div>
        </div>
      ) : null}
    </>
  );
}
