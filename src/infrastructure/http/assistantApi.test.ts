import { describe, expect, it, vi } from 'vitest';
import { createAssistantApi } from './assistantApi.ts';

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

describe('createAssistantApi', () => {
  it('reads the public profile', async () => {
    const profile = {
      name: 'دوري',
      tagline: 't',
      languageCode: 'ar',
      audio: { inputSampleRate: 16000, outputSampleRate: 24000 },
      uploadMaxBytes: 4000000,
    };

    await expect(createAssistantApi(fakeFetch(200, profile)).getProfile()).resolves.toEqual(profile);
  });

  it('surfaces the server error message', async () => {
    const api = createAssistantApi(fakeFetch(500, { error: 'Failed to issue live session token.' }));

    await expect(api.createLiveSession(null)).rejects.toThrow('Failed to issue live session token.');
  });

  it('sends the selected grade, mode, profile and social summary when creating a live session', async () => {
    const grant = { token: 't', model: 'm', apiVersion: 'v1alpha', expiresAt: 'x' };
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify(grant), { status: 200 }));
    const api = createAssistantApi(fetchSpy as unknown as typeof fetch);

    await api.createLiveSession(
      4,
      'learning',
      { name: 'آدم', gender: 'boy' },
      { facebook: true, instagram: false },
    );

    expect(fetchSpy).toHaveBeenCalledWith('/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        grade: 4,
        mode: 'learning',
        profile: { name: 'آدم', gender: 'boy' },
        socialConnected: { facebook: true, instagram: false },
      }),
    });
  });

  it('attaches social headers for social_* tool calls and /api/social/verify', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const api = createAssistantApi(fetchSpy as unknown as typeof fetch);
    const creds = { facebookPageId: '111', facebookToken: 'EAA123' };

    await api.callTool('social_like_post', { platform: 'facebook', postId: '111_2' }, creds);
    expect(fetchSpy).toHaveBeenCalledWith('/api/tools/social_like_post', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-dory-fb-page-id': '111',
        'x-dory-fb-token': 'EAA123',
      },
      body: JSON.stringify({ platform: 'facebook', postId: '111_2' }),
    });

    await api.verifySocial(creds);
    expect(fetchSpy).toHaveBeenCalledWith('/api/social/verify', {
      method: 'POST',
      headers: {
        'x-dory-fb-page-id': '111',
        'x-dory-fb-token': 'EAA123',
      },
    });
  });

  it('uploads files as multipart form data and sends the teacher passcode header', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchSpy = vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ fileName: 'a.png', content: 'c' }), { status: 200 });
    });
    const api = createAssistantApi(fetchSpy as unknown as typeof fetch);
    const file = new File(['x'], 'a.png', { type: 'image/png' });

    await api.analyzeFile(file, 3);
    await api.uploadCurriculumFile({ file, grade: 4, subject: 'science', title: 'ورقة', passcode: 'secret-pass-1' });

    expect(calls[0]?.url).toBe('/api/files/analyze');
    expect((calls[0]?.init.body as FormData).get('grade')).toBe('3');
    expect(calls[1]?.url).toBe('/api/curriculum/upload');
    expect(calls[1]?.init.headers).toEqual({ 'x-admin-passcode': 'secret-pass-1' });
    expect((calls[1]?.init.body as FormData).get('subject')).toBe('science');
  });

  it('rejects an incomplete grant', async () => {
    const api = createAssistantApi(fakeFetch(200, { token: '' }));

    await expect(api.createLiveSession(null)).rejects.toThrow('incomplete live session grant');
  });

  it('posts tool calls to /api/tools/:name and returns parsed JSON', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ emails: [] }), { status: 200 }));
    const api = createAssistantApi(fetchSpy as unknown as typeof fetch);

    const result = await api.callTool('get_unread_emails', { maxResults: 3 });

    expect(result).toEqual({ emails: [] });
    expect(fetchSpy).toHaveBeenCalledWith('/api/tools/get_unread_emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxResults: 3 }),
    });
  });

  it('surfaces tool error messages from the server', async () => {
    const api = createAssistantApi(
      fakeFetch(401, { error: 'Google OAuth refresh token is missing. Run `npm run auth:google`.' }),
    );

    await expect(api.callTool('get_calendar_events', { range: 'today' })).rejects.toThrow(
      'npm run auth:google',
    );
  });
});
