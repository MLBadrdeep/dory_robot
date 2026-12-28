import { describe, expect, it } from 'vitest';
import type { AssistantProfile } from '../domain/assistant.ts';
import type { LiveSessionPolicy, LiveTokenRequest } from '../domain/liveSession.ts';
import { buildLiveTokenRequest, createIssueLiveSession } from './issueLiveSession.ts';

const assistant: AssistantProfile = {
  name: 'دوري',
  tagline: 'tagline',
  persona: 'إنتي دوري.',
  voiceName: 'Aoede',
  languageCode: 'ar',
};

const policy: LiveSessionPolicy = {
  model: 'gemini-3.8-live',
  apiVersion: 'v1alpha',
  tokenUses: 1,
  sessionTtlSeconds: 1800,
  newSessionWindowSeconds: 60,
};

const NOW = new Date('2026-12-05T10:00:00.000Z');

describe('buildLiveTokenRequest', () => {
  it('locks the session to the assistant persona, voice and language', () => {
    const request = buildLiveTokenRequest(assistant, policy, NOW);

    expect(request).toEqual({
      model: 'gemini-3.8-live',
      apiVersion: 'v1alpha',
      uses: 1,
      expireTime: new Date('2026-12-05T10:30:00.000Z'),
      newSessionExpireTime: new Date('2026-12-05T10:01:00.000Z'),
      systemInstruction: 'إنتي دوري.',
      voiceName: 'Aoede',
      languageCode: 'ar',
    });
  });

  it('does not mutate the clock value', () => {
    const now = new Date(NOW);
    buildLiveTokenRequest(assistant, policy, now);

    expect(now.toISOString()).toBe(NOW.toISOString());
  });

  it('appends the student grade and starting mode to the locked system instruction', () => {
    const request = buildLiveTokenRequest(assistant, policy, NOW, 5, 'friend');

    expect(request.systemInstruction.startsWith('إنتي دوري.\n\n')).toBe(true);
    expect(request.systemInstruction).toContain('الصف الخامس الابتدائي');
    expect(request.systemInstruction).toContain('search_curriculum');
    expect(request.systemInstruction).toContain('Friend Mode');
  });
});

describe('createIssueLiveSession', () => {
  it('returns a grant with the issued token and expiry', async () => {
    const received: LiveTokenRequest[] = [];
    const issue = createIssueLiveSession({
      issuer: {
        issue: async (request) => {
          received.push(request);
          return 'auth_tokens/abc';
        },
      },
      clock: () => NOW,
      assistant,
      policy,
    });

    await expect(issue()).resolves.toEqual({
      token: 'auth_tokens/abc',
      model: 'gemini-3.8-live',
      apiVersion: 'v1alpha',
      expiresAt: '2026-12-05T10:30:00.000Z',
    });
    expect(received).toHaveLength(1);
  });

  it('propagates issuer failures', async () => {
    const issue = createIssueLiveSession({
      issuer: { issue: async () => Promise.reject(new Error('upstream down')) },
      clock: () => NOW,
      assistant,
      policy,
    });

    await expect(issue()).rejects.toThrow('upstream down');
  });
});
