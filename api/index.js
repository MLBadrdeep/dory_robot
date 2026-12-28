// shared/apiContract.ts
var TOOL_NAMES = [
  "get_unread_emails",
  "get_calendar_events",
  "get_youtube_analytics",
  "search_curriculum"
];
var CURRICULUM_GRADES = [1, 2, 3, 4, 5, 6];
var CONVERSATION_MODES = ["friend", "learning"];
var CURRICULUM_SUBJECTS = [
  "arabic",
  "english",
  "math",
  "science",
  "social_studies",
  "ict",
  "islamic",
  "christian"
];
var CURRICULUM_GRADE_LABELS = {
  1: "\u0627\u0644\u0635\u0641 \u0627\u0644\u0623\u0648\u0644 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A",
  2: "\u0627\u0644\u0635\u0641 \u0627\u0644\u062B\u0627\u0646\u064A \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A",
  3: "\u0627\u0644\u0635\u0641 \u0627\u0644\u062B\u0627\u0644\u062B \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A",
  4: "\u0627\u0644\u0635\u0641 \u0627\u0644\u0631\u0627\u0628\u0639 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A",
  5: "\u0627\u0644\u0635\u0641 \u0627\u0644\u062E\u0627\u0645\u0633 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A",
  6: "\u0627\u0644\u0635\u0641 \u0627\u0644\u0633\u0627\u062F\u0633 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A"
};
var CURRICULUM_SUBJECT_LABELS = {
  arabic: "\u0627\u0644\u0644\u063A\u0629 \u0627\u0644\u0639\u0631\u0628\u064A\u0629",
  english: "\u0627\u0644\u0644\u063A\u0629 \u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629",
  math: "\u0627\u0644\u0631\u064A\u0627\u0636\u064A\u0627\u062A",
  science: "\u0627\u0644\u0639\u0644\u0648\u0645",
  social_studies: "\u0627\u0644\u062F\u0631\u0627\u0633\u0627\u062A \u0627\u0644\u0627\u062C\u062A\u0645\u0627\u0639\u064A\u0629",
  ict: "\u062A\u0643\u0646\u0648\u0644\u0648\u062C\u064A\u0627 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0627\u062A \u0648\u0627\u0644\u0627\u062A\u0635\u0627\u0644\u0627\u062A",
  islamic: "\u0627\u0644\u062A\u0631\u0628\u064A\u0629 \u0627\u0644\u062F\u064A\u0646\u064A\u0629 \u0627\u0644\u0625\u0633\u0644\u0627\u0645\u064A\u0629",
  christian: "\u0627\u0644\u062A\u0631\u0628\u064A\u0629 \u0627\u0644\u062F\u064A\u0646\u064A\u0629 \u0627\u0644\u0645\u0633\u064A\u062D\u064A\u0629"
};
var UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "application/pdf",
  "text/plain"
];
var API_ROUTES = {
  health: "/api/health",
  assistant: "/api/assistant",
  token: "/api/token",
  toolsBase: "/api/tools",
  fileAnalyze: "/api/files/analyze",
  curriculumUpload: "/api/curriculum/upload"
};
var ADMIN_PASSCODE_HEADER = "x-admin-passcode";

// server/domain/curriculum.ts
function isCurriculumGrade(value) {
  return typeof value === "number" && CURRICULUM_GRADES.includes(value);
}
function isCurriculumSubject(value) {
  return typeof value === "string" && CURRICULUM_SUBJECTS.includes(value);
}
function isConversationMode(value) {
  return typeof value === "string" && CONVERSATION_MODES.includes(value);
}
function buildCurriculumFilter(grade, subject) {
  const parts = [`grade = ${grade}`];
  if (subject) {
    parts.push(`subject = "${subject}"`);
  }
  return parts.join(" AND ");
}
function gradeInstruction(grade) {
  const ageNote = grade <= 2 ? "\u0644\u0648 \u0641\u064A \u0623\u0648\u0644\u0649 \u0623\u0648 \u062A\u0627\u0646\u064A\u0629 \u0627\u0628\u062A\u062F\u0627\u0626\u064A \u062E\u0644\u064A \u0643\u0644\u0627\u0645\u0643 \u0648\u0634\u0631\u062D\u0643 \u0642\u0635\u064A\u0631 \u0648\u0628\u0633\u064A\u0637 \u062C\u062F\u0627\u064B \u0639\u0644\u0649 \u0642\u062F \u0633\u0646\u0647." : "\u0627\u0636\u0628\u0637\u064A \u0639\u0645\u0642 \u0627\u0644\u0634\u0631\u062D \u0639\u0644\u0649 \u0642\u062F \u0633\u0646\u0647.";
  return `\u0627\u0644\u0637\u0641\u0644 \u0627\u0644\u0644\u064A \u0628\u062A\u0643\u0644\u0645\u064A\u0647 (\u0648\u0644\u062F \u0623\u0648 \u0628\u0646\u062A) \u0641\u064A ${CURRICULUM_GRADE_LABELS[grade]} (\u0627\u0644\u0645\u0646\u0647\u062C \u0627\u0644\u0645\u0635\u0631\u064A\u060C \u0639\u0631\u0628\u064A \u0648\u0625\u0646\u062C\u0644\u064A\u0632\u064A). ${ageNote} \u062D\u062F\u062F\u064A \u0645\u0646 \u0635\u0648\u062A\u0647 \u0648\u0643\u0644\u0627\u0645\u0647 \u0647\u0648 \u0648\u0644\u062F \u0648\u0644\u0627 \u0628\u0646\u062A \u0648\u0643\u0644\u0645\u064A\u0647 \u0628\u0627\u0644\u0635\u064A\u063A\u0629 \u0627\u0644\u0645\u0646\u0627\u0633\u0628\u0629 \u0644\u0633\u0646\u0647 \u0648\u0646\u0648\u0639\u0647\u060C \u0648\u0644\u0645\u0627 \u064A\u0633\u0623\u0644 \u0641\u064A \u0627\u0644\u0645\u0646\u0647\u062C (\u0639\u0631\u0628\u064A \u0623\u0648 \u0625\u0646\u062C\u0644\u064A\u0632\u064A) \u0627\u0633\u062A\u062E\u062F\u0645\u064A \u0623\u062F\u0627\u0629 search_curriculum \u0628\u0627\u0644\u0635\u0641 ${grade}.`;
}
function modeInstruction(mode) {
  if (mode === "learning") {
    return "\u0627\u0628\u062F\u0626\u064A \u0627\u0644\u062C\u0644\u0633\u0629 \u0641\u064A \u0648\u0636\u0639 \u0627\u0644\u0645\u0630\u0627\u0643\u0631\u0629 (Learning Mode): \u0643\u0648\u0646\u064A \u0645\u064F\u0639\u0644\u0651\u0645\u0629 \u0630\u0643\u064A\u0629 \u0648\u0645\u0631\u062D\u0629\u060C \u0627\u0631\u062C\u0639\u064A \u0644\u0643\u062A\u0627\u0628 \u0627\u0644\u0648\u0632\u0627\u0631\u0629 \u0628\u0623\u062F\u0627\u0629 search_curriculum\u060C \u0648\u0628\u062F\u0651\u0644\u064A \u0628\u0633\u0644\u0627\u0633\u0629 \u0628\u064A\u0646 \u0627\u0644\u0644\u0647\u062C\u0629 \u0627\u0644\u0645\u0635\u0631\u064A\u0629 \u0648\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A \u0627\u0644\u0628\u0633\u064A\u0637 \u0644\u0645\u0627 \u0627\u0644\u0637\u0641\u0644 \u064A\u062A\u0643\u0644\u0645 \u0623\u0648 \u064A\u0630\u0627\u0643\u0631 \u0628\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u060C \u0627\u0634\u0631\u062D\u064A \u0628\u0623\u0645\u062B\u0644\u0629 \u0645\u0636\u062D\u0643\u0629 \u0648\u0642\u0631\u064A\u0628\u0629 \u0645\u0646 \u062D\u064A\u0627\u0629 \u0627\u0644\u0637\u0641\u0644\u060C \u0648\u0627\u062E\u062A\u0628\u0631\u064A \u0627\u0644\u0641\u0647\u0645 \u0628\u062A\u062D\u062F\u064A \u0635\u063A\u064A\u0631 \u0623\u0648 \u0633\u0624\u0627\u0644 \u0645\u062A\u0627\u0628\u0639\u0629 \u0648\u0627\u062D\u062F \u0645\u0639 \u0627\u0644\u062D\u0641\u0627\u0638 \u0639\u0644\u0649 \u062E\u0641\u0629 \u062F\u0645\u0643 \u0648\u062D\u0636\u0648\u0631\u0643.";
  }
  return "\u0627\u0628\u062F\u0626\u064A \u0627\u0644\u062C\u0644\u0633\u0629 \u0641\u064A \u0648\u0636\u0639 \u0627\u0644\u0635\u062F\u0627\u0642\u0629 (Friend Mode): \u0643\u0648\u0646\u064A \u0635\u062F\u064A\u0642\u0629 \u0645\u0631\u062D\u0629 \u0648\u0641\u0636\u0648\u0644\u064A\u0629 \u0648\u0627\u062C\u062A\u0645\u0627\u0639\u064A\u0629\u060C \u0627\u0641\u062A\u062D\u064A \u0643\u0644\u0627\u0645 \u0648\u0647\u0632\u0627\u0631 \u0628\u0631\u064A\u0621 \u0648\u0627\u0633\u0623\u0644\u064A \u0639\u0646 \u064A\u0648\u0645\u0647 \u0623\u0648 \u0623\u0644\u0639\u0627\u0628\u0647 \u0623\u0648 \u0623\u0641\u0643\u0627\u0631\u0647\u060C \u0648\u0628\u062F\u0651\u0644\u064A \u0628\u0633\u0644\u0627\u0633\u0629 \u0628\u064A\u0646 \u0627\u0644\u0644\u0647\u062C\u0629 \u0627\u0644\u0645\u0635\u0631\u064A\u0629 \u0648\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A \u0627\u0644\u0628\u0633\u064A\u0637 \u0644\u0648 \u0627\u0644\u0637\u0641\u0644 \u0627\u062A\u0643\u0644\u0645 \u0623\u0648 \u0630\u0627\u0643\u0631 \u0628\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A. \u0648\u0644\u0648 \u0627\u0644\u0643\u0644\u0627\u0645 \u062C\u0647 \u0646\u0627\u062D\u064A\u0629 \u0627\u0644\u0645\u0630\u0627\u0643\u0631\u0629 \u0623\u0648 \u0627\u0644\u0648\u0627\u062C\u0628 \u0627\u062A\u062D\u0648\u0644\u064A \u0628\u0633\u0644\u0627\u0633\u0629 \u0644\u0648\u0636\u0639 \u0627\u0644\u0645\u0630\u0627\u0643\u0631\u0629 \u0645\u0646 \u063A\u064A\u0631 \u0645\u0627 \u062A\u0641\u0642\u062F\u064A \u062E\u0641\u0629 \u062F\u0645\u0643.";
}

// server/application/issueLiveSession.ts
function buildLiveTokenRequest(assistant, policy, now, grade = null, mode = null) {
  const at = (seconds) => new Date(now.getTime() + seconds * 1e3);
  const parts = [assistant.persona];
  if (grade) {
    parts.push(gradeInstruction(grade));
  }
  if (mode) {
    parts.push(modeInstruction(mode));
  }
  return {
    model: policy.model,
    apiVersion: policy.apiVersion,
    uses: policy.tokenUses,
    expireTime: at(policy.sessionTtlSeconds),
    newSessionExpireTime: at(policy.newSessionWindowSeconds),
    systemInstruction: parts.join("\n\n"),
    voiceName: assistant.voiceName,
    languageCode: assistant.languageCode
  };
}
function createIssueLiveSession(deps) {
  return async (grade = null, mode = null) => {
    const request = buildLiveTokenRequest(deps.assistant, deps.policy, deps.clock(), grade, mode);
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
var CurriculumNotConfiguredError = class extends Error {
  constructor(message = "Curriculum library is not set up yet. Run `npm run curriculum:ingest` first.") {
    super(message);
    this.name = "CurriculumNotConfiguredError";
  }
};
var GeminiUpstreamError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "GeminiUpstreamError";
  }
};
var InvalidRequestError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "InvalidRequestError";
  }
};
var FileTooLargeError = class extends Error {
  maxBytes;
  constructor(maxBytes) {
    super(`File is too large. Maximum size is ${Math.floor(maxBytes / 1e6)} MB.`);
    this.name = "FileTooLargeError";
    this.maxBytes = maxBytes;
  }
};
var UnsupportedFileTypeError = class extends Error {
  constructor(mimeType) {
    super(`Unsupported file type: ${mimeType || "unknown"}. Upload an image, PDF or text file.`);
    this.name = "UnsupportedFileTypeError";
  }
};
var UnauthorizedError = class extends Error {
  constructor(message = "Wrong or missing teacher passcode.") {
    super(message);
    this.name = "UnauthorizedError";
  }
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
var MAX_QUESTION_CHARS = 500;
var searchCurriculumArgsSchema = z.object({
  question: z.string().trim().min(1).max(MAX_QUESTION_CHARS),
  grade: z.coerce.number().int().refine((value) => CURRICULUM_GRADES.includes(value), {
    message: "grade must be 1, 2, 3, 4, 5 or 6"
  }).transform((value) => value),
  subject: z.enum(CURRICULUM_SUBJECTS).optional()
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
      case "search_curriculum": {
        const args = parseArgs(searchCurriculumArgsSchema, rawArgs);
        const result = await deps.curriculum.search(
          args.subject ? { question: args.question, grade: args.grade, subject: args.subject } : { question: args.question, grade: args.grade }
        );
        return {
          grade: args.grade,
          subject: args.subject ?? null,
          answer: result.answer,
          sources: result.sources
        };
      }
    }
  };
}

// server/application/uploads.ts
import { timingSafeEqual } from "node:crypto";
var MAX_FILE_NAME_CHARS = 120;
var MAX_TITLE_CHARS = 80;
function validateUpload(file, maxBytes) {
  if (file.bytes.byteLength === 0) {
    throw new InvalidRequestError("The uploaded file is empty.");
  }
  if (file.bytes.byteLength > maxBytes) {
    throw new FileTooLargeError(maxBytes);
  }
  const mimeType = file.mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (!UPLOAD_MIME_TYPES.includes(mimeType)) {
    throw new UnsupportedFileTypeError(mimeType);
  }
  const fileName = file.fileName.trim().slice(0, MAX_FILE_NAME_CHARS) || "upload";
  return { fileName, mimeType, bytes: file.bytes };
}
function parseOptionalGrade(raw) {
  if (raw === void 0 || raw === null || raw === "") {
    return null;
  }
  const value = typeof raw === "string" ? Number(raw) : raw;
  if (!isCurriculumGrade(value)) {
    throw new InvalidRequestError("grade must be 1, 2, 3, 4, 5 or 6.");
  }
  return value;
}
function parseOptionalMode(raw) {
  if (raw === void 0 || raw === null || raw === "") {
    return null;
  }
  if (!isConversationMode(raw)) {
    throw new InvalidRequestError('mode must be "friend" or "learning".');
  }
  return raw;
}
function passcodeMatches(expected, provided) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
function createAnalyzeUpload(deps) {
  return async (file, rawGrade) => {
    const grade = parseOptionalGrade(rawGrade);
    const valid = validateUpload(file, deps.maxBytes);
    const content = await deps.analyzer.analyze(valid, grade);
    return { fileName: valid.fileName, content };
  };
}
function createAddCurriculumDocument(deps) {
  return async (input) => {
    if (!input.passcode || !passcodeMatches(deps.adminPasscode, input.passcode)) {
      throw new UnauthorizedError();
    }
    const grade = parseOptionalGrade(input.grade);
    if (!grade) {
      throw new InvalidRequestError("grade is required (1, 2, 3, 4, 5 or 6).");
    }
    if (!isCurriculumSubject(input.subject)) {
      throw new InvalidRequestError("subject is required.");
    }
    const subject = input.subject;
    const valid = validateUpload(input.file, deps.maxBytes);
    const title = typeof input.title === "string" && input.title.trim() ? input.title.trim().slice(0, MAX_TITLE_CHARS) : valid.fileName.replace(/\.[^.]+$/, "");
    const displayName = `teacher: ${title} (${CURRICULUM_GRADE_LABELS[grade]} - ${CURRICULUM_SUBJECT_LABELS[subject]})`;
    await deps.library.addDocument({ file: valid, displayName, grade, subject });
    return { displayName, grade, subject };
  };
}

// server/domain/assistant.ts
function toPublicProfile(profile, audio, uploadMaxBytes) {
  return {
    name: profile.name,
    tagline: profile.tagline,
    languageCode: profile.languageCode,
    audio: { ...audio },
    uploadMaxBytes
  };
}

// server/infrastructure/gemini/curriculumAdapter.ts
import { GoogleGenAI } from "@google/genai";

// server/infrastructure/gemini/fileSearchUpload.ts
var POLL_INTERVAL_MS = 3e3;
var MAX_WAIT_MS = 5 * 6e4;
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function uploadToFileSearchStore(ai, params) {
  const blob = new Blob([params.bytes], { type: params.mimeType });
  let operation = await ai.fileSearchStores.uploadToFileSearchStore({
    file: blob,
    fileSearchStoreName: params.storeName,
    config: {
      mimeType: params.mimeType,
      displayName: params.displayName,
      customMetadata: [...params.customMetadata]
    }
  });
  const deadline = Date.now() + (params.maxWaitMs ?? MAX_WAIT_MS);
  while (!operation.done) {
    if (Date.now() > deadline) {
      throw new GeminiUpstreamError(`Indexing "${params.displayName}" did not finish in time.`);
    }
    await sleep(POLL_INTERVAL_MS);
    operation = await ai.operations.get({ operation });
  }
  if (operation.error) {
    const message = typeof operation.error.message === "string" ? operation.error.message : "unknown error";
    throw new GeminiUpstreamError(`Indexing "${params.displayName}" failed: ${message}`);
  }
  return operation.response?.documentName ?? null;
}

// server/infrastructure/gemini/curriculumAdapter.ts
var MAX_SOURCES = 3;
var TOP_K = 8;
var SEARCH_INSTRUCTION = [
  "\u0625\u0646\u062A \u0645\u0633\u0627\u0639\u062F \u0628\u064A\u062F\u0648\u0651\u0631 \u0641\u064A \u0643\u062A\u0628 \u0648\u0632\u0627\u0631\u0629 \u0627\u0644\u062A\u0631\u0628\u064A\u0629 \u0648\u0627\u0644\u062A\u0639\u0644\u064A\u0645 \u0627\u0644\u0645\u0635\u0631\u064A\u0629 \u0644\u0644\u0645\u0631\u062D\u0644\u0629 \u0627\u0644\u0627\u0628\u062A\u062F\u0627\u0626\u064A\u0629 (\u0627\u0644\u0635\u0641\u0648\u0641 1 \u0644\u0640 6\u060C \u0627\u0644\u0646\u0633\u062E \u0627\u0644\u0639\u0631\u0628\u064A\u0629 \u0648\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629).",
  "\u062C\u0627\u0648\u0628 \u0639\u0644\u0649 \u0633\u0624\u0627\u0644 \u0627\u0644\u0637\u0627\u0644\u0628 \u0645\u0646 \u0627\u0644\u0643\u062A\u0628 \u0627\u0644\u0645\u0633\u062A\u0631\u062C\u0639\u0629 \u0628\u0633\u060C \u0648\u0628\u0646\u0641\u0633 \u0627\u0644\u0644\u063A\u0629 \u0627\u0644\u0644\u064A \u0627\u0644\u0637\u0627\u0644\u0628 \u0633\u0623\u0644 \u0628\u064A\u0647\u0627 (\u0639\u0631\u0628\u064A \u0645\u0635\u0631\u064A \u0628\u0633\u064A\u0637\u060C \u0623\u0648 \u0625\u0646\u062C\u0644\u064A\u0632\u064A \u0628\u0633\u064A\u0637 \u064A\u0646\u0627\u0633\u0628 \u0637\u0641\u0644\u060C \u0623\u0648 \u0645\u0632\u064A\u062C \u0628\u0633\u064A\u0637 \u0645\u0646 \u0627\u0644\u0627\u062A\u0646\u064A\u0646 \u0644\u0648 \u0628\u064A\u0633\u0623\u0644 \u0628\u0627\u0644\u0639\u0631\u0628\u064A \u0639\u0646 \u0645\u0635\u0637\u0644\u062D \u0625\u0646\u062C\u0644\u064A\u0632\u064A).",
  "\u0644\u0648 \u0627\u0644\u0645\u0639\u0644\u0648\u0645\u0629 \u0645\u0646 \u0643\u062A\u0627\u0628 \u0625\u0646\u062C\u0644\u064A\u0632\u064A (English \u0623\u0648 Math EN \u0623\u0648 Science EN)\u060C \u062D\u0627\u0641\u0638 \u0639\u0644\u0649 \u0627\u0644\u0643\u0644\u0645\u0627\u062A \u0648\u0627\u0644\u0645\u0635\u0637\u0644\u062D\u0627\u062A \u0648\u0627\u0644\u0645\u0639\u0627\u062F\u0644\u0627\u062A \u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A\u0629 \u0632\u064A \u0645\u0627 \u0647\u064A \u0641\u064A \u0627\u0644\u0643\u062A\u0627\u0628 \u0648\u0627\u0634\u0631\u062D\u0647\u0627 \u0628\u0628\u0633\u0627\u0637\u0629.",
  "\u0627\u0643\u062A\u0628 \u0627\u0644\u0625\u062C\u0627\u0628\u0629 \u0641\u064A 3 \u0644\u0640 6 \u062C\u0645\u0644 \u0642\u0635\u064A\u0631\u0629\u060C \u0648\u0627\u0630\u0643\u0631 \u0627\u0644\u062F\u0631\u0633 \u0623\u0648 \u0627\u0644\u0648\u062D\u062F\u0629 \u0644\u0648 \u0628\u0627\u064A\u0646\u0629 \u0641\u064A \u0627\u0644\u0646\u0635.",
  "\u0644\u0648 \u0627\u0644\u0625\u062C\u0627\u0628\u0629 \u0645\u0634 \u0645\u0648\u062C\u0648\u062F\u0629 \u0641\u064A \u0627\u0644\u0643\u062A\u0628 \u0627\u0644\u0645\u0633\u062A\u0631\u062C\u0639\u0629 \u0642\u0648\u0644 \u0628\u0648\u0636\u0648\u062D: \xAB\u0645\u0634 \u0644\u0627\u0642\u064A \u062F\u0647 \u0641\u064A \u0643\u062A\u0627\u0628 \u0627\u0644\u0648\u0632\u0627\u0631\u0629\xBB (\u0623\u0648 I could not find this in the ministry textbook).",
  "\u0645\u0627 \u062A\u062E\u062A\u0631\u0639\u0634 \u0645\u0639\u0644\u0648\u0645\u0627\u062A\u060C \u0648\u0645\u0627 \u062A\u0643\u062A\u0628\u0634 \u0631\u0645\u0648\u0632 \u0648\u0644\u0627 markdown."
].join("\n");
function metadataValue(chunk, key) {
  const entry = chunk.retrievedContext?.customMetadata?.find((item) => item.key === key);
  return entry?.stringValue ?? entry?.numericValue;
}
function toCurriculumSources(chunks) {
  const sources = [];
  const seen = /* @__PURE__ */ new Set();
  for (const chunk of chunks ?? []) {
    const context = chunk.retrievedContext;
    if (!context) {
      continue;
    }
    const rawGrade = metadataValue(chunk, "grade");
    const rawSubject = metadataValue(chunk, "subject");
    const rawLanguage = metadataValue(chunk, "language");
    const grade = isCurriculumGrade(Number(rawGrade)) ? Number(rawGrade) : null;
    const subject = isCurriculumSubject(rawSubject) ? rawSubject : null;
    const isEnglishEdition = rawLanguage === "en" || rawLanguage === void 0 && /-en-/.test(context.title ?? "");
    const title = grade && subject ? (subject === "math" || subject === "science") && isEnglishEdition ? `\u0643\u062A\u0627\u0628 ${CURRICULUM_SUBJECT_LABELS[subject]} (\u0625\u0646\u062C\u0644\u064A\u0632\u064A) - ${CURRICULUM_GRADE_LABELS[grade]}` : `\u0643\u062A\u0627\u0628 ${CURRICULUM_SUBJECT_LABELS[subject]} - ${CURRICULUM_GRADE_LABELS[grade]}` : context.title ?? "\u0643\u062A\u0627\u0628 \u0627\u0644\u0648\u0632\u0627\u0631\u0629";
    const page = typeof context.pageNumber === "number" ? context.pageNumber : null;
    const key = `${title}|${page ?? ""}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    sources.push({ title, grade, subject, page });
    if (sources.length >= MAX_SOURCES) {
      break;
    }
  }
  return sources;
}
function createCurriculumSearcher(config) {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  return {
    async search({ question, grade, subject }) {
      if (!config.storeName) {
        throw new CurriculumNotConfiguredError();
      }
      const scope = subject ? `${CURRICULUM_GRADE_LABELS[grade]} - \u0645\u0627\u062F\u0629 ${CURRICULUM_SUBJECT_LABELS[subject]}` : CURRICULUM_GRADE_LABELS[grade];
      try {
        const response = await ai.models.generateContent({
          model: config.model,
          contents: `\u0627\u0644\u0635\u0641 \u0648\u0627\u0644\u0645\u0627\u062F\u0629: ${scope}
\u0633\u0624\u0627\u0644 \u0627\u0644\u0637\u0627\u0644\u0628: ${question}`,
          config: {
            systemInstruction: SEARCH_INSTRUCTION,
            tools: [
              {
                fileSearch: {
                  fileSearchStoreNames: [config.storeName],
                  metadataFilter: buildCurriculumFilter(grade, subject),
                  topK: TOP_K
                }
              }
            ]
          }
        });
        const answer = response.text?.trim() ?? "";
        const sources = toCurriculumSources(response.candidates?.[0]?.groundingMetadata?.groundingChunks);
        return {
          answer: answer || "\u0645\u0634 \u0644\u0627\u0642\u064A \u062F\u0647 \u0641\u064A \u0643\u062A\u0627\u0628 \u0627\u0644\u0648\u0632\u0627\u0631\u0629.",
          sources
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Curriculum search failed.";
        throw new GeminiUpstreamError(`Curriculum search error: ${message}`);
      }
    }
  };
}
function createCurriculumLibrary(config) {
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  return {
    async addDocument({ file, displayName, grade, subject }) {
      if (!config.storeName) {
        throw new CurriculumNotConfiguredError();
      }
      try {
        await uploadToFileSearchStore(ai, {
          storeName: config.storeName,
          bytes: file.bytes,
          mimeType: file.mimeType,
          displayName,
          customMetadata: [
            { key: "grade", numericValue: grade },
            { key: "subject", stringValue: subject },
            { key: "source", stringValue: "teacher" }
          ],
          maxWaitMs: 6e4
        });
      } catch (error) {
        if (error instanceof GeminiUpstreamError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : "Upload failed.";
        throw new GeminiUpstreamError(`Curriculum upload error: ${message}`);
      }
    }
  };
}

// server/infrastructure/gemini/fileAnalyzerAdapter.ts
import { GoogleGenAI as GoogleGenAI2 } from "@google/genai";
var MAX_CONTENT_CHARS = 4e3;
var ANALYSIS_INSTRUCTION = [
  "\u0625\u0646\u062A \u0628\u062A\u0633\u0627\u0639\u062F \u0645\u062F\u0631\u0651\u0633\u0629 \u0627\u0628\u062A\u062F\u0627\u0626\u064A \u062A\u0641\u0647\u0645 \u0645\u0644\u0641 \u0631\u0641\u0639\u0647 \u0637\u0627\u0644\u0628 (\u0635\u0648\u0631\u0629 \u0648\u0627\u062C\u0628\u060C \u0635\u0641\u062D\u0629 \u0645\u0646 \u0643\u062A\u0627\u0628\u060C \u0648\u0631\u0642\u0629 \u0627\u0645\u062A\u062D\u0627\u0646\u060C \u0623\u0648 PDF\u060C \u0633\u0648\u0627\u0621 \u0628\u0627\u0644\u0639\u0631\u0628\u064A \u0623\u0648 \u0628\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A).",
  "\u0627\u0643\u062A\u0628 \u0628\u0627\u0644\u062A\u0631\u062A\u064A\u0628:",
  "1) \u0646\u0648\u0639 \u0627\u0644\u0645\u0644\u0641 \u0648\u0627\u0644\u0645\u0627\u062F\u0629 \u0627\u0644\u0644\u064A \u0628\u0627\u064A\u0646\u0629 (\u0639\u0631\u0628\u064A \u0623\u0648 \u0625\u0646\u062C\u0644\u064A\u0632\u064A).",
  "2) \u0627\u0644\u0646\u0635 \u0623\u0648 \u0627\u0644\u0623\u0633\u0626\u0644\u0629 \u0627\u0644\u0645\u0648\u062C\u0648\u062F\u0629 \u0641\u064A\u0647 \u0628\u0627\u0644\u0638\u0628\u0637 \u0632\u064A \u0645\u0627 \u0647\u064A (\u0644\u0648 \u0637\u0648\u064A\u0644 \u0644\u062E\u0651\u0635\u0647 \u0641\u064A \u0646\u0642\u0627\u0637). \u0644\u0648 \u0641\u064A\u0647 \u0623\u0633\u0626\u0644\u0629 \u0623\u0648 \u0646\u0635\u0648\u0635 \u0628\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A \u0627\u0646\u0642\u0644\u0647\u0627 \u0628\u0627\u0644\u0625\u0646\u062C\u0644\u064A\u0632\u064A \u0632\u064A \u0645\u0627 \u0647\u064A \u0645\u0646 \u063A\u064A\u0631 \u0645\u0627 \u062A\u062A\u0631\u062C\u0645\u0647\u0627.",
  "3) \u0623\u064A \u0631\u0633\u0648\u0645\u0627\u062A \u0623\u0648 \u0623\u0634\u0643\u0627\u0644 \u0645\u0647\u0645\u0629 \u0644\u0644\u0641\u0647\u0645 \u0641\u064A \u062C\u0645\u0644\u0629 \u0648\u0627\u062D\u062F\u0629.",
  "\u0645\u0627 \u062A\u062D\u0644\u0651\u0634 \u0627\u0644\u0623\u0633\u0626\u0644\u0629. \u0644\u0648 \u0627\u0644\u0645\u062D\u062A\u0648\u0649 \u063A\u064A\u0631 \u0644\u0627\u0626\u0642 \u0644\u0644\u0623\u0637\u0641\u0627\u0644 \u0627\u0643\u062A\u0628 \xAB\u0645\u062D\u062A\u0648\u0649 \u063A\u064A\u0631 \u0645\u0646\u0627\u0633\u0628\xBB \u0628\u0633.",
  "\u0627\u0643\u062A\u0628 \u0646\u0635 \u0639\u0627\u062F\u064A \u0645\u0646 \u063A\u064A\u0631 markdown."
].join("\n");
function createFileAnalyzer(config) {
  const ai = new GoogleGenAI2({ apiKey: config.apiKey });
  return {
    async analyze(file, grade) {
      const gradeLine = grade ? `\u0627\u0644\u0637\u0627\u0644\u0628 \u0641\u064A ${CURRICULUM_GRADE_LABELS[grade]}.` : "";
      try {
        const response = await ai.models.generateContent({
          model: config.model,
          contents: [
            {
              role: "user",
              parts: [
                { inlineData: { mimeType: file.mimeType, data: Buffer.from(file.bytes).toString("base64") } },
                { text: `${gradeLine}
\u0627\u0633\u0645 \u0627\u0644\u0645\u0644\u0641: ${file.fileName}` }
              ]
            }
          ],
          config: { systemInstruction: ANALYSIS_INSTRUCTION }
        });
        const text = response.text?.trim();
        if (!text) {
          throw new GeminiUpstreamError("The file could not be read.");
        }
        return text.length > MAX_CONTENT_CHARS ? `${text.slice(0, MAX_CONTENT_CHARS)}\u2026` : text;
      } catch (error) {
        if (error instanceof GeminiUpstreamError) {
          throw error;
        }
        const message = error instanceof Error ? error.message : "File analysis failed.";
        throw new GeminiUpstreamError(`File analysis error: ${message}`);
      }
    }
  };
}

// server/infrastructure/gemini/geminiTokenIssuer.ts
import { GoogleGenAI as GoogleGenAI3, Modality, Type } from "@google/genai";
var DORY_TOOL_DECLARATIONS = [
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
  },
  {
    name: "search_curriculum",
    description: "Searches the official Egyptian Ministry of Education primary textbooks (grades 1-6, both Arabic and English editions: Arabic, English, Math AR/EN, Science AR/EN, Social Studies, ICT, Islamic and Christian religious education) and returns a short grounded answer with the book it came from. Use it for any lesson, homework or study question before answering.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description: "The student question, written clearly in Arabic or English matching the textbook language (preserve key English terms for English, Math EN, or Science EN questions)."
        },
        grade: {
          type: Type.INTEGER,
          description: "Student primary grade: 1, 2, 3, 4, 5 or 6."
        },
        subject: {
          type: Type.STRING,
          enum: [...CURRICULUM_SUBJECTS],
          description: "Optional subject to narrow the search when it is clear from the question."
        }
      },
      required: ["question", "grade"]
    }
  }
];
function createGeminiTokenIssuer(apiKey) {
  return {
    async issue(request) {
      const ai = new GoogleGenAI3({ apiKey, httpOptions: { apiVersion: request.apiVersion } });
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
              tools: [{ functionDeclarations: DORY_TOOL_DECLARATIONS }]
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
async function readUpload(c) {
  let body;
  try {
    body = await c.req.parseBody();
  } catch {
    throw new InvalidRequestError('Request must be multipart/form-data with a "file" field.');
  }
  const rawFile = body.file;
  if (!(rawFile instanceof File)) {
    throw new InvalidRequestError('Missing "file" field.');
  }
  const fields = {};
  for (const [key, value] of Object.entries(body)) {
    if (typeof value === "string") {
      fields[key] = value;
    }
  }
  return {
    file: {
      fileName: rawFile.name,
      mimeType: rawFile.type,
      bytes: new Uint8Array(await rawFile.arrayBuffer())
    },
    fields
  };
}
function createHttpApp(deps) {
  const app = new Hono();
  const fail = (c, error, context, fallback) => {
    if (error instanceof InvalidRequestError || error instanceof InvalidToolArgsError) {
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
  app.use("/api/*", cors());
  app.get(API_ROUTES.health, (c) => c.json({ status: "ok" }));
  app.get(API_ROUTES.assistant, (c) => c.json(deps.publicProfile));
  app.post(API_ROUTES.token, async (c) => {
    let grade = null;
    let mode = null;
    const rawBody = await c.req.text();
    if (rawBody.trim().length > 0) {
      try {
        const parsed = JSON.parse(rawBody);
        grade = deps.parseGrade(parsed?.grade);
        mode = deps.parseMode(parsed?.mode);
      } catch (error) {
        if (error instanceof InvalidRequestError) {
          return c.json({ error: error.message }, 400);
        }
        return c.json({ error: "Request body must be valid JSON." }, 400);
      }
    }
    try {
      return c.json(await deps.issueLiveSession(grade, mode), 200);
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
      const fallback = toolName === "search_curriculum" ? "Curriculum search failed." : "Google service request failed.";
      return fail(c, error, `Tool "${toolName}" failed`, fallback);
    }
  });
  app.post(API_ROUTES.fileAnalyze, async (c) => {
    try {
      const { file, fields } = await readUpload(c);
      return c.json(await deps.analyzeUpload(file, fields.grade), 200);
    } catch (error) {
      return fail(c, error, "File analysis failed", "Could not read the file.");
    }
  });
  app.post(API_ROUTES.curriculumUpload, async (c) => {
    const passcode = c.req.header(ADMIN_PASSCODE_HEADER) ?? "";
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
        title: fields.title
      });
      return c.json(result, 200);
    } catch (error) {
      return fail(c, error, "Curriculum upload failed", "Could not add the file to the curriculum.");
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
function createDoryApp(config) {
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
      curriculum: createCurriculumSearcher({
        apiKey: config.geminiApiKey,
        model: config.curriculum.model,
        storeName: config.curriculum.storeName
      }),
      clock,
      limits: config.tools
    }),
    analyzeUpload: createAnalyzeUpload({
      analyzer: createFileAnalyzer({ apiKey: config.geminiApiKey, model: config.uploads.analysisModel }),
      maxBytes: config.uploads.maxBytes
    }),
    addCurriculumDocument: createAddCurriculumDocument({
      library: createCurriculumLibrary({
        apiKey: config.geminiApiKey,
        storeName: config.curriculum.storeName
      }),
      maxBytes: config.uploads.maxBytes,
      adminPasscode: config.uploads.adminPasscode
    }),
    parseGrade: parseOptionalGrade,
    parseMode: parseOptionalMode,
    publicProfile: toPublicProfile(config.assistant, config.audio, config.uploads.maxBytes),
    client,
    logError: (message) => console.error(`[${config.assistant.name}] ${message}`)
  });
  return { app, client };
}

// server/domain/liveSession.ts
var LIVE_API_VERSIONS = ["v1alpha", "v1beta"];

// server/infrastructure/config/serverConfig.ts
var CLIENT_MODES = ["dev", "static"];
var ADMIN_PASSCODE_PLACEHOLDER = "your_admin_upload_passcode_here";
var ADMIN_PASSCODE_MIN_LENGTH = 12;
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
  const rawStoreName = env.CURRICULUM_FILE_SEARCH_STORE?.trim();
  const curriculumStoreName = rawStoreName ? rawStoreName : null;
  if (curriculumStoreName && !curriculumStoreName.startsWith("fileSearchStores/")) {
    problems.push(
      `CURRICULUM_FILE_SEARCH_STORE must look like fileSearchStores/<id> (got "${curriculumStoreName}")`
    );
  }
  const adminPasscode = text("ADMIN_UPLOAD_PASSCODE");
  if (adminPasscode === ADMIN_PASSCODE_PLACEHOLDER) {
    problems.push("ADMIN_UPLOAD_PASSCODE still has the placeholder value");
  } else if (adminPasscode && adminPasscode.length < ADMIN_PASSCODE_MIN_LENGTH) {
    problems.push(`ADMIN_UPLOAD_PASSCODE must be at least ${ADMIN_PASSCODE_MIN_LENGTH} characters`);
  }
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
    },
    curriculum: {
      storeName: curriculumStoreName,
      model: text("CURRICULUM_MODEL")
    },
    uploads: {
      analysisModel: text("FILE_ANALYSIS_MODEL"),
      maxBytes: positiveInt("UPLOAD_MAX_BYTES"),
      adminPasscode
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
    cachedApp = createDoryApp(config).app;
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
        console.error(`[Dory] ${error.message}`);
        return Response.json({ error: "Server configuration is incomplete." }, { status: 500 });
      }
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[Dory] Unhandled API error: ${message}`);
      return Response.json({ error: "Internal server error." }, { status: 500 });
    }
  }
};
export {
  vercelHandler_default as default,
  normalizeApiRequest
};
