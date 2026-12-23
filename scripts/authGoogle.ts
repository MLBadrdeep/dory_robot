import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { google } from 'googleapis';
import { upsertEnvValue } from '../server/infrastructure/google/envFileUpdater.ts';
import { GOOGLE_READONLY_SCOPES } from '../server/infrastructure/google/googleAuthClient.ts';

try {
  process.loadEnvFile?.();
} catch {
  // .env may not exist yet if env vars are supplied externally
}

const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
const port = Number(process.env.GOOGLE_OAUTH_REDIRECT_PORT ?? '8788');

if (
  !clientId ||
  clientId === 'your_google_oauth_client_id_here' ||
  !clientSecret ||
  clientSecret === 'your_google_oauth_client_secret_here'
) {
  console.error(
    'Missing GOOGLE_OAUTH_CLIENT_ID or GOOGLE_OAUTH_CLIENT_SECRET in .env. Fill both before running auth:google.',
  );
  process.exit(1);
}

if (!Number.isInteger(port) || port <= 0) {
  console.error('GOOGLE_OAUTH_REDIRECT_PORT must be a positive integer.');
  process.exit(1);
}

const redirectUri = `http://127.0.0.1:${port}/oauth2callback`;
const oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);

const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',
  scope: [...GOOGLE_READONLY_SCOPES],
});

function openBrowser(url: string): void {
  if (process.platform === 'darwin') {
    execFile('open', [url], () => undefined);
  } else if (process.platform === 'win32') {
    execFile('cmd', ['/c', 'start', '', url], () => undefined);
  } else {
    execFile('xdg-open', [url], () => undefined);
  }
}

const envPath = resolve(process.cwd(), '.env');

const server = createServer(async (req, res) => {
  if (!req.url) {
    res.writeHead(400).end('Missing request URL.');
    return;
  }

  const reqUrl = new URL(req.url, redirectUri);
  if (reqUrl.pathname !== '/oauth2callback') {
    res.writeHead(404).end('Not found');
    return;
  }

  const errorParam = reqUrl.searchParams.get('error');
  if (errorParam) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Google authorization was cancelled or denied. You may close this tab.');
    server.close();
    process.exit(1);
  }

  const code = reqUrl.searchParams.get('code');
  if (!code) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Missing authorization code.');
    return;
  }

  try {
    const { tokens } = await oauth2Client.getToken(code);
    if (!tokens.refresh_token) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No refresh token returned. Revoke prior app access in Google Account and retry.');
      server.close();
      process.exit(1);
    }

    let currentEnv = '';
    try {
      currentEnv = readFileSync(envPath, 'utf8');
    } catch {
      currentEnv = '';
    }
    const nextEnv = upsertEnvValue(currentEnv, 'GOOGLE_OAUTH_REFRESH_TOKEN', tokens.refresh_token);
    writeFileSync(envPath, nextEnv, 'utf8');

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body><h2>Dory (دوري) Google authorization saved.</h2><p>You can close this tab.</p></body></html>');

    console.log('saved');
    server.close(() => process.exit(0));
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Failed to exchange authorization code.');
    server.close(() => process.exit(1));
  }
});

server.listen(port, '127.0.0.1', () => {
  openBrowser(authUrl);
});
