/** Raised when required configuration is missing or invalid. Lists every problem at once. */
export class ConfigError extends Error {
  readonly problems: readonly string[];

  constructor(problems: readonly string[]) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

/** Raised when the upstream live provider refuses to issue a token. */
export class TokenIssuerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TokenIssuerError';
  }
}

/** Raised when a caller invokes a tool name that is not registered. */
export class UnknownToolError extends Error {
  readonly toolName: string;

  constructor(toolName: string) {
    super(`Unknown tool: ${toolName}`);
    this.name = 'UnknownToolError';
    this.toolName = toolName;
  }
}

/** Raised when tool input arguments fail schema validation. */
export class InvalidToolArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidToolArgsError';
  }
}

/** Raised when Google OAuth refresh token has not been provisioned yet. */
export class GoogleAuthMissingError extends Error {
  constructor(
    message = 'Google OAuth refresh token is missing. Run `npm run auth:google` to authorize.',
  ) {
    super(message);
    this.name = 'GoogleAuthMissingError';
  }
}

/** Raised when an upstream Google API call fails. */
export class GoogleUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GoogleUpstreamError';
  }
}

/** Raised when the curriculum File Search store has not been created yet. */
export class CurriculumNotConfiguredError extends Error {
  constructor(
    message = 'Curriculum library is not set up yet. Run `npm run curriculum:ingest` first.',
  ) {
    super(message);
    this.name = 'CurriculumNotConfiguredError';
  }
}

/** Raised when an upstream Gemini call (curriculum search, file analysis, indexing) fails. */
export class GeminiUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeminiUpstreamError';
  }
}

/** Raised when a request body or upload fails validation. */
export class InvalidRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidRequestError';
  }
}

/** Raised when an uploaded file exceeds the configured size limit. */
export class FileTooLargeError extends Error {
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super(`File is too large. Maximum size is ${Math.floor(maxBytes / 1_000_000)} MB.`);
    this.name = 'FileTooLargeError';
    this.maxBytes = maxBytes;
  }
}

/** Raised when an uploaded file type is not supported. */
export class UnsupportedFileTypeError extends Error {
  constructor(mimeType: string) {
    super(`Unsupported file type: ${mimeType || 'unknown'}. Upload an image, PDF or text file.`);
    this.name = 'UnsupportedFileTypeError';
  }
}

/** Raised when the teacher/parent passcode is missing or wrong. */
export class UnauthorizedError extends Error {
  constructor(message = 'Wrong or missing teacher passcode.') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

/** Raised when Facebook or Instagram is not connected yet on this device or server. */
export class SocialNotConnectedError extends Error {
  constructor(
    message = 'Social account is not connected yet. Ask a parent to connect Facebook or Instagram from the Social button.',
  ) {
    super(message);
    this.name = 'SocialNotConnectedError';
  }
}

/** Raised when Meta Graph API (Facebook / Instagram) fails. */
export class SocialUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SocialUpstreamError';
  }
}
