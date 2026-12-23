/**
 * Pure domain model of the voice assistant. No SDK, HTTP or env imports.
 */

import type { AudioFormat, PublicAssistantProfile } from '../../shared/apiContract.ts';

export type { AudioFormat, PublicAssistantProfile };

/** Who the assistant is and how it sounds. Every value comes from configuration. */
export interface AssistantProfile {
  readonly name: string;
  readonly tagline: string;
  readonly persona: string;
  readonly voiceName: string;
  readonly languageCode: string;
}

/** Projects the full profile to its public view (never exposes the persona). */
export function toPublicProfile(
  profile: AssistantProfile,
  audio: AudioFormat,
  uploadMaxBytes: number,
): PublicAssistantProfile {
  return {
    name: profile.name,
    tagline: profile.tagline,
    languageCode: profile.languageCode,
    audio: { ...audio },
    uploadMaxBytes,
  };
}
