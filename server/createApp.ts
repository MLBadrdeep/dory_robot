import type { Hono } from 'hono';
import { youtube as createYouTubeClient } from 'googleapis/build/src/apis/youtube/index.js';
import { createIssueLiveSession } from './application/issueLiveSession.ts';
import { createRunTool } from './application/runTool.ts';
import {
  createAddCurriculumDocument,
  createAnalyzeUpload,
  parseOptionalGrade,
  parseOptionalMode,
  parseOptionalProfile,
  parseOptionalSocialSummary,
} from './application/uploads.ts';
import { toPublicProfile } from './domain/assistant.ts';
import type { ServerConfig } from './infrastructure/config/serverConfig.ts';
import { createCurriculumLibrary, createCurriculumSearcher } from './infrastructure/gemini/curriculumAdapter.ts';
import { createFileAnalyzer } from './infrastructure/gemini/fileAnalyzerAdapter.ts';
import { createGeminiTokenIssuer } from './infrastructure/gemini/geminiTokenIssuer.ts';
import { createCalendarAdapter } from './infrastructure/google/calendarAdapter.ts';
import { createGmailAdapter } from './infrastructure/google/gmailAdapter.ts';
import { createGoogleAuthClient } from './infrastructure/google/googleAuthClient.ts';
import { createYouTubeAnalyticsAdapter } from './infrastructure/google/youtubeAnalyticsAdapter.ts';
import { createInternetMediaAdapter } from './infrastructure/media/internetMediaAdapter.ts';
import { createMetaSocialAdapter } from './infrastructure/meta/metaSocialAdapter.ts';
import { createHttpApp, type WebClient } from './interface/http/app.ts';

/**
 * Shared composition root used by both the local Node server (`server/main.ts`)
 * and the Vercel Serverless Function (`server/vercelHandler.ts`).
 */
export function createDoryApp(config: ServerConfig): { app: Hono; client: WebClient } {
  const clock = () => new Date();
  const getGoogleAuth = createGoogleAuthClient(config.google);
  const social = createMetaSocialAdapter({ defaults: config.social });
  const media = createInternetMediaAdapter({
    youtubeDataSearch: async (query) => {
      const auth = getGoogleAuth();
      const youtube = createYouTubeClient({ version: 'v3', auth });
      const res = await youtube.search.list({
        part: ['snippet'],
        q: query,
        type: ['video'],
        videoEmbeddable: 'true',
        safeSearch: 'strict',
        maxResults: 5,
      });
      return (res.data.items ?? [])
        .filter((item) => Boolean(item.id?.videoId && item.snippet?.title))
        .map((item) => ({
          videoId: item.id!.videoId!,
          title: item.snippet!.title!,
          channel: item.snippet!.channelTitle ?? 'YouTube',
        }));
    },
  });

  const client: WebClient =
    config.client.mode === 'dev'
      ? { mode: 'dev', devUrl: config.client.devUrl }
      : { mode: 'static', distDir: config.client.distDir };

  const app = createHttpApp({
    issueLiveSession: createIssueLiveSession({
      issuer: createGeminiTokenIssuer(config.geminiApiKey),
      clock,
      assistant: config.assistant,
      policy: config.live,
      googleConnected: Boolean(config.google.refreshToken),
      defaultSocialConnected: Boolean(
        (config.social.facebookPageId && config.social.facebookAccessToken) ||
          (config.social.instagramUserId && config.social.instagramAccessToken),
      ),
    }),
    runTool: createRunTool({
      gmail: createGmailAdapter(getGoogleAuth),
      calendar: createCalendarAdapter(getGoogleAuth),
      youtube: createYouTubeAnalyticsAdapter(getGoogleAuth),
      curriculum: createCurriculumSearcher({
        apiKey: config.geminiApiKey,
        model: config.curriculum.model,
        storeName: config.curriculum.storeName,
      }),
      social,
      media,
      clock,
      limits: config.tools,
    }),
    verifySocial: (socialCreds) => social.verify(socialCreds),
    analyzeUpload: createAnalyzeUpload({
      analyzer: createFileAnalyzer({ apiKey: config.geminiApiKey, model: config.uploads.analysisModel }),
      maxBytes: config.uploads.maxBytes,
    }),
    addCurriculumDocument: createAddCurriculumDocument({
      library: createCurriculumLibrary({
        apiKey: config.geminiApiKey,
        storeName: config.curriculum.storeName,
      }),
      maxBytes: config.uploads.maxBytes,
      adminPasscode: config.uploads.adminPasscode,
    }),
    parseGrade: parseOptionalGrade,
    parseMode: parseOptionalMode,
    parseProfile: parseOptionalProfile,
    parseSocialSummary: parseOptionalSocialSummary,
    publicProfile: toPublicProfile(config.assistant, config.audio, config.uploads.maxBytes),
    client,
    logError: (message) => console.error(`[${config.assistant.name}] ${message}`),
  });

  return { app, client };
}
