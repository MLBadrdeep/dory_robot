/**
 * HTTP contract shared by the server and the browser client.
 * Types only (plus route/name constants): no runtime side effects, no configuration values.
 */

export type LiveApiVersion = 'v1alpha' | 'v1beta';

export const TOOL_NAMES = [
  'get_unread_emails',
  'get_calendar_events',
  'get_youtube_analytics',
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

/** PCM audio format the live model expects (input) and produces (output). */
export interface AudioFormat {
  readonly inputSampleRate: number;
  readonly outputSampleRate: number;
}

/** GET /api/assistant: the assistant as the browser sees it (no persona, no secrets). */
export interface PublicAssistantProfile {
  readonly name: string;
  readonly tagline: string;
  readonly languageCode: string;
  readonly audio: AudioFormat;
}

/** POST /api/token: a short-lived credential to open one live session. */
export interface LiveSessionGrant {
  readonly token: string;
  readonly model: string;
  readonly apiVersion: LiveApiVersion;
  readonly expiresAt: string;
}

export const API_ROUTES = {
  health: '/api/health',
  assistant: '/api/assistant',
  token: '/api/token',
  toolsBase: '/api/tools',
} as const;
