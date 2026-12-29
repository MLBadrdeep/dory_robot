import {
  ADMIN_PASSCODE_HEADER,
  API_ROUTES,
  SOCIAL_HEADERS,
  type CurriculumUploadResult,
  type FileAnalysisResult,
  type LiveSessionGrant,
  type PublicAssistantProfile,
  type SocialVerifyResult,
} from '../../../shared/apiContract.ts';
import type { AssistantApi, SocialHeaderCredentials } from '../../application/ports.ts';

function buildSocialHeaders(creds?: SocialHeaderCredentials): Record<string, string> {
  if (!creds) {
    return {};
  }
  const headers: Record<string, string> = {};
  if (creds.facebookPageId?.trim()) {
    headers[SOCIAL_HEADERS.facebookPageId] = creds.facebookPageId.trim();
  }
  if (creds.facebookToken?.trim()) {
    headers[SOCIAL_HEADERS.facebookToken] = creds.facebookToken.trim();
  }
  if (creds.instagramUserId?.trim()) {
    headers[SOCIAL_HEADERS.instagramUserId] = creds.instagramUserId.trim();
  }
  if (creds.instagramToken?.trim()) {
    headers[SOCIAL_HEADERS.instagramToken] = creds.instagramToken.trim();
  }
  return headers;
}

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
    async createLiveSession(grade, mode, profile, socialConnected) {
      const payload: Record<string, unknown> = {};
      if (grade) {
        payload.grade = grade;
      }
      if (mode) {
        payload.mode = mode;
      }
      if (profile) {
        payload.profile = profile;
      }
      if (socialConnected) {
        payload.socialConnected = socialConnected;
      }
      const grant = await readJson<LiveSessionGrant>(
        await fetchFn(API_ROUTES.token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );
      if (!grant.token || !grant.model) {
        throw new Error('Server returned an incomplete live session grant.');
      }
      return grant;
    },
    async callTool(name, args, socialCreds) {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...(name.startsWith('social_') ? buildSocialHeaders(socialCreds) : {}),
      };
      return readJson<unknown>(
        await fetchFn(`${API_ROUTES.toolsBase}/${encodeURIComponent(name)}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(args),
        }),
      );
    },
    async verifySocial(socialCreds) {
      return readJson<SocialVerifyResult>(
        await fetchFn(API_ROUTES.socialVerify, {
          method: 'POST',
          headers: buildSocialHeaders(socialCreds),
        }),
      );
    },
    async analyzeFile(file, grade) {
      const form = new FormData();
      form.append('file', file, file.name);
      if (grade) {
        form.append('grade', String(grade));
      }
      return readJson<FileAnalysisResult>(
        await fetchFn(API_ROUTES.fileAnalyze, { method: 'POST', body: form }),
      );
    },
    async uploadCurriculumFile({ file, grade, subject, title, passcode }) {
      const form = new FormData();
      form.append('file', file, file.name);
      form.append('grade', String(grade));
      form.append('subject', subject);
      if (title.trim()) {
        form.append('title', title.trim());
      }
      return readJson<CurriculumUploadResult>(
        await fetchFn(API_ROUTES.curriculumUpload, {
          method: 'POST',
          headers: { [ADMIN_PASSCODE_HEADER]: passcode },
          body: form,
        }),
      );
    },
  };
}
