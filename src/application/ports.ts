import type {
  ChildProfile,
  ConversationMode,
  CurriculumGrade,
  CurriculumSubject,
  CurriculumUploadResult,
  FileAnalysisResult,
  LiveSessionGrant,
  PublicAssistantProfile,
  SocialConnectionSummary,
  SocialVerifyResult,
} from '../../shared/apiContract.ts';

export interface SocialHeaderCredentials {
  readonly facebookPageId?: string;
  readonly facebookToken?: string;
  readonly instagramUserId?: string;
  readonly instagramToken?: string;
}

export interface ToolCallInvocation {
  readonly id: string;
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export interface ToolCallResponse {
  readonly id: string;
  readonly name: string;
  readonly response: Readonly<Record<string, unknown>>;
}

/** Talks to our own server. */
export interface AssistantApi {
  getProfile(): Promise<PublicAssistantProfile>;
  createLiveSession(
    grade: CurriculumGrade | null,
    mode?: ConversationMode,
    profile?: Partial<ChildProfile>,
    socialConnected?: SocialConnectionSummary,
  ): Promise<LiveSessionGrant>;
  callTool(
    name: string,
    args: Readonly<Record<string, unknown>>,
    socialCreds?: SocialHeaderCredentials,
  ): Promise<unknown>;
  verifySocial(socialCreds: SocialHeaderCredentials): Promise<SocialVerifyResult>;
  analyzeFile(file: File, grade: CurriculumGrade | null): Promise<FileAnalysisResult>;
  uploadCurriculumFile(params: {
    readonly file: File;
    readonly grade: CurriculumGrade;
    readonly subject: CurriculumSubject;
    readonly title: string;
    readonly passcode: string;
  }): Promise<CurriculumUploadResult>;
}

export interface LiveConnectionHandlers {
  readonly onOpen: () => void;
  readonly onAudio: (base64Pcm: string) => void;
  readonly onToolCall: (calls: readonly ToolCallInvocation[]) => void;
  readonly onInterrupted: () => void;
  readonly onError: (message: string) => void;
  readonly onClose: (code: number, reason: string) => void;
}

/** An open full-duplex voice connection to the live model. */
export interface LiveConnection {
  sendAudio(base64Pcm: string, sampleRate: number): void;
  /** Adds text context (e.g. an uploaded file's content) to the live conversation. */
  sendText(text: string): void;
  sendToolResponses(responses: readonly ToolCallResponse[]): void;
  close(): void;
}

export interface LiveConnector {
  connect(grant: LiveSessionGrant, handlers: LiveConnectionHandlers): Promise<LiveConnection>;
}

/** Speaker side: plays the model's PCM audio. */
export interface AudioOutput {
  resume(): Promise<void>;
  enqueueBase64Pcm(base64: string): void;
  interrupt(): void;
  getOutputLevel(): number;
  setPitchFactor?(factor: number): void;
  close(): Promise<void>;
}

/** Microphone side: produces base64 PCM chunks at the requested rate. */
export interface AudioInput {
  start(): Promise<void>;
  stop(): Promise<void>;
  setMuted(muted: boolean): void;
}

export interface AudioOutputFactory {
  (sampleRate: number, onPlaybackStateChange: (playing: boolean) => void): AudioOutput;
}

export interface AudioInputFactory {
  (
    sampleRate: number,
    onChunk: (base64Pcm: string, rmsLevel: number, samples?: Float32Array) => void,
    onError: (error: Error) => void,
  ): AudioInput;
}

/** Everything the UI needs, wired once in main.tsx. */
export interface ClientDeps {
  readonly api: AssistantApi;
  readonly connector: LiveConnector;
  readonly createAudioOutput: AudioOutputFactory;
  readonly createAudioInput: AudioInputFactory;
}
