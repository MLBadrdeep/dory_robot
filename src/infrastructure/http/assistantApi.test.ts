import { describe, expect, it, vi } from 'vitest';
import { createAssistantApi } from './assistantApi.ts';

function fakeFetch(status: number, body: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

describe('createAssistantApi', () => {
  it('reads the public profile', async () => {
    const profile = {
      name: 'Bakeeza',
      tagline: 't',
      languageCode: 'ar',
      audio: { inputSampleRate: 16000, outputSampleRate: 24000 },
    };

    await expect(createAssistantApi(fakeFetch(200, profile)).getProfile()).resolves.toEqual(profile);
  });

  it('surfaces the server error message', async () => {
    const api = createAssistantApi(fakeFetch(500, { error: 'Failed to issue live session token.' }));

    await expect(api.createLiveSession()).rejects.toThrow('Failed to issue live session token.');
  });

  it('rejects an incomplete grant', async () => {
    const api = createAssistantApi(fakeFetch(200, { token: '' }));

    await expect(api.createLiveSession()).rejects.toThrow('incomplete live session grant');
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
