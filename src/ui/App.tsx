import { useEffect } from 'react';
import type { PublicAssistantProfile } from '../../shared/apiContract.ts';
import type { ClientDeps } from '../application/ports.ts';
import { isSessionActive } from '../domain/sessionStatus.ts';
import { useAssistantProfile } from './hooks/useAssistantProfile.ts';
import { useVoiceSession } from './hooks/useVoiceSession.ts';
import { NeuroExperiencePlayer } from './motion/NeuroExperiencePlayer.tsx';

export interface AppProps {
  readonly deps: ClientDeps;
}

/** Loads the assistant profile from the server, then renders the voice studio. */
export function App({ deps }: AppProps) {
  const profileState = useAssistantProfile(deps.api);

  if (profileState.kind === 'loading') {
    return (
      <main className="shell shell--center">
        <p className="loading">Loading…</p>
      </main>
    );
  }
  if (profileState.kind === 'error') {
    return (
      <main className="shell shell--center">
        <div className="glass toast" role="alert">
          <span className="toast-message">{profileState.message}</span>
        </div>
      </main>
    );
  }
  return <VoiceStudio deps={deps} profile={profileState.profile} />;
}

interface VoiceStudioProps {
  readonly deps: ClientDeps;
  readonly profile: PublicAssistantProfile;
}

function VoiceStudio({ deps, profile }: VoiceStudioProps) {
  const { status, muted, error, activeTools, connect, disconnect, toggleMute, clearError, getAudioLevel } =
    useVoiceSession(deps, profile);
  const active = isSessionActive(status);

  useEffect(() => {
    document.title = `${profile.name} · ${profile.tagline}`;
    document.documentElement.lang = profile.languageCode;
  }, [profile]);

  const handleToggleSession = () => {
    void (active ? disconnect() : connect());
  };

  return (
    <main className="shell" data-status={muted && active ? 'muted' : status}>
      <NeuroExperiencePlayer
        status={status}
        muted={muted}
        activeTools={activeTools}
        getAudioLevel={getAudioLevel}
        profile={profile}
      />

      <button
        type="button"
        className="brain-hitbox"
        onClick={handleToggleSession}
        disabled={status === 'connecting'}
        aria-label={active ? `End voice session with ${profile.name}` : `Start voice session with ${profile.name}`}
      />

      {error ? (
        <div className="glass toast" role="alert">
          <span className="toast-message">{error}</span>
          <button type="button" className="toast-dismiss" onClick={clearError} aria-label="Dismiss error">
            ✕
          </button>
        </div>
      ) : null}

      <footer className="glass dock">
        <button
          type="button"
          className={`dock-primary ${active ? 'dock-primary--stop' : ''}`}
          onClick={handleToggleSession}
          disabled={status === 'connecting'}
        >
          {status === 'connecting' ? 'Connecting…' : active ? 'End session' : `Talk to ${profile.name}`}
        </button>
        {active && status !== 'connecting' ? (
          <button
            type="button"
            className={`dock-secondary ${muted ? 'dock-secondary--on' : ''}`}
            onClick={toggleMute}
            aria-pressed={muted}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
        ) : null}
      </footer>
    </main>
  );
}
