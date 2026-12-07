import { describe, expect, it } from 'vitest';
import { describeStatus, isSessionActive } from './sessionStatus.ts';

describe('session status', () => {
  it('treats connecting, listening and speaking as active', () => {
    expect(isSessionActive('connecting')).toBe(true);
    expect(isSessionActive('listening')).toBe(true);
    expect(isSessionActive('speaking')).toBe(true);
    expect(isSessionActive('idle')).toBe(false);
    expect(isSessionActive('error')).toBe(false);
  });

  it('uses the configured assistant name, not a hard-coded one', () => {
    expect(describeStatus('speaking', false, 'Bakeeza')).toBe('Bakeeza is speaking');
    expect(describeStatus('speaking', false, 'Zaghloul')).toBe('Zaghloul is speaking');
  });

  it('reports mute while listening', () => {
    expect(describeStatus('listening', true, 'Bakeeza')).toBe('Microphone muted');
  });
});
