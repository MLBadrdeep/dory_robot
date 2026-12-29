/**
 * Pure domain model of a live voice session and its short-lived credential.
 */

import type { LiveApiVersion, LiveSessionGrant } from '../../shared/apiContract.ts';

export type { LiveApiVersion, LiveSessionGrant };

export const LIVE_API_VERSIONS: readonly LiveApiVersion[] = ['v1alpha', 'v1beta'];

/** Rules for every live session token the server issues. */
export interface LiveSessionPolicy {
  readonly model: string;
  readonly apiVersion: LiveApiVersion;
  readonly tokenUses: number;
  readonly sessionTtlSeconds: number;
  readonly newSessionWindowSeconds: number;
}

/** Everything the token issuer needs to lock a session to the assistant. */
export interface LiveEnabledTools {
  readonly google: boolean;
  readonly social: boolean;
}

export interface LiveTokenRequest {
  readonly model: string;
  readonly apiVersion: LiveApiVersion;
  readonly uses: number;
  readonly expireTime: Date;
  readonly newSessionExpireTime: Date;
  readonly systemInstruction: string;
  readonly voiceName: string;
  readonly languageCode: string;
  readonly enabledTools?: LiveEnabledTools;
}
