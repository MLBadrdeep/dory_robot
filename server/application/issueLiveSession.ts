import type { ChildProfile, SocialConnectionSummary } from '../../shared/apiContract.ts';
import { buildProfileInstruction } from '../../shared/doryScenario.ts';
import type { AssistantProfile } from '../domain/assistant.ts';
import {
  gradeInstruction,
  modeInstruction,
  type ConversationMode,
  type CurriculumGrade,
} from '../domain/curriculum.ts';
import type { LiveSessionGrant, LiveSessionPolicy, LiveTokenRequest } from '../domain/liveSession.ts';
import type { Clock, LiveTokenIssuer } from './ports.ts';

export interface IssueLiveSessionDeps {
  readonly issuer: LiveTokenIssuer;
  readonly clock: Clock;
  readonly assistant: AssistantProfile;
  readonly policy: LiveSessionPolicy;
  readonly googleConnected?: boolean;
  readonly defaultSocialConnected?: boolean;
}

/** Builds the token request that locks a session to the assistant's persona, voice, grade, mode and device profile. */
export function buildLiveTokenRequest(
  assistant: AssistantProfile,
  policy: LiveSessionPolicy,
  now: Date,
  grade: CurriculumGrade | null = null,
  mode: ConversationMode | null = null,
  profile?: Partial<ChildProfile>,
  socialConnected?: SocialConnectionSummary,
): LiveTokenRequest {
  const at = (seconds: number): Date => new Date(now.getTime() + seconds * 1000);
  const parts = [assistant.persona];
  if (grade) {
    parts.push(gradeInstruction(grade));
  }
  if (mode) {
    parts.push(modeInstruction(mode));
  }
  if (profile !== undefined || socialConnected !== undefined) {
    parts.push(buildProfileInstruction(profile ?? null, socialConnected ?? null));
  }
  return {
    model: policy.model,
    apiVersion: policy.apiVersion,
    uses: policy.tokenUses,
    expireTime: at(policy.sessionTtlSeconds),
    newSessionExpireTime: at(policy.newSessionWindowSeconds),
    systemInstruction: parts.join('\n\n'),
    voiceName: assistant.voiceName,
    languageCode: assistant.languageCode,
  };
}

/** Use case: issue a live session grant for the browser. */
export function createIssueLiveSession(
  deps: IssueLiveSessionDeps,
): (
  grade?: CurriculumGrade | null,
  mode?: ConversationMode | null,
  profile?: Partial<ChildProfile>,
  socialConnected?: SocialConnectionSummary,
) => Promise<LiveSessionGrant> {
  return async (grade = null, mode = null, profile, socialConnected) => {
    const baseRequest = buildLiveTokenRequest(
      deps.assistant,
      deps.policy,
      deps.clock(),
      grade,
      mode,
      profile,
      socialConnected,
    );
    const shouldFilterTools =
      deps.googleConnected !== undefined || deps.defaultSocialConnected !== undefined;
    const request: LiveTokenRequest = shouldFilterTools
      ? {
          ...baseRequest,
          enabledTools: {
            google: Boolean(deps.googleConnected),
            social: Boolean(
              deps.defaultSocialConnected || socialConnected?.facebook || socialConnected?.instagram,
            ),
          },
        }
      : baseRequest;
    const token = await deps.issuer.issue(request);
    return {
      token,
      model: request.model,
      apiVersion: request.apiVersion,
      expiresAt: request.expireTime.toISOString(),
    };
  };
}
