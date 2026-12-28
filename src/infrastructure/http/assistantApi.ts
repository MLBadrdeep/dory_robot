import {
  ADMIN_PASSCODE_HEADER,
  API_ROUTES,
  type CurriculumUploadResult,
  type FileAnalysisResult,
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
    async createLiveSession(grade, mode) {
      const payload: Record<string, unknown> = {};
      if (grade) {
        payload.grade = grade;
      }
      if (mode) {
        payload.mode = mode;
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
    async callTool(name, args) {
      return readJson<unknown>(
        await fetchFn(`${API_ROUTES.toolsBase}/${encodeURIComponent(name)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(args),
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
