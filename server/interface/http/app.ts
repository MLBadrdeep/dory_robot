import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { ADMIN_PASSCODE_HEADER, API_ROUTES, SOCIAL_HEADERS } from '../../../shared/apiContract.ts';
import type {
  ChildProfile,
  SocialConnectionSummary,
  SocialVerifyResult,
} from '../../../shared/apiContract.ts';
import type { UploadedFile } from '../../application/ports.ts';
import type { AddCurriculumDocumentInput } from '../../application/uploads.ts';
import type { PublicAssistantProfile } from '../../domain/assistant.ts';
import type { ConversationMode, CurriculumGrade, CurriculumSubject } from '../../domain/curriculum.ts';
import {
  CurriculumNotConfiguredError,
  FileTooLargeError,
  GoogleAuthMissingError,
  InvalidRequestError,
  InvalidToolArgsError,
  SocialNotConnectedError,
  UnauthorizedError,
  UnknownToolError,
  UnsupportedFileTypeError,
} from '../../domain/errors.ts';
import type { LiveSessionGrant } from '../../domain/liveSession.ts';
import type { SocialCredentials } from '../../domain/social.ts';

/** How non-API requests are answered: redirect to the Vite dev server, or serve the build. */
export type WebClient =
  | { readonly mode: 'dev'; readonly devUrl: string }
  | { readonly mode: 'static'; readonly distDir: string };

export interface HttpAppDeps {
  readonly issueLiveSession: (
    grade?: CurriculumGrade | null,
    mode?: ConversationMode | null,
    profile?: Partial<ChildProfile>,
    socialConnected?: SocialConnectionSummary,
  ) => Promise<LiveSessionGrant>;
  readonly runTool: (
    name: string,
    args: unknown,
    socialCreds?: SocialCredentials,
  ) => Promise<unknown>;
  readonly verifySocial?: (socialCreds: SocialCredentials) => Promise<SocialVerifyResult>;
  readonly analyzeUpload: (
    file: UploadedFile,
    grade: unknown,
  ) => Promise<{ fileName: string; content: string }>;
  readonly addCurriculumDocument: (
    input: AddCurriculumDocumentInput,
  ) => Promise<{ displayName: string; grade: CurriculumGrade; subject: CurriculumSubject }>;
  readonly parseGrade: (raw: unknown) => CurriculumGrade | null;
  readonly parseMode: (raw: unknown) => ConversationMode | null;
  readonly parseProfile?: (raw: unknown) => Partial<ChildProfile> | undefined;
  readonly parseSocialSummary?: (raw: unknown) => SocialConnectionSummary | undefined;
  readonly publicProfile: PublicAssistantProfile;
  readonly client: WebClient;
  readonly logError: (message: string) => void;
}

const SECRET_PATTERN =
  /(AIza[0-9A-Za-z_-]+|ya29\.[0-9A-Za-z._-]+|1\/\/[0-9A-Za-z._-]+|GOCSPX-[0-9A-Za-z_-]+|EAA[0-9A-Za-z_-]+|Bearer\s+[0-9A-Za-z._-]+)/g;

function readSocialHeaders(c: Context): SocialCredentials {
  return {
    facebookPageId: c.req.header(SOCIAL_HEADERS.facebookPageId) ?? null,
    facebookAccessToken: c.req.header(SOCIAL_HEADERS.facebookToken) ?? null,
    instagramUserId: c.req.header(SOCIAL_HEADERS.instagramUserId) ?? null,
    instagramAccessToken: c.req.header(SOCIAL_HEADERS.instagramToken) ?? null,
  };
}

function redactSecrets(message: string): string {
  return message.replace(SECRET_PATTERN, '[REDACTED]');
}

/** Reads a multipart body and extracts the `file` field plus the remaining text fields. */
async function readUpload(
  c: Context,
): Promise<{ file: UploadedFile; fields: Record<string, string> }> {
  let body: Record<string, unknown>;
  try {
    body = (await c.req.parseBody()) as Record<string, unknown>;
  } catch {
    throw new InvalidRequestError('Request must be multipart/form-data with a "file" field.');
  }
  const rawFile = body.file;
  if (!(rawFile instanceof File)) {
    throw new InvalidRequestError('Missing "file" field.');
  }
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === 'string') {
      fields[key] = value;
    }
  }
  return {
    file: {
      fileName: rawFile.name,
      mimeType: rawFile.type,
      bytes: new Uint8Array(await rawFile.arrayBuffer()),
    },
    fields,
  };
}

/** Driving adapter: thin HTTP layer over the application use cases. */
export function createHttpApp(deps: HttpAppDeps): Hono {
  const app = new Hono();

  /** Maps domain errors to HTTP responses; unexpected errors are logged (redacted) and hidden. */
  const fail = (c: Context, error: unknown, context: string, fallback: string) => {
    if (
      error instanceof InvalidRequestError ||
      error instanceof InvalidToolArgsError ||
      error instanceof SocialNotConnectedError
    ) {
      return c.json({ error: error.message }, 400);
    }
    if (error instanceof UnauthorizedError || error instanceof GoogleAuthMissingError) {
      return c.json({ error: error.message }, 401);
    }
    if (error instanceof UnknownToolError) {
      return c.json({ error: error.message }, 404);
    }
    if (error instanceof FileTooLargeError) {
      return c.json({ error: error.message }, 413);
    }
    if (error instanceof UnsupportedFileTypeError) {
      return c.json({ error: error.message }, 415);
    }
    if (error instanceof CurriculumNotConfiguredError) {
      return c.json({ error: error.message }, 503);
    }
    const message = error instanceof Error ? error.message : String(error);
    deps.logError(`${context}: ${redactSecrets(message)}`);
    return c.json({ error: fallback }, 502);
  };

  app.use('/api/*', cors());

  app.get(API_ROUTES.health, (c) => c.json({ status: 'ok' }));

  app.get(API_ROUTES.assistant, (c) => c.json(deps.publicProfile));

  app.post(API_ROUTES.token, async (c) => {
    let grade: CurriculumGrade | null = null;
    let mode: ConversationMode | null = null;
    let profile: Partial<ChildProfile> | undefined;
    let socialConnected: SocialConnectionSummary | undefined;
    const rawBody = await c.req.text();
    if (rawBody.trim().length > 0) {
      try {
        const parsed = JSON.parse(rawBody) as {
          grade?: unknown;
          mode?: unknown;
          profile?: unknown;
          socialConnected?: unknown;
        };
        grade = deps.parseGrade(parsed?.grade);
        mode = deps.parseMode(parsed?.mode);
        profile = deps.parseProfile?.(parsed?.profile);
        socialConnected = deps.parseSocialSummary?.(parsed?.socialConnected);
      } catch (error) {
        if (error instanceof InvalidRequestError) {
          return c.json({ error: error.message }, 400);
        }
        return c.json({ error: 'Request body must be valid JSON.' }, 400);
      }
    }

    try {
      return c.json(await deps.issueLiveSession(grade, mode, profile, socialConnected), 200);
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
      const result = await deps.runTool(toolName, rawArgs, readSocialHeaders(c));
      return c.json(result, 200);
    } catch (error) {
      const fallback =
        toolName === 'search_curriculum'
          ? 'Curriculum search failed.'
          : toolName === 'play_media'
            ? 'Could not search media on the internet.'
            : toolName.startsWith('social_')
              ? 'Meta social request failed.'
              : 'Google service request failed.';
      return fail(c, error, `Tool "${toolName}" failed`, fallback);
    }
  });

  app.post(API_ROUTES.socialVerify, async (c) => {
    if (!deps.verifySocial) {
      return c.json({ facebook: false, instagram: false }, 200);
    }
    try {
      return c.json(await deps.verifySocial(readSocialHeaders(c)), 200);
    } catch (error) {
      return fail(c, error, 'Social verification failed', 'Could not verify social connection.');
    }
  });

  app.post(API_ROUTES.fileAnalyze, async (c) => {
    try {
      const { file, fields } = await readUpload(c);
      return c.json(await deps.analyzeUpload(file, fields.grade), 200);
    } catch (error) {
      return fail(c, error, 'File analysis failed', 'Could not read the file.');
    }
  });

  app.post(API_ROUTES.curriculumUpload, async (c) => {
    const passcode = c.req.header(ADMIN_PASSCODE_HEADER) ?? '';
    if (!passcode) {
      return c.json({ error: new UnauthorizedError().message }, 401);
    }
    try {
      const { file, fields } = await readUpload(c);
      const result = await deps.addCurriculumDocument({
        passcode,
        file,
        grade: fields.grade,
        subject: fields.subject,
        title: fields.title,
      });
      return c.json(result, 200);
    } catch (error) {
      return fail(c, error, 'Curriculum upload failed', 'Could not add the file to the curriculum.');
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
