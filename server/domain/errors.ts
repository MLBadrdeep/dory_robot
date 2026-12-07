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
