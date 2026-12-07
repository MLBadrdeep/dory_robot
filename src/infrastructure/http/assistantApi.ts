import {
  API_ROUTES,
  type LiveSessionGrant,
  type PublicAssistantProfile,
} from '../../../shared/apiContract.ts';
import type { AssistantApi } from '../../application/ports.ts';

async function readJson<T>(res: Response): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `Server responded with status ${res.status}.`);
  }
  return body;
}

/** Driven adapter: our server's HTTP API (same origin, proxied by Vite in dev). */
export function createAssistantApi(fetchFn: typeof fetch = fetch): AssistantApi {
  return {
    async getProfile() {
      return readJson<PublicAssistantProfile>(await fetchFn(API_ROUTES.assistant));
    },
    async createLiveSession() {
      const grant = await readJson<LiveSessionGrant>(
        await fetchFn(API_ROUTES.token, { method: 'POST' }),
      );
      if (!grant.token || !grant.model) {
        throw new Error('Server returned an incomplete live session grant.');
      }
      return grant;
    },
    async callTool(name, args) {
      return readJson<unknown>(
        await fetchFn(`${API_ROUTES.toolsBase}/${encodeURIComponent(name)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(args),
        }),
      );
    },
  };
}
