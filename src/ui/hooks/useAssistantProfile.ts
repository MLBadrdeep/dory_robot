import { useEffect, useState } from 'react';
import type { PublicAssistantProfile } from '../../../shared/apiContract.ts';
import type { AssistantApi } from '../../application/ports.ts';
import { retry } from '../../application/retry.ts';

/** UI resilience timing (not deployment config): ~10 s for the API server to come up. */
const PROFILE_RETRY = { attempts: 20, delayMs: 500 } as const;

export type ProfileState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error'; readonly message: string }
  | { readonly kind: 'ready'; readonly profile: PublicAssistantProfile };

/** Loads the assistant's public profile (name, tagline, audio format) from the server. */
export function useAssistantProfile(api: AssistantApi): ProfileState {
  const [state, setState] = useState<ProfileState>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    // In dev both servers start together; the API may need a moment before it accepts requests.
    retry(() => api.getProfile(), { ...PROFILE_RETRY, isCancelled: () => cancelled })
      .then((profile) => {
        if (!cancelled) {
          setState({ kind: 'ready', profile });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : 'Could not load the assistant.';
          setState({ kind: 'error', message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  return state;
}
