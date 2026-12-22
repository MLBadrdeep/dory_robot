import type { Hono } from 'hono';
import { createBakeezaApp } from '../server/createApp.ts';
import { ConfigError } from '../server/domain/errors.ts';
import { loadServerConfig } from '../server/infrastructure/config/serverConfig.ts';

let cachedApp: Hono | null = null;

function getApp(): Hono {
  if (!cachedApp) {
    const config = loadServerConfig(process.env);
    cachedApp = createBakeezaApp(config).app;
  }
  return cachedApp;
}

/**
 * Restores `/api/<path>` from the `vercel.json` rewrite query parameter (`__path`)
 * so the Hono router matches the exact API routes locally and on Vercel.
 */
export function normalizeApiRequest(request: Request): Request {
  const url = new URL(request.url);
  if ((url.pathname === '/api' || url.pathname === '/api/') && url.searchParams.has('__path')) {
    const subPath = url.searchParams.get('__path') ?? '';
    url.searchParams.delete('__path');
    url.pathname = `/api/${subPath.replace(/^\/+/, '')}`;

    const init: RequestInit & { duplex?: 'half' } = {
      method: request.method,
      headers: request.headers,
    };
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.body) {
      init.body = request.body;
      init.duplex = 'half';
    }
    return new Request(url, init);
  }
  return request;
}

export default {
  async fetch(request: Request): Promise<Response> {
    try {
      return await getApp().fetch(normalizeApiRequest(request));
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`[Bakeeza] ${error.message}`);
        return Response.json({ error: 'Server configuration is incomplete.' }, { status: 500 });
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[Bakeeza] Unhandled API error: ${message}`);
      return Response.json({ error: 'Internal server error.' }, { status: 500 });
    }
  },
};
