/** Lifecycle of one voice session. Pure domain, no React or browser APIs. */
export type SessionStatus = 'idle' | 'connecting' | 'listening' | 'speaking' | 'error';

export function isSessionActive(status: SessionStatus): boolean {
  return status === 'connecting' || status === 'listening' || status === 'speaking';
}

/** Human-readable kid-friendly Arabic status line for the UI. */
export function describeStatus(
  status: SessionStatus,
  muted: boolean,
  assistantName: string,
): string {
  switch (status) {
    case 'idle':
      return `جاهزة! اضغط على ${assistantName} عشان تتكلم`;
    case 'connecting':
      return `جاري الاتصال بـ ${assistantName}…`;
    case 'listening':
      return muted ? 'الميكروفون مقفول' : `${assistantName} بتسمعك`;
    case 'speaking':
      return `${assistantName} بتتكلم معاك`;
    case 'error':
      return 'انقطع الاتصال';
  }
}
