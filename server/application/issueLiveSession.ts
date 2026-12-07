import type { AssistantProfile } from '../domain/assistant.ts';
import type { LiveSessionGrant, LiveSessionPolicy, LiveTokenRequest } from '../domain/liveSession.ts';
import type { Clock, LiveTokenIssuer } from './ports.ts';

export interface IssueLiveSessionDeps {
  readonly issuer: LiveTokenIssuer;
  readonly clock: Clock;
  readonly assistant: AssistantProfile;
  readonly policy: LiveSessionPolicy;
}

/** Builds the token request that locks a session to the assistant's persona and voice. */
export function buildLiveTokenRequest(
  assistant: AssistantProfile,
  policy: LiveSessionPolicy,
  now: Date,
): LiveTokenRequest {
  const at = (seconds: number): Date => new Date(now.getTime() + seconds * 1000);
  return {
    model: policy.model,
    apiVersion: policy.apiVersion,
    uses: policy.tokenUses,
    expireTime: at(policy.sessionTtlSeconds),
    newSessionExpireTime: at(policy.newSessionWindowSeconds),
    systemInstruction: assistant.persona,
    voiceName: assistant.voiceName,
    languageCode: assistant.languageCode,
  };
}

/** Use case: issue a live session grant for the browser. */
export function createIssueLiveSession(deps: IssueLiveSessionDeps): () => Promise<LiveSessionGrant> {
  return async () => {
    const request = buildLiveTokenRequest(deps.assistant, deps.policy, deps.clock());
    const token = await deps.issuer.issue(request);
    return {
      token,
      model: request.model,
      apiVersion: request.apiVersion,
      expiresAt: request.expireTime.toISOString(),
    };
  };
}
