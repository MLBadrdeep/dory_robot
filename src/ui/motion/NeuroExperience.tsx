/**
 * Full-screen Remotion composition: the kid-friendly «دوري» experience.
 *
 *   Layer 1 · StorybookSky – bright daytime sky, drifting clouds, sun, hills
 *   Layer 2 · DoryMascot   – friendly animated Dory mascot reacting to voice
 *   Layer 3 · KidHud       – simple Arabic status pill & active tool indicator
 *
 * One LiveSignal drives every layer so state colour, energy and audio stay in sync.
 */
import { useRef } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import type { PublicAssistantProfile } from '../../../shared/apiContract.ts';
import type { SessionStatus } from '../../domain/sessionStatus.ts';
import { DoryMascot } from './layers/DoryMascot.tsx';
import { KidHud } from './layers/KidHud.tsx';
import { StorybookSky } from './layers/StorybookSky.tsx';
import { initialSignal, stepLiveSignal, type LiveSignal } from './liveSignal.ts';

export type NeuroExperienceProps = {
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly activeTools: readonly string[];
  /** Stable function read once per frame. */
  readonly getAudioLevel: () => number;
  readonly profile: PublicAssistantProfile;
};

/** Mascot diameter for a viewport (the App hitbox uses the same formula in CSS). */
export const brainSizeFor = (width: number, height: number): number => Math.min(height * 0.56, width * 0.78);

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
  const mascotSize = brainSizeFor(width, height);

  return (
    <AbsoluteFill style={{ backgroundColor: '#D9F2FF', overflow: 'hidden' }}>
      <StorybookSky frame={frame} width={width} height={height} signal={signal} />
      <DoryMascot frame={frame} size={mascotSize} signal={signal} status={status} muted={muted} />
      <KidHud
        width={width}
        height={height}
        brainSize={mascotSize}
        signal={signal}
        status={status}
        muted={muted}
        activeTools={activeTools}
        profile={profile}
      />
    </AbsoluteFill>
  );
}
