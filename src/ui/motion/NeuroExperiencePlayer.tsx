import { Player, type PlayerRef } from '@remotion/player';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PublicAssistantProfile } from '../../../shared/apiContract.ts';
import type { SessionStatus } from '../../domain/sessionStatus.ts';
import { FPS, LOOP } from './loop.ts';
import { NeuroExperience, type NeuroExperienceProps } from './NeuroExperience.tsx';

export interface NeuroExperiencePlayerProps {
  readonly status: SessionStatus;
  readonly muted: boolean;
  readonly activeTools: readonly string[];
  readonly getAudioLevel: () => number;
  readonly profile: PublicAssistantProfile;
}

function useViewport(): { readonly width: number; readonly height: number } {
  const read = () => ({ width: Math.max(1, window.innerWidth), height: Math.max(1, window.innerHeight) });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
}

/** Full-viewport, chrome-less, looping Remotion player (composition = viewport size). */
export function NeuroExperiencePlayer({
  status,
  muted,
  activeTools,
  getAudioLevel,
  profile,
}: NeuroExperiencePlayerProps) {
  const playerRef = useRef<PlayerRef>(null);
  const { width, height } = useViewport();
  const inputProps = useMemo<NeuroExperienceProps>(
    () => ({ status, muted, activeTools, getAudioLevel, profile }),
    [status, muted, activeTools, getAudioLevel, profile],
  );

  // Ensure playback starts on first load even under React StrictMode double-mount
  // and browser autoplay policies (this composition is visual-only; audio is handled separately).
  useEffect(() => {
    playerRef.current?.play();
  }, []);

  return (
    <Player
      ref={playerRef}
      component={NeuroExperience}
      inputProps={inputProps}
      durationInFrames={LOOP}
      fps={FPS}
      compositionWidth={width}
      compositionHeight={height}
      autoPlay
      initiallyMuted
      numberOfSharedAudioTags={0}
      loop
      controls={false}
      clickToPlay={false}
      doubleClickToFullscreen={false}
      spaceKeyToPlayOrPause={false}
      acknowledgeRemotionLicense
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh' }}
    />
  );
}
