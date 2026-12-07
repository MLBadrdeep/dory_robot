/** Lifecycle of one voice session. Pure domain, no React or browser APIs. */
export type SessionStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

export function isSessionActive(status: SessionStatus): boolean {
  return status === 'connecting' || status === 'listening' || status === 'speaking';
}

/** Human-readable status line for the UI. */
export function describeStatus(
  status: SessionStatus,
  muted: boolean,
  assistantName: string,
): string {
  switch (status) {
    case 'idle':
      return 'Ready: tap the orb to speak';
    case 'connecting':
      return 'Securing session…';
    case 'listening':
      return muted ? 'Microphone muted' : 'Listening';
    case 'speaking':
      return `${assistantName} is speaking`;
    case 'error':
      return 'Connection interrupted';
  }
}
