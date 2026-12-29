/**
 * Pure domain types and helpers for optional Facebook Page & Instagram Professional integration.
 */
import type { SocialPlatform } from '../../shared/apiContract.ts';

export interface SocialCredentials {
  readonly facebookPageId?: string | null;
  readonly facebookAccessToken?: string | null;
  readonly instagramUserId?: string | null;
  readonly instagramAccessToken?: string | null;
}

export interface SocialPostSummary {
  readonly id: string;
  readonly platform: SocialPlatform;
  readonly text: string;
  readonly createdAt: string;
  readonly permalink?: string;
}

export interface SocialPublishResult {
  readonly id: string;
  readonly platform: SocialPlatform;
  readonly message: string;
  readonly permalink?: string;
}

export interface SocialLikeResult {
  readonly ok: boolean;
  readonly platform: SocialPlatform;
  readonly postId: string;
}

const clean = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim() ?? '';
  return trimmed ? trimmed : null;
};

/** Prefers per-device header credentials and falls back to optional server env defaults. */
export function mergeSocialCredentials(
  primary: SocialCredentials | undefined,
  fallback: SocialCredentials | undefined,
): SocialCredentials {
  return {
    facebookPageId: clean(primary?.facebookPageId) ?? clean(fallback?.facebookPageId),
    facebookAccessToken: clean(primary?.facebookAccessToken) ?? clean(fallback?.facebookAccessToken),
    instagramUserId: clean(primary?.instagramUserId) ?? clean(fallback?.instagramUserId),
    instagramAccessToken:
      clean(primary?.instagramAccessToken) ?? clean(fallback?.instagramAccessToken),
  };
}
