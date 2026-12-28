/**
 * Centrepiece: the friendly animated «دوري» mascot.
 *
 * Driven directly by LiveSignal:
 *  - Gentle floating bounce even when idle
 *  - Soft pulsing voice rings when listening or speaking
 *  - Orbiting golden stars while connecting
 *  - Squash & stretch body reaction + expressive animated mouth when speaking
 *  - Natural blinking eyes + closed happy eyes when muted
 */
import { spring } from 'remotion';
import type { SessionStatus } from '../../../domain/sessionStatus.ts';
import type { LiveSignal } from '../liveSignal.ts';
import { FPS, fract, LOOP, loopWave, TAU } from '../loop.ts';
import { rgba } from '../palette.ts';

interface Props {
  readonly frame: number;
  readonly size: number;
  readonly signal: LiveSignal;
  readonly status: SessionStatus;
  readonly muted: boolean;
}

const C = 300;

export function DoryMascot({ frame, size, signal, status, muted }: Props) {
  const { level, energy, palette } = signal;
  const speaking = status === 'speaking';
  const listening = status === 'listening' && !muted;
  const connecting = status === 'connecting';
  const isMuted = muted && (status === 'listening' || status === 'speaking');

  // Heavy bouncy entrance spring
  const enter = spring({
    frame: signal.clock - 4,
    fps: FPS,
    config: { damping: 14, stiffness: 110, mass: 1.4 },
  });

  // Gentle floating bob + joyful squash-and-stretch on loud voice
  const floatY = loopWave(frame, 3) * (speaking ? 10 : 7);
  const scaleX = 1 + level * (speaking ? 0.08 : 0.04);
  const scaleY = 1 - level * (speaking ? 0.05 : 0.02);
  const finFlap = loopWave(frame, speaking ? 8 : 3) * (speaking ? 14 : 6);
  const tuftWiggle = loopWave(frame, 4) * (connecting ? 16 : 7);

  // Natural blinking every ~4 seconds (120 frames at 30 fps)
  const blink = frame % 120 < 5;
  const happyEyes = speaking && level > 0.22;

  // Talking mouth opening driven by live audio level
  const mouthOpen = speaking ? Math.min(26, 6 + level * 26) : 0;

  return (
    <div
      style={{
        position: 'absolute',
        left: '50%',
        top: '50%',
        width: size,
        height: size,
        transform: `translate(-50%, -50%) scale(${(0.75 + enter * 0.25).toFixed(3)})`,
        opacity: enter,
      }}
    >
      <svg viewBox="0 0 600 600" width="100%" height="100%">
        <defs>
          <radialGradient id="dory-aura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={rgba(palette.core, 0.3 + energy * 0.22)} />
            <stop offset="60%" stopColor={rgba(palette.glow, 0.2 + energy * 0.12)} />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>
          <radialGradient id="mascot-body" cx="38%" cy="30%" r="72%">
            <stop offset="0%" stopColor="#72D7FF" />
            <stop offset="58%" stopColor="#1DA1F2" />
            <stop offset="100%" stopColor="#0E74C7" />
          </radialGradient>
          <radialGradient id="mascot-belly" cx="50%" cy="50%" r="55%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#DFF4FF" stopOpacity="0.65" />
          </radialGradient>
          <filter id="mascot-shadow" x="-15%" y="-15%" width="130%" height="135%">
            <feDropShadow dx="0" dy="14" stdDeviation="12" floodColor="#1D3557" floodOpacity="0.16" />
          </filter>
        </defs>

        {/* Soft glow aura */}
        <circle cx={C} cy={C} r={240 + energy * 24 + level * 20} fill="url(#dory-aura)" />

        {/* Pulsing sound rings while listening or speaking */}
        {(listening || speaking) ? (
          <g>
            {[0, 0.33, 0.66].map((offset) => {
              const p = fract(signal.pulseClock * (speaking ? 1.15 : 0.7) + offset);
              const r = 165 + p * (105 + level * 35);
              return (
                <circle
                  key={offset}
                  cx={C}
                  cy={C}
                  r={r}
                  fill="none"
                  stroke={rgba(palette.core, (1 - p) * (0.45 + energy * 0.35))}
                  strokeWidth={6 - p * 3}
                />
              );
            })}
          </g>
        ) : null}

        {/* Gentle dashed orbit ring when idle */}
        <g transform={`rotate(${((frame / LOOP) * 360).toFixed(1)} ${C} ${C})`}>
          <circle
            cx={C}
            cy={C}
            r={204}
            fill="none"
            stroke={rgba(palette.core, 0.25)}
            strokeWidth={3}
            strokeDasharray="10 18"
            strokeLinecap="round"
          />
        </g>

        {/* Spinning star orbit while connecting */}
        {connecting ? (
          <g transform={`rotate(${((frame / LOOP) * 360 * 3).toFixed(1)} ${C} ${C})`}>
            {[0, 1, 2].map((i) => {
              const a = (i / 3) * TAU;
              const sx = C + Math.cos(a) * 204;
              const sy = C + Math.sin(a) * 204;
              return (
                <path
                  key={i}
                  d={`M${sx},${sy - 14} L${sx + 4.5},${sy - 4.5} L${sx + 14},${sy} L${sx + 4.5},${sy + 4.5} L${sx},${sy + 14} L${sx - 4.5},${sy + 4.5} L${sx - 14},${sy} L${sx - 4.5},${sy - 4.5} Z`}
                  fill="#FFB703"
                  stroke="#1D3557"
                  strokeWidth={2}
                />
              );
            })}
          </g>
        ) : null}

        {/* Ground shadow under Dory */}
        <ellipse
          cx={C}
          cy={C + 180}
          rx={106 - floatY * 1.6}
          ry={16 - floatY * 0.2}
          fill="#1D3557"
          opacity={0.11}
        />

        {/* Dory character group */}
        <g
          transform={`translate(${C} ${(C + floatY).toFixed(1)}) scale(${scaleX.toFixed(3)} ${scaleY.toFixed(3)})`}
          filter="url(#mascot-shadow)"
        >
          {/* Side cute fins / wings */}
          <g transform={`translate(-142 12) rotate(${(-18 - finFlap).toFixed(1)})`}>
            <ellipse cx="0" cy="0" rx="36" ry="50" fill="#2EC4B6" stroke="#1D3557" strokeWidth={7} />
            <ellipse cx="-6" cy="-14" rx="12" ry="18" fill="#80EDDD" opacity="0.55" />
          </g>
          <g transform={`translate(142 12) rotate(${(18 + finFlap).toFixed(1)})`}>
            <ellipse cx="0" cy="0" rx="36" ry="50" fill="#2EC4B6" stroke="#1D3557" strokeWidth={7} />
            <ellipse cx="6" cy="-14" rx="12" ry="18" fill="#80EDDD" opacity="0.55" />
          </g>

          {/* Coral-pink hair bow with golden star center bobbing gently on top */}
          <g transform={`translate(0 -132) rotate(${tuftWiggle.toFixed(1)})`}>
            {/* Left ribbon loop */}
            <path
              d="M-8,2 C-44,-46 -100,-36 -92,6 C-84,42 -36,34 -8,12 Z"
              fill="#FF7AA2"
              stroke="#1D3557"
              strokeWidth={7}
              strokeLinejoin="round"
            />
            <path
              d="M-56,-14 Q-40,-28 -24,-10"
              fill="none"
              stroke="#FFB3C6"
              strokeWidth={6}
              strokeLinecap="round"
            />
            {/* Right ribbon loop */}
            <path
              d="M8,2 C44,-46 100,-36 92,6 C84,42 36,34 8,12 Z"
              fill="#FF7AA2"
              stroke="#1D3557"
              strokeWidth={7}
              strokeLinejoin="round"
            />
            <path
              d="M56,-14 Q40,-28 24,-10"
              fill="none"
              stroke="#FFB3C6"
              strokeWidth={6}
              strokeLinecap="round"
            />
            {/* Ribbon knot base */}
            <ellipse cx="0" cy="6" rx="18" ry="15" fill="#FF5D8F" stroke="#1D3557" strokeWidth={6} />
            {/* Golden star center on the bow */}
            <path
              d="M0,-22 L7,-6 L25,-4 L11,7 L15,24 L0,14 L-15,24 L-11,7 L-25,-4 L-7,-6 Z"
              fill="#FFB703"
              stroke="#1D3557"
              strokeWidth={5}
              strokeLinejoin="round"
            />
            <circle cx="-4" cy="-3" r="3.5" fill="#FFF3B0" opacity="0.88" />
          </g>

          {/* Main round body */}
          <ellipse cx="0" cy="8" rx="146" ry="132" fill="url(#mascot-body)" stroke="#1D3557" strokeWidth={8} />

          {/* Soft belly oval */}
          <ellipse cx="0" cy="64" rx="92" ry="62" fill="url(#mascot-belly)" />

          {/* Glossy highlight */}
          <ellipse
            cx="-62"
            cy="-64"
            rx="42"
            ry="20"
            transform="rotate(-24 -62 -64)"
            fill="#FFFFFF"
            opacity="0.45"
          />

          {/* Expressive animated eyebrows */}
          {(() => {
            const browLift = listening ? -6 : speaking ? -4 - level * 8 : isMuted ? 2 : 0;
            const browTilt = listening ? 4 : 0;
            return (
              <g
                stroke="#1D3557"
                strokeWidth={7}
                strokeLinecap="round"
                fill="none"
                transform={`translate(0 ${browLift.toFixed(1)})`}
              >
                <path d={`M-74,${-54 + browTilt} Q-50,${-66 - browTilt * 0.6} -28,${-54}`} />
                <path d={`M28,${-54} Q50,${-66 - browTilt * 0.6} 74,${-54 + browTilt}`} />
              </g>
            );
          })()}

          {/* Eyes + cute eyelashes */}
          {isMuted || blink ? (
            <g stroke="#1D3557" strokeWidth={8} strokeLinecap="round" fill="none">
              <path d="M-72,-16 Q-50,0 -28,-16" />
              <line x1="-70" y1="-13" x2="-82" y2="-2" strokeWidth={6} />
              <line x1="-60" y1="-8" x2="-68" y2="4" strokeWidth={6} />
              <path d="M28,-16 Q50,0 72,-16" />
              <line x1="70" y1="-13" x2="82" y2="-2" strokeWidth={6} />
              <line x1="60" y1="-8" x2="68" y2="4" strokeWidth={6} />
            </g>
          ) : happyEyes ? (
            <g stroke="#1D3557" strokeWidth={9} strokeLinecap="round" fill="none">
              <path d="M-74,-12 Q-50,-36 -26,-12" />
              <line x1="-72" y1="-15" x2="-85" y2="-26" strokeWidth={6} />
              <line x1="-63" y1="-23" x2="-72" y2="-36" strokeWidth={6} />
              <path d="M26,-12 Q50,-36 74,-12" />
              <line x1="72" y1="-15" x2="85" y2="-26" strokeWidth={6} />
              <line x1="63" y1="-23" x2="72" y2="-36" strokeWidth={6} />
            </g>
          ) : (
            <g>
              <g stroke="#1D3557" strokeWidth={6.5} strokeLinecap="round">
                <line x1="-73" y1="-28" x2="-88" y2="-38" />
                <line x1="-65" y1="-37" x2="-76" y2="-50" />
                <line x1="-54" y1="-42" x2="-60" y2="-56" />
                <line x1="73" y1="-28" x2="88" y2="-38" />
                <line x1="65" y1="-37" x2="76" y2="-50" />
                <line x1="54" y1="-42" x2="60" y2="-56" />
              </g>
              <circle cx="-50" cy="-16" r="28" fill="#FFFFFF" stroke="#1D3557" strokeWidth={6} />
              <circle cx="-46" cy="-14" r="15" fill="#1D3557" />
              <circle cx="-40" cy="-22" r="6" fill="#FFFFFF" />
              <circle cx="-53" cy="-8" r="3" fill="#FFFFFF" opacity="0.7" />

              <circle cx="50" cy="-16" r="28" fill="#FFFFFF" stroke="#1D3557" strokeWidth={6} />
              <circle cx="46" cy="-14" r="15" fill="#1D3557" />
              <circle cx="52" cy="-22" r="6" fill="#FFFFFF" />
              <circle cx="39" cy="-8" r="3" fill="#FFFFFF" opacity="0.7" />
            </g>
          )}

          {/* Rosy cheeks */}
          <ellipse cx="-88" cy="24" rx="22" ry="12" fill="#FF8FA3" opacity="0.82" />
          <ellipse cx="88" cy="24" rx="22" ry="12" fill="#FF8FA3" opacity="0.82" />

          {/* Mouth */}
          {speaking ? (
            <g>
              <ellipse
                cx="0"
                cy={40 + mouthOpen * 0.25}
                rx={28 + level * 10}
                ry={mouthOpen}
                fill="#D62839"
                stroke="#1D3557"
                strokeWidth={7}
              />
              <ellipse
                cx="0"
                cy={42 + mouthOpen * 0.62}
                rx={16}
                ry={Math.max(4, mouthOpen * 0.38)}
                fill="#FF8FA3"
              />
            </g>
          ) : (
            <path
              d="M-38,34 Q0,70 38,34"
              fill="none"
              stroke="#1D3557"
              strokeWidth={8}
              strokeLinecap="round"
            />
          )}

          {/* Small headphones hint when listening */}
          {listening ? (
            <g>
              <path
                d="M-136,-22 A140 132 0 0 1 136,-22"
                fill="none"
                stroke="#FFB703"
                strokeWidth={9}
                strokeLinecap="round"
              />
              <rect x="-152" y="-32" width="22" height="52" rx="11" fill="#FFB703" stroke="#1D3557" strokeWidth={5} />
              <rect x="130" y="-32" width="22" height="52" rx="11" fill="#FFB703" stroke="#1D3557" strokeWidth={5} />
            </g>
          ) : null}
        </g>
      </svg>
    </div>
  );
}
