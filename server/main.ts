/**
 * Local Node server entrypoint: reads the environment and binds the HTTP server.
 */
import { serve } from '@hono/node-server';
import { createBakeezaApp } from './createApp.ts';
import { ConfigError } from './domain/errors.ts';
import { loadServerConfig, type ServerConfig } from './infrastructure/config/serverConfig.ts';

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
const { app, client } = createBakeezaApp(config);

serve({ fetch: app.fetch, hostname: config.server.host, port: config.server.port }, (info) => {
  console.log(`${config.assistant.name} server listening on http://${config.server.host}:${info.port}`);
  console.log(
    client.mode === 'dev'
      ? `Open the app at ${client.devUrl} (requests to / are redirected there)`
      : `Serving the web app from ./${client.distDir}`,
  );
});
