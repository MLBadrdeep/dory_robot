/**
 * Composition root: the only place that reads the environment and wires
 * adapters to use cases.
 */
import { serve } from '@hono/node-server';
import { createIssueLiveSession } from './application/issueLiveSession.ts';
import { createRunTool } from './application/runTool.ts';
import { toPublicProfile } from './domain/assistant.ts';
import { ConfigError } from './domain/errors.ts';
import { loadServerConfig, type ServerConfig } from './infrastructure/config/serverConfig.ts';
import { createGeminiTokenIssuer } from './infrastructure/gemini/geminiTokenIssuer.ts';
import { createCalendarAdapter } from './infrastructure/google/calendarAdapter.ts';
import { createGmailAdapter } from './infrastructure/google/gmailAdapter.ts';
import { createGoogleAuthClient } from './infrastructure/google/googleAuthClient.ts';
import { createYouTubeAnalyticsAdapter } from './infrastructure/google/youtubeAnalyticsAdapter.ts';
import { createHttpApp, type WebClient } from './interface/http/app.ts';

function readConfig(): ServerConfig {
  try {
    process.loadEnvFile?.();
  } catch {
    // No .env file: values may come from the host environment.
  }
  try {
    return loadServerConfig(process.env);
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`${error.message}\n\nCopy .env.example to .env and fill in every value.`);
      process.exit(1);
    }
    throw error;
  }
}

const config = readConfig();
const clock = () => new Date();
const getGoogleAuth = createGoogleAuthClient(config.google);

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
  }),
  runTool: createRunTool({
    gmail: createGmailAdapter(getGoogleAuth),
    calendar: createCalendarAdapter(getGoogleAuth),
    youtube: createYouTubeAnalyticsAdapter(getGoogleAuth),
    clock,
    limits: config.tools,
  }),
  publicProfile: toPublicProfile(config.assistant, config.audio),
  client,
  logError: (message) => console.error(`[${config.assistant.name}] ${message}`),
});

serve({ fetch: app.fetch, hostname: config.server.host, port: config.server.port }, (info) => {
  console.log(`${config.assistant.name} server listening on http://${config.server.host}:${info.port}`);
  console.log(
    client.mode === 'dev'
      ? `Open the app at ${client.devUrl} (requests to / are redirected there)`
      : `Serving the web app from ./${client.distDir}`,
  );
});
