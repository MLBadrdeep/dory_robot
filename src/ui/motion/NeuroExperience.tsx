/**
 * Full-screen Remotion composition: the whole Bakeeza experience.
 *
 *   Layer 1 · NeuralTissue  – dark neural tissue background (slowest, atmospheric)
 *   Layer 2 · BrainCore     – the glass brain (primary subject)
 *   Layer 3 · Hud           – glass telemetry + frame graphics (secondary/tertiary detail)
 *
 * One LiveSignal drives every layer so state colour, energy and audio stay in sync.
 */
import { useRef } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PublicAssistantProfile } from '../../../shared/apiContract.ts';
import type { SessionStatus } from '../../domain/sessionStatus.ts';
import { BrainCore } from './layers/BrainCore.tsx';
import { Hud } from './layers/Hud.tsx';
import { NeuralTissue } from './layers/NeuralTissue.tsx';
import { initialSignal, stepLiveSignal, type LiveSignal } from './liveSignal.ts';

export type NeuroExperienceProps = {
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly activeTools: readonly string[];
  /** Stable function read once per frame. */
  readonly getAudioLevel: () => number;
  readonly profile: PublicAssistantProfile;
};

/** Brain diameter for a viewport (the App hitbox uses the same formula in CSS). */
export const brainSizeFor = (width: number, height: number): number => Math.min(height * 0.7, width * 0.86);

/** Advances the live signal once per new frame (safe under StrictMode double render). */
function useLiveSignal(frame: number, status: SessionStatus, muted: boolean, getAudioLevel: () => number): LiveSignal {
  const ref = useRef<LiveSignal>(initialSignal(status));
  if (ref.current.frame !== frame) {
    ref.current = stepLiveSignal(ref.current, { frame, status, muted, rawLevel: getAudioLevel() });
  }
  return ref.current;
}

export function NeuroExperience({
  status,
  muted,
  activeTools,
  getAudioLevel,
  profile,
}: NeuroExperienceProps) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const signal = useLiveSignal(frame, status, muted, getAudioLevel);
  const brainSize = brainSizeFor(width, height);

  return (
    <AbsoluteFill style={{ backgroundColor: '#020309', overflow: 'hidden' }}>
      <NeuralTissue frame={frame} width={width} height={height} signal={signal} />
      <BrainCore frame={frame} size={brainSize} signal={signal} status={status} />
      <Hud
        frame={frame}
        width={width}
        height={height}
        brainSize={brainSize}
        signal={signal}
        status={status}
        muted={muted}
        activeTools={activeTools}
        profile={profile}
      />
    </AbsoluteFill>
  );
}
