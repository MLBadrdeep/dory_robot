import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PublicAssistantProfile } from '../../domain/assistant.ts';
import {
  GoogleAuthMissingError,
  GoogleUpstreamError,
  InvalidToolArgsError,
  UnknownToolError,
} from '../../domain/errors.ts';
import type { LiveSessionGrant } from '../../domain/liveSession.ts';
import { createHttpApp, type HttpAppDeps, type WebClient } from './app.ts';

const GRANT: LiveSessionGrant = {
  token: 'auth_tokens/ephemeral-123',
  model: 'gemini-3.8-live',
  apiVersion: 'v1alpha',
  expiresAt: '2026-12-05T10:30:00.000Z',
};

const PROFILE: PublicAssistantProfile = {
  name: 'Bakeeza',
  tagline: 'مساعدتك المصرية',
  languageCode: 'ar',
  audio: { inputSampleRate: 16000, outputSampleRate: 24000 },
};

const DEV_CLIENT: WebClient = { mode: 'dev', devUrl: 'http://localhost:5173' };

function makeApp(overrides: Partial<HttpAppDeps> = {}) {
  const logged: string[] = [];
  const app = createHttpApp({
    issueLiveSession: async () => GRANT,
    runTool: async (name, args) => ({ name, args }),
    publicProfile: PROFILE,
    client: DEV_CLIENT,
    logError: (message) => logged.push(message),
    ...overrides,
  });
  return { app, logged };
}

describe('API routes', () => {
  it('GET /api/health returns ok', async () => {
    const res = await makeApp().app.request('/api/health');

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: 'ok' });
  });

  it('GET /api/assistant returns the public profile only', async () => {
    const res = await makeApp().app.request('/api/assistant');
    const body = (await res.json()) as Record<string, unknown>;

    expect(res.status).toBe(200);
    expect(body).toEqual(PROFILE);
    expect('persona' in body).toBe(false);
  });

  it('POST /api/token returns the live session grant', async () => {
    const res = await makeApp().app.request('/api/token', { method: 'POST' });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual(GRANT);
  });

  it('POST /api/token hides upstream errors and redacts keys in logs', async () => {
    const { app, logged } = makeApp({
      issueLiveSession: async () => Promise.reject(new Error('boom AIzaSyFakeKey')),
    });
    const res = await app.request('/api/token', { method: 'POST' });
    const text = await res.text();

    expect(res.status).toBe(500);
    expect(JSON.parse(text)).toEqual({ error: 'Failed to issue live session token.' });
    expect(text).not.toContain('AIzaSyFakeKey');
    expect(logged.join()).toContain('[REDACTED]');
    expect(logged.join()).not.toContain('AIzaSyFakeKey');
  });

  it('POST /api/tools/:name runs a tool and returns JSON', async () => {
    const { app } = makeApp({
      runTool: async (name, args) => ({ ran: name, args }),
    });

    const res = await app.request('/api/tools/get_calendar_events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ range: 'today' }),
    });

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      ran: 'get_calendar_events',
      args: { range: 'today' },
    });
  });

  it('POST /api/tools/:name treats empty body as {} and rejects malformed JSON with 400', async () => {
    const { app } = makeApp();

    const emptyRes = await app.request('/api/tools/get_unread_emails', { method: 'POST' });
    expect(emptyRes.status).toBe(200);
    await expect(emptyRes.json()).resolves.toEqual({ name: 'get_unread_emails', args: {} });

    const badJsonRes = await app.request('/api/tools/get_unread_emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad',
    });
    expect(badJsonRes.status).toBe(400);
  });

  it('POST /api/tools/:name maps UnknownToolError to 404 and InvalidToolArgsError to 400', async () => {
    const { app: unknownApp } = makeApp({
      runTool: async (name) => {
        throw new UnknownToolError(name);
      },
    });
    expect((await unknownApp.request('/api/tools/nope', { method: 'POST' })).status).toBe(404);

    const { app: badArgsApp } = makeApp({
      runTool: async () => {
        throw new InvalidToolArgsError('range is required');
      },
    });
    const res = await badArgsApp.request('/api/tools/get_calendar_events', { method: 'POST' });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toEqual({ error: 'range is required' });
  });

  it('POST /api/tools/:name maps GoogleAuthMissingError to 401 telling user to run npm run auth:google', async () => {
    const { app } = makeApp({
      runTool: async () => {
        throw new GoogleAuthMissingError();
      },
    });

    const res = await app.request('/api/tools/get_unread_emails', { method: 'POST' });
    const body = (await res.json()) as { error: string };

    expect(res.status).toBe(401);
    expect(body.error).toContain('npm run auth:google');
  });

  it('POST /api/tools/:name maps GoogleUpstreamError to redacted 502', async () => {
    const { app, logged } = makeApp({
      runTool: async () => {
        throw new GoogleUpstreamError(
          'failed with token 1//0gFakeRefreshToken and GOCSPX-fakeClientSecret and ya29.fakeAccess',
        );
      },
    });

    const res = await app.request('/api/tools/get_youtube_analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ period: '7d' }),
    });
    const text = await res.text();

    expect(res.status).toBe(502);
    expect(JSON.parse(text)).toEqual({ error: 'Google service request failed.' });
    expect(text).not.toContain('FakeRefreshToken');
    expect(text).not.toContain('fakeClientSecret');
    expect(logged.join()).not.toContain('FakeRefreshToken');
    expect(logged.join()).not.toContain('fakeClientSecret');
    expect(logged.join()).not.toContain('fakeAccess');
    expect(logged.join()).toContain('[REDACTED]');
  });

  it('unknown /api routes are 404 and never redirected', async () => {
    const { app } = makeApp();

    expect((await app.request('/api/token')).status).toBe(404);
    expect((await app.request('/api/unknown')).status).toBe(404);
  });
});

describe('web client: dev mode', () => {
  it('redirects to the Vite dev server keeping path and query', async () => {
    const res = await makeApp().app.request('/settings?tab=voice');

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('http://localhost:5173/settings?tab=voice');
  });
});

describe('web client: static mode', () => {
  let distDir: string;

  beforeAll(async () => {
    distDir = await mkdtemp(join(tmpdir(), 'bakeeza-dist-'));
    await writeFile(join(distDir, 'index.html'), '<html><body>Bakeeza</body></html>');
    await writeFile(join(distDir, 'app.js'), 'console.log("bakeeza");');
  });

  afterAll(async () => {
    await rm(distDir, { recursive: true, force: true });
  });

  const staticApp = () => makeApp({ client: { mode: 'static', distDir } }).app;

  it('serves index.html on /', async () => {
    const res = await staticApp().request('/');

    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toContain('Bakeeza');
  });

  it('serves built assets', async () => {
    await expect((await staticApp().request('/app.js')).text()).resolves.toContain('bakeeza');
  });

  it('falls back to index.html for client-side routes', async () => {
    await expect((await staticApp().request('/some/page')).text()).resolves.toContain('Bakeeza');
  });
});
