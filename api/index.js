// server/application/issueLiveSession.ts
function buildLiveTokenRequest(assistant, policy, now) {
  const at = (seconds) => new Date(now.getTime() + seconds * 1e3);
  return {
    model: policy.model,
    apiVersion: policy.apiVersion,
    uses: policy.tokenUses,
    expireTime: at(policy.sessionTtlSeconds),
    newSessionExpireTime: at(policy.newSessionWindowSeconds),
    systemInstruction: assistant.persona,
    voiceName: assistant.voiceName,
    languageCode: assistant.languageCode
  };
}
function createIssueLiveSession(deps) {
  return async () => {
    const request = buildLiveTokenRequest(deps.assistant, deps.policy, deps.clock());
    const token = await deps.issuer.issue(request);
    return {
      token,
      model: request.model,
      apiVersion: request.apiVersion,
      expiresAt: request.expireTime.toISOString()
    };
  };
}

// server/application/runTool.ts
import { z } from "zod";

// server/domain/errors.ts
var ConfigError = class extends Error {
  problems;
  constructor(problems) {
    super(`Invalid configuration:
- ${problems.join("\n- ")}`);
    this.name = "ConfigError";
    this.problems = problems;
  }
};
var TokenIssuerError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "TokenIssuerError";
  }
};
var UnknownToolError = class extends Error {
  toolName;
  constructor(toolName) {
    super(`Unknown tool: ${toolName}`);
    this.name = "UnknownToolError";
    this.toolName = toolName;
  }
};
var InvalidToolArgsError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidToolArgsError";
  }
};
var GoogleAuthMissingError = class extends Error {
  constructor(message = "Google OAuth refresh token is missing. Run `npm run auth:google` to authorize.") {
    super(message);
    this.name = "GoogleAuthMissingError";
  }
};
var GoogleUpstreamError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "GoogleUpstreamError";
  }
};

// shared/apiContract.ts
var TOOL_NAMES = [
  "get_unread_emails",
  "get_calendar_events",
  "get_youtube_analytics"
];
var API_ROUTES = {
  health: "/api/health",
  assistant: "/api/assistant",
  token: "/api/token",
  toolsBase: "/api/tools"
};

// server/domain/googleTools.ts
function isToolName(value) {
  return TOOL_NAMES.includes(value);
}
function collapseAndTruncate(text, maxChars) {
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (maxChars <= 0 || singleLine.length <= maxChars) {
    return singleLine;
  }
  if (maxChars === 1) {
    return "\u2026";
  }
  return `${singleLine.slice(0, maxChars - 1)}\u2026`;
}
function formatInTimeZone(isoOrDate, timeZone) {
  if (typeof isoOrDate === "string") {
    const trimmed = isoOrDate.trim();
    if (!trimmed) {
      return "";
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return trimmed;
    }
    return formatDateParts(parsed, timeZone);
  }
  return formatDateParts(isoOrDate, timeZone);
}
function formatDateParts(date, timeZone) {
  const parts = getParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
function getParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  });
  const byType = /* @__PURE__ */ new Map();
  for (const part of formatter.formatToParts(date)) {
    byType.set(part.type, part.value);
  }
  return {
    year: byType.get("year") ?? "1970",
    month: byType.get("month") ?? "01",
    day: byType.get("day") ?? "01",
    hour: byType.get("hour") ?? "00",
    minute: byType.get("minute") ?? "00",
    second: byType.get("second") ?? "00"
  };
}
function addCalendarDays(year, month, day, deltaDays) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate()
  };
}
function zonedMidnightToUtc(year, month, day, timeZone) {
  const targetUtc = Date.UTC(year, month - 1, day, 0, 0, 0);
  let candidate = targetUtc;
  for (let i = 0; i < 2; i += 1) {
    const p = getParts(new Date(candidate), timeZone);
    const seenUtc = Date.UTC(
      Number(p.year),
      Number(p.month) - 1,
      Number(p.day),
      Number(p.hour),
      Number(p.minute),
      Number(p.second)
    );
    candidate -= seenUtc - targetUtc;
  }
  return new Date(candidate);
}
function computeCalendarWindow(range, now, timeZone) {
  const today = getParts(now, timeZone);
  const y = Number(today.year);
  const m = Number(today.month);
  const d = Number(today.day);
  const startOffset = range === "tomorrow" ? 1 : 0;
  const durationDays = range === "week" ? 7 : 1;
  const startDay = addCalendarDays(y, m, d, startOffset);
  const endDay = addCalendarDays(startDay.year, startDay.month, startDay.day, durationDays);
  return {
    timeMin: zonedMidnightToUtc(startDay.year, startDay.month, startDay.day, timeZone).toISOString(),
    timeMax: zonedMidnightToUtc(endDay.year, endDay.month, endDay.day, timeZone).toISOString()
  };
}
var PERIOD_DAYS = {
  "7d": 7,
  "28d": 28,
  "90d": 90
};
function computeYouTubeDateRange(period, now, timeZone) {
  const today = getParts(now, timeZone);
  const y = Number(today.year);
  const m = Number(today.month);
  const d = Number(today.day);
  const start = addCalendarDays(y, m, d, -(PERIOD_DAYS[period] - 1));
  const pad2 = (n) => String(n).padStart(2, "0");
  return {
    startDate: `${start.year}-${pad2(start.month)}-${pad2(start.day)}`,
    endDate: `${today.year}-${today.month}-${today.day}`
  };
}
function shapeUnreadEmails(raw, limits) {
  return raw.slice(0, limits.maxEmails).map((email) => ({
    from: collapseAndTruncate(email.from || "Unknown sender", limits.snippetMaxChars),
    subject: collapseAndTruncate(email.subject || "(No subject)", limits.snippetMaxChars),
    snippet: collapseAndTruncate(email.snippet, limits.snippetMaxChars),
    receivedAt: formatInTimeZone(email.receivedAt, limits.timezone)
  }));
}
function shapeCalendarEvents(raw, limits) {
  return raw.slice(0, limits.maxCalendarEvents).map((event) => ({
    title: collapseAndTruncate(event.title || "(Untitled event)", limits.snippetMaxChars),
    start: formatInTimeZone(event.start, limits.timezone),
    end: formatInTimeZone(event.end, limits.timezone),
    location: event.location ? collapseAndTruncate(event.location, limits.snippetMaxChars) : ""
  }));
}
function shapeYouTubeAnalytics(raw, limits) {
  const watchTimeHours = Math.round(raw.estimatedMinutesWatched / 60 * 10) / 10;
  const topVideos = raw.topVideos.toSorted((a, b) => b.views - a.views).slice(0, limits.maxYouTubeTopVideos).map((video) => ({
    title: collapseAndTruncate(video.title || "(Untitled video)", limits.snippetMaxChars),
    views: Math.max(0, Math.round(video.views))
  }));
  return {
    views: Math.max(0, Math.round(raw.views)),
    watchTimeHours,
    subscribersGained: Math.max(0, Math.round(raw.subscribersGained)),
    subscribersLost: Math.max(0, Math.round(raw.subscribersLost)),
    topVideos
  };
}

// server/application/runTool.ts
var unreadEmailsArgsSchema = z.object({
  maxResults: z.number().int().positive().optional()
});
var calendarEventsArgsSchema = z.object({
  range: z.enum(["today", "tomorrow", "week"])
});
var youtubeAnalyticsArgsSchema = z.object({
  period: z.enum(["7d", "28d", "90d"])
});
function parseArgs(schema, rawArgs) {
  const normalized = rawArgs === void 0 || rawArgs === null ? {} : rawArgs;
  const result = schema.safeParse(normalized);
  if (!result.success) {
    const detail = result.error.issues.map((issue) => issue.message).join("; ");
    throw new InvalidToolArgsError(`Invalid tool arguments: ${detail}`);
  }
  return result.data;
}
function createRunTool(deps) {
  return async (name, rawArgs) => {
    if (!isToolName(name)) {
      throw new UnknownToolError(name);
    }
    switch (name) {
      case "get_unread_emails": {
        const args = parseArgs(unreadEmailsArgsSchema, rawArgs);
        const cap = Math.min(args.maxResults ?? deps.limits.maxEmails, deps.limits.maxEmails);
        const raw = await deps.gmail.listUnread(cap);
        return {
          emails: shapeUnreadEmails(raw, { ...deps.limits, maxEmails: cap })
        };
      }
      case "get_calendar_events": {
        const args = parseArgs(calendarEventsArgsSchema, rawArgs);
        const window = computeCalendarWindow(args.range, deps.clock(), deps.limits.timezone);
        const raw = await deps.calendar.listEvents({
          timeMin: window.timeMin,
          timeMax: window.timeMax,
          timeZone: deps.limits.timezone,
          maxResults: deps.limits.maxCalendarEvents
        });
        return {
          range: args.range,
          timezone: deps.limits.timezone,
          events: shapeCalendarEvents(raw, deps.limits)
        };
      }
      case "get_youtube_analytics": {
        const args = parseArgs(youtubeAnalyticsArgsSchema, rawArgs);
        const range = computeYouTubeDateRange(args.period, deps.clock(), deps.limits.timezone);
        const raw = await deps.youtube.getAnalytics({
          startDate: range.startDate,
          endDate: range.endDate,
          topVideoLimit: deps.limits.maxYouTubeTopVideos
        });
        return {
          period: args.period,
          ...shapeYouTubeAnalytics(raw, deps.limits)
        };
      }
    }
  };
}

// server/domain/assistant.ts
function toPublicProfile(profile, audio) {
  return {
    name: profile.name,
    tagline: profile.tagline,
    languageCode: profile.languageCode,
    audio: { ...audio }
  };
}

// server/infrastructure/gemini/geminiTokenIssuer.ts
import { GoogleGenAI, Modality, Type } from "@google/genai";
var BAKEEZA_TOOL_DECLARATIONS = [
  {
    name: "get_unread_emails",
    description: "Reads the latest unread emails from the user Gmail inbox (sender, subject, one-line snippet, received time).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxResults: {
          type: Type.INTEGER,
          description: "Maximum number of unread emails to return."
        }
      }
    }
  },
  {
    name: "get_calendar_events",
    description: "Lists upcoming events from the user primary Google Calendar in the configured local timezone.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        range: {
          type: Type.STRING,
          enum: ["today", "tomorrow", "week"],
          description: "Time window to inspect: today, tomorrow, or week."
        }
      },
      required: ["range"]
    }
  },
  {
    name: "get_youtube_analytics",
    description: "Gets YouTube Analytics totals (views, watch time hours, subscribers gained/lost) and top 5 videos for the user own channel.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          enum: ["7d", "28d", "90d"],
          description: "Lookback window: 7d, 28d, or 90d."
        }
      },
      required: ["period"]
    }
  }
];
function createGeminiTokenIssuer(apiKey) {
  return {
    async issue(request) {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: request.apiVersion } });
      const authToken = await ai.authTokens.create({
        config: {
          uses: request.uses,
          expireTime: request.expireTime.toISOString(),
          newSessionExpireTime: request.newSessionExpireTime.toISOString(),
          liveConnectConstraints: {
            model: request.model,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction: request.systemInstruction,
              speechConfig: {
                languageCode: request.languageCode,
                voiceConfig: { prebuiltVoiceConfig: { voiceName: request.voiceName } }
              },
              tools: [{ functionDeclarations: BAKEEZA_TOOL_DECLARATIONS }]
            }
          }
        }
      });
      if (!authToken.name) {
        throw new TokenIssuerError("Gemini returned an empty ephemeral token.");
      }
      return authToken.name;
    }
  };
}

// server/infrastructure/google/calendarAdapter.ts
import { calendar as createCalendarClient } from "googleapis/build/src/apis/calendar/index.js";
function createCalendarAdapter(getAuth) {
  return {
    async listEvents({ timeMin, timeMax, timeZone, maxResults }) {
      try {
        const auth = getAuth();
        const calendar = createCalendarClient({ version: "v3", auth });
        const response = await calendar.events.list({
          calendarId: "primary",
          timeMin,
          timeMax,
          timeZone,
          maxResults,
          singleEvents: true,
          orderBy: "startTime"
        });
        const items = response.data.items ?? [];
        return items.map((item) => ({
          title: item.summary ?? "",
          start: item.start?.dateTime ?? item.start?.date ?? "",
          end: item.end?.dateTime ?? item.end?.date ?? "",
          location: item.location ?? null
        }));
      } catch (error) {
        if (error instanceof GoogleAuthMissingError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : "Calendar request failed.";
        throw new GoogleUpstreamError(`Calendar error: ${message}`);
      }
    }
  };
}

// server/infrastructure/google/gmailAdapter.ts
import { gmail as createGmailClient } from "googleapis/build/src/apis/gmail/index.js";
function createGmailAdapter(getAuth) {
  return {
    async listUnread(maxResults) {
      try {
        const auth = getAuth();
        const gmail = createGmailClient({ version: "v1", auth });
        const listResponse = await gmail.users.messages.list({
          userId: "me",
          q: "is:unread",
          maxResults
        });
        const messageRefs = listResponse.data.messages ?? [];
        const ids = messageRefs.map((item) => item.id).filter((id) => typeof id === "string" && id.length > 0);
        if (ids.length === 0) {
          return [];
        }
        const details = await Promise.all(
          ids.map(
            (id) => gmail.users.messages.get({
              userId: "me",
              id,
              format: "metadata",
              metadataHeaders: ["From", "Subject", "Date"]
            })
          )
        );
        return details.map((res) => {
          const data = res.data;
          const headers = /* @__PURE__ */ new Map();
          for (const header of data.payload?.headers ?? []) {
            if (header.name && header.value) {
              headers.set(header.name.toLowerCase(), header.value);
            }
          }
          const internalMs = data.internalDate ? Number(data.internalDate) : Number.NaN;
          const fallbackDate = Number.isFinite(internalMs) ? new Date(internalMs).toISOString() : "";
          return {
            from: headers.get("from") ?? "",
            subject: headers.get("subject") ?? "",
            snippet: data.snippet ?? "",
            receivedAt: headers.get("date") ?? fallbackDate
          };
        });
      } catch (error) {
        if (error instanceof GoogleAuthMissingError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : "Gmail request failed.";
        throw new GoogleUpstreamError(`Gmail error: ${message}`);
      }
    }
  };
}

// server/infrastructure/google/googleAuthClient.ts
import { auth as googleAuth } from "googleapis/build/src/apis/gmail/index.js";
function createGoogleAuthClient(config) {
  return () => {
    if (!config.refreshToken) {
      throw new GoogleAuthMissingError();
    }
    const redirectUri = `http://127.0.0.1:${config.redirectPort}/oauth2callback`;
    const client = new googleAuth.OAuth2(config.clientId, config.clientSecret, redirectUri);
    client.setCredentials({ refresh_token: config.refreshToken });
    return client;
  };
}

// server/infrastructure/google/youtubeAnalyticsAdapter.ts
import { youtube as createYouTubeClient } from "googleapis/build/src/apis/youtube/index.js";
import { youtubeAnalytics as createYouTubeAnalyticsClient } from "googleapis/build/src/apis/youtubeAnalytics/index.js";
function toNumber(cell) {
  const num = Number(cell);
  return Number.isFinite(num) ? num : 0;
}
function createYouTubeAnalyticsAdapter(getAuth) {
  return {
    async getAnalytics({ startDate, endDate, topVideoLimit }) {
      try {
        const auth = getAuth();
        const youtubeAnalytics = createYouTubeAnalyticsClient({ version: "v2", auth });
        const youtube = createYouTubeClient({ version: "v3", auth });
        const [totalsRes, topVideosRes] = await Promise.all([
          youtubeAnalytics.reports.query({
            ids: "channel==MINE",
            startDate,
            endDate,
            metrics: "views,estimatedMinutesWatched,subscribersGained,subscribersLost"
          }),
          youtubeAnalytics.reports.query({
            ids: "channel==MINE",
            startDate,
            endDate,
            dimensions: "video",
            metrics: "views",
            sort: "-views",
            maxResults: topVideoLimit
          })
        ]);
        const totalsRow = totalsRes.data.rows?.[0] ?? [];
        const videoRows = topVideosRes.data.rows ?? [];
        const videoIds = videoRows.map((row) => String(row[0] ?? "").trim()).filter((id) => id.length > 0);
        const titlesById = /* @__PURE__ */ new Map();
        if (videoIds.length > 0) {
          const videosRes = await youtube.videos.list({
            part: ["snippet"],
            id: videoIds
          });
          for (const item of videosRes.data.items ?? []) {
            if (item.id && item.snippet?.title) {
              titlesById.set(item.id, item.snippet.title);
            }
          }
        }
        const topVideos = videoRows.map((row) => {
          const id = String(row[0] ?? "").trim();
          return {
            title: titlesById.get(id) ?? id,
            views: toNumber(row[1])
          };
        });
        return {
          views: toNumber(totalsRow[0]),
          estimatedMinutesWatched: toNumber(totalsRow[1]),
          subscribersGained: toNumber(totalsRow[2]),
          subscribersLost: toNumber(totalsRow[3]),
          topVideos
        };
      } catch (error) {
        if (error instanceof GoogleAuthMissingError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : "YouTube Analytics request failed.";
        throw new GoogleUpstreamError(`YouTube Analytics error: ${message}`);
      }
    }
  };
}

// server/interface/http/app.ts
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
var SECRET_PATTERN = /(AIza[0-9A-Za-z_-]+|ya29\.[0-9A-Za-z._-]+|1\/\/[0-9A-Za-z._-]+|GOCSPX-[0-9A-Za-z_-]+|Bearer\s+[0-9A-Za-z._-]+)/g;
function redactSecrets(message) {
  return message.replace(SECRET_PATTERN, "[REDACTED]");
}
function createHttpApp(deps) {
  const app = new Hono();
  app.use("/api/*", cors());
  app.get(API_ROUTES.health, (c) => c.json({ status: "ok" }));
  app.get(API_ROUTES.assistant, (c) => c.json(deps.publicProfile));
  app.post(API_ROUTES.token, async (c) => {
    try {
      return c.json(await deps.issueLiveSession(), 200);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      deps.logError(`Failed to issue live session token: ${redactSecrets(message)}`);
      return c.json({ error: "Failed to issue live session token." }, 500);
    }
  });
  app.post(`${API_ROUTES.toolsBase}/:name`, async (c) => {
    const toolName = c.req.param("name");
    let rawArgs = {};
    const rawBody = await c.req.text();
    if (rawBody.trim().length > 0) {
      try {
        rawArgs = JSON.parse(rawBody);
      } catch {
        return c.json({ error: "Request body must be valid JSON." }, 400);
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
      return c.json({ error: "Google service request failed." }, 502);
    }
  });
  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));
  if (deps.client.mode === "dev") {
    const devUrl = deps.client.devUrl.replace(/\/+$/, "");
    app.get("*", (c) => {
      const { pathname, search } = new URL(c.req.url);
      return c.redirect(`${devUrl}${pathname}${search}`, 302);
    });
  } else {
    const indexPath = join(deps.client.distDir, "index.html");
    app.use("*", serveStatic({ root: deps.client.distDir }));
    app.get("*", async (c) => c.html(await readFile(indexPath, "utf8")));
  }
  return app;
}

// server/createApp.ts
function createBakeezaApp(config) {
  const clock = () => /* @__PURE__ */ new Date();
  const getGoogleAuth = createGoogleAuthClient(config.google);
  const client = config.client.mode === "dev" ? { mode: "dev", devUrl: config.client.devUrl } : { mode: "static", distDir: config.client.distDir };
  const app = createHttpApp({
    issueLiveSession: createIssueLiveSession({
      issuer: createGeminiTokenIssuer(config.geminiApiKey),
      clock,
      assistant: config.assistant,
      policy: config.live
    }),
    runTool: createRunTool({
      gmail: createGmailAdapter(getGoogleAuth),
      calendar: createCalendarAdapter(getGoogleAuth),
      youtube: createYouTubeAnalyticsAdapter(getGoogleAuth),
      clock,
      limits: config.tools
    }),
    publicProfile: toPublicProfile(config.assistant, config.audio),
    client,
    logError: (message) => console.error(`[${config.assistant.name}] ${message}`)
  });
  return { app, client };
}

// server/domain/liveSession.ts
var LIVE_API_VERSIONS = ["v1alpha", "v1beta"];

// server/infrastructure/config/serverConfig.ts
var CLIENT_MODES = ["dev", "static"];
function isValidTimeZone(timeZone) {
  try {
    Intl.DateTimeFormat(void 0, { timeZone });
    return true;
  } catch {
    return false;
  }
}
function loadServerConfig(env) {
  const problems = [];
  const text = (key) => {
    const value = env[key]?.trim();
    if (!value) {
      problems.push(`${key} is required`);
      return "";
    }
    return value;
  };
  const positiveInt = (key) => {
    const raw = text(key);
    if (!raw) {
      return 0;
    }
    const value = Number(raw);
    if (!Number.isInteger(value) || value <= 0) {
      problems.push(`${key} must be a positive integer (got "${raw}")`);
      return 0;
    }
    return value;
  };
  const oneOf = (key, allowed) => {
    const raw = text(key);
    if (raw && !allowed.includes(raw)) {
      problems.push(`${key} must be one of ${allowed.join(", ")} (got "${raw}")`);
    }
    return raw;
  };
  const apiKey = text("GEMINI_API_KEY");
  if (apiKey === "your_gemini_api_key_here") {
    problems.push("GEMINI_API_KEY still has the placeholder value");
  }
  const googleClientId = text("GOOGLE_OAUTH_CLIENT_ID");
  if (googleClientId === "your_google_oauth_client_id_here") {
    problems.push("GOOGLE_OAUTH_CLIENT_ID still has the placeholder value");
  }
  const googleClientSecret = text("GOOGLE_OAUTH_CLIENT_SECRET");
  if (googleClientSecret === "your_google_oauth_client_secret_here") {
    problems.push("GOOGLE_OAUTH_CLIENT_SECRET still has the placeholder value");
  }
  const rawRefreshToken = env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim();
  const refreshToken = rawRefreshToken ? rawRefreshToken : null;
  const timezone = text("APP_TIMEZONE");
  if (timezone && !isValidTimeZone(timezone)) {
    problems.push(`APP_TIMEZONE must be a valid IANA timezone (got "${timezone}")`);
  }
  const config = {
    geminiApiKey: apiKey,
    assistant: {
      name: text("ASSISTANT_NAME"),
      tagline: text("ASSISTANT_TAGLINE"),
      persona: text("ASSISTANT_PERSONA"),
      voiceName: text("ASSISTANT_VOICE"),
      languageCode: text("ASSISTANT_LANGUAGE_CODE")
    },
    live: {
      model: text("GEMINI_LIVE_MODEL"),
      apiVersion: oneOf("GEMINI_API_VERSION", LIVE_API_VERSIONS),
      tokenUses: positiveInt("LIVE_TOKEN_USES"),
      sessionTtlSeconds: positiveInt("LIVE_SESSION_TTL_SECONDS"),
      newSessionWindowSeconds: positiveInt("LIVE_NEW_SESSION_WINDOW_SECONDS")
    },
    audio: {
      inputSampleRate: positiveInt("AUDIO_INPUT_SAMPLE_RATE"),
      outputSampleRate: positiveInt("AUDIO_OUTPUT_SAMPLE_RATE")
    },
    server: {
      host: text("SERVER_HOST"),
      port: positiveInt("SERVER_PORT")
    },
    client: {
      mode: oneOf("CLIENT_MODE", CLIENT_MODES),
      devUrl: `http://${text("WEB_DEV_HOST")}:${positiveInt("WEB_DEV_PORT")}`,
      distDir: text("CLIENT_DIST_DIR")
    },
    google: {
      clientId: googleClientId,
      clientSecret: googleClientSecret,
      refreshToken,
      redirectPort: positiveInt("GOOGLE_OAUTH_REDIRECT_PORT")
    },
    tools: {
      timezone,
      maxEmails: positiveInt("TOOLS_MAX_EMAILS"),
      maxCalendarEvents: positiveInt("TOOLS_MAX_CALENDAR_EVENTS"),
      maxYouTubeTopVideos: positiveInt("TOOLS_MAX_YOUTUBE_TOP_VIDEOS"),
      snippetMaxChars: positiveInt("TOOLS_SNIPPET_MAX_CHARS")
    }
  };
  if (problems.length > 0) {
    throw new ConfigError(problems);
  }
  return config;
}

// server/vercelHandler.ts
var cachedApp = null;
function getApp() {
  if (!cachedApp) {
    const config = loadServerConfig(process.env);
    cachedApp = createBakeezaApp(config).app;
  }
  return cachedApp;
}
function normalizeApiRequest(request) {
  const url = new URL(request.url);
  if ((url.pathname === "/api" || url.pathname === "/api/") && url.searchParams.has("__path")) {
    const subPath = url.searchParams.get("__path") ?? "";
    url.searchParams.delete("__path");
    url.pathname = `/api/${subPath.replace(/^\/+/, "")}`;
    const init = {
      method: request.method,
      headers: request.headers
    };
    if (request.method !== "GET" && request.method !== "HEAD" && request.body) {
      init.body = request.body;
      init.duplex = "half";
    }
    return new Request(url, init);
  }
  return request;
}
var vercelHandler_default = {
  async fetch(request) {
    try {
      return await getApp().fetch(normalizeApiRequest(request));
    } catch (error) {
      if (error instanceof ConfigError) {
        console.error(`[Bakeeza] ${error.message}`);
        return Response.json({ error: "Server configuration is incomplete." }, { status: 500 });
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[Bakeeza] Unhandled API error: ${message}`);
      return Response.json({ error: "Internal server error." }, { status: 500 });
    }
  }
};
export {
  vercelHandler_default as default,
  normalizeApiRequest
};
