import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { API_ROUTES } from '../../../shared/apiContract.ts';
import type { PublicAssistantProfile } from '../../domain/assistant.ts';
import {
  GoogleAuthMissingError,
  InvalidToolArgsError,
  UnknownToolError,
} from '../../domain/errors.ts';
import type { LiveSessionGrant } from '../../domain/liveSession.ts';

/** How non-API requests are answered: redirect to the Vite dev server, or serve the build. */
export type WebClient =
  | { readonly mode: 'dev'; readonly devUrl: string }
  | { readonly mode: 'static'; readonly distDir: string };

export interface HttpAppDeps {
  readonly issueLiveSession: () => Promise<LiveSessionGrant>;
  readonly runTool: (name: string, args: unknown) => Promise<unknown>;
  readonly publicProfile: PublicAssistantProfile;
  readonly client: WebClient;
  readonly logError: (message: string) => void;
}

const SECRET_PATTERN =
  /(AIza[0-9A-Za-z_-]+|ya29\.[0-9A-Za-z._-]+|1\/\/[0-9A-Za-z._-]+|GOCSPX-[0-9A-Za-z_-]+|Bearer\s+[0-9A-Za-z._-]+)/g;

function redactSecrets(message: string): string {
  return message.replace(SECRET_PATTERN, '[REDACTED]');
}

/** Driving adapter: thin HTTP layer over the application use cases. */
export function createHttpApp(deps: HttpAppDeps): Hono {
  const app = new Hono();

  app.use('/api/*', cors());

  app.get(API_ROUTES.health, (c) => c.json({ status: 'ok' }));

  app.get(API_ROUTES.assistant, (c) => c.json(deps.publicProfile));

  app.post(API_ROUTES.token, async (c) => {
    try {
      return c.json(await deps.issueLiveSession(), 200);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      deps.logError(`Failed to issue live session token: ${redactSecrets(message)}`);
      return c.json({ error: 'Failed to issue live session token.' }, 500);
    }
  });

  app.post(`${API_ROUTES.toolsBase}/:name`, async (c) => {
    const toolName = c.req.param('name');
    let rawArgs: unknown = {};

    const rawBody = await c.req.text();
    if (rawBody.trim().length > 0) {
      try {
        rawArgs = JSON.parse(rawBody) as unknown;
      } catch {
        return c.json({ error: 'Request body must be valid JSON.' }, 400);
      }
    }

    try {
      const result = await deps.runTool(toolName, rawArgs);
      return c.json(result, 200);
    } catch (error) {
      if (error instanceof UnknownToolError) {
        return c.json({ error: error.message }, 404);
      }
      if (error instanceof InvalidToolArgsError) {
        return c.json({ error: error.message }, 400);
      }
      if (error instanceof GoogleAuthMissingError) {
        return c.json({ error: error.message }, 401);
      }

      const message = error instanceof Error ? error.message : String(error);
      deps.logError(`Google tool "${toolName}" failed: ${redactSecrets(message)}`);
      return c.json({ error: 'Google service request failed.' }, 502);
    }
  });

  // Unknown API routes stay 404 and never fall through to the web client.
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

  if (deps.client.mode === 'dev') {
    const devUrl = deps.client.devUrl.replace(/\/+$/, '');
    app.get('*', (c) => {
      const { pathname, search } = new URL(c.req.url);
      return c.redirect(`${devUrl}${pathname}${search}`, 302);
    });
  } else {
    const indexPath = join(deps.client.distDir, 'index.html');
    app.use('*', serveStatic({ root: deps.client.distDir }));
    // SPA fallback: client-side routes get index.html.
    app.get('*', async (c) => c.html(await readFile(indexPath, 'utf8')));
  }

  return app;
}
