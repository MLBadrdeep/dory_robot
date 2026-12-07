# Bakeeza

A real-time Egyptian Arabic voice assistant built with Vite, React, Remotion HUD, Hono, and the Gemini Live API (`@google/genai`).

- **Server-side ephemeral tokens** (`POST /api/token`): `GEMINI_API_KEY` stays strictly on the server; persona, voice, language, and tool declarations are locked into each short-lived token.
- **Full-duplex audio**: Streams 16 kHz mono PCM from the microphone (`AudioWorklet`) and plays 24 kHz PCM responses gaplessly with barge-in support.
- **Read-only Google tools** (`POST /api/tools/:name`): Lets Bakeeza read unread Gmail messages, Google Calendar events, and YouTube Analytics for your own channel via server-side OAuth 2.0.

## Quickstart

1. Copy `.env.example` to `.env` and fill in every required value:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run Google OAuth setup once (see **Google tools setup** below):
   ```bash
   npm run auth:google
   ```
4. Start both the Hono server and Vite dev client:
   ```bash
   npm run dev
   ```

## Google tools setup

Bakeeza uses read-only OAuth 2.0 credentials on the server (`googleapis`) so neither Google tokens nor your Gemini API key ever reach the browser.

### 1. Google Cloud Console steps

1. Open [Google Cloud Console](https://console.cloud.google.com/) and select or create a project.
2. Enable these four APIs under **APIs & Services → Library**:
   - **Gmail API**
   - **Google Calendar API**
   - **YouTube Data API v3**
   - **YouTube Analytics API**
3. Configure **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Google Workspace).
   - While in **Testing** publishing status, add your own Google account under **Test users**.
4. Create an OAuth client under **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Desktop app**.
   - Copy the **Client ID** into `GOOGLE_OAUTH_CLIENT_ID` and **Client Secret** into `GOOGLE_OAUTH_CLIENT_SECRET` in `.env`.

### 2. Authorize locally

Run:

```bash
npm run auth:google
```

This starts a temporary loopback callback server on `http://127.0.0.1:<GOOGLE_OAUTH_REDIRECT_PORT>/oauth2callback`, opens Google's OAuth consent screen in your browser, writes `GOOGLE_OAUTH_REFRESH_TOKEN` directly into `.env` without modifying other lines, and prints `saved`.

### 3. 7-day token note (Testing mode)

If your OAuth consent screen is in **Testing** status, Google expires refresh tokens after **7 days**. Whenever a tool returns `401` or `invalid_grant`, re-run:

```bash
npm run auth:google
```

(Publishing the app to **In production** removes the 7-day expiry, though restricted scopes like Gmail require Google verification for external users.)

### 4. Scopes used (read-only)

- `https://www.googleapis.com/auth/gmail.readonly` — read unread message metadata & snippets (`get_unread_emails`)
- `https://www.googleapis.com/auth/calendar.readonly` — read events from your primary calendar (`get_calendar_events`)
- `https://www.googleapis.com/auth/yt-analytics.readonly` — read channel views, watch time, and subscriber metrics (`get_youtube_analytics`)
- `https://www.googleapis.com/auth/youtube.readonly` — resolve video titles for top videos (`get_youtube_analytics`)

## Verification commands

```bash
npx vitest run
npx tsc --noEmit
npm run build
```
