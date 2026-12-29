import type {
  CurriculumAnswer,
  CurriculumGrade,
  CurriculumQuery,
  CurriculumSubject,
} from '../domain/curriculum.ts';
import type {
  RawCalendarEvent,
  RawEmail,
  RawYouTubeAnalytics,
} from '../domain/googleTools.ts';
import type {
  SocialCredentials,
  SocialLikeResult,
  SocialPostSummary,
  SocialPublishResult,
} from '../domain/social.ts';
import type {
  MediaKind,
  PlayableMedia,
  SocialPlatform,
  SocialVerifyResult,
} from '../../shared/apiContract.ts';
import type { LiveTokenRequest } from '../domain/liveSession.ts';

/** Driven port: something that can mint a short-lived live session token. */
export interface LiveTokenIssuer {
  issue(request: LiveTokenRequest): Promise<string>;
}

/** Driven port: current time (injected so expiry and date windows are testable). */
export type Clock = () => Date;

/** Driven port: reads unread messages from Gmail. */
export interface GmailReader {
  listUnread(maxResults: number): Promise<readonly RawEmail[]>;
}

/** Driven port: reads calendar events in a time window. */
export interface CalendarReader {
  listEvents(params: {
    readonly timeMin: string;
    readonly timeMax: string;
    readonly timeZone: string;
    readonly maxResults: number;
  }): Promise<readonly RawCalendarEvent[]>;
}

/** Driven port: reads YouTube channel analytics and top videos for a date range. */
export interface YouTubeAnalyticsReader {
  getAnalytics(params: {
    readonly startDate: string;
    readonly endDate: string;
    readonly topVideoLimit: number;
  }): Promise<RawYouTubeAnalytics>;
}

/** Driven port: answers questions grounded in the official curriculum books. */
export interface CurriculumSearcher {
  search(query: CurriculumQuery): Promise<CurriculumAnswer>;
}

/** A file uploaded by a student or teacher (already size/type-checked bytes). */
export interface UploadedFile {
  readonly fileName: string;
  readonly mimeType: string;
  readonly bytes: Uint8Array;
}

/** Driven port: reads an uploaded file (homework photo, book page, PDF) into plain text. */
export interface FileAnalyzer {
  analyze(file: UploadedFile, grade: CurriculumGrade | null): Promise<string>;
}

/** Driven port: adds a teacher-provided document to the curriculum library. */
export interface CurriculumLibrary {
  addDocument(params: {
    readonly file: UploadedFile;
    readonly displayName: string;
    readonly grade: CurriculumGrade;
    readonly subject: CurriculumSubject;
  }): Promise<void>;
}

/** Driven port: talks to Meta Graph API (Facebook Page & Instagram Professional). */
export interface SocialGateway {
  verify(creds?: SocialCredentials): Promise<SocialVerifyResult>;
  listPosts(
    params: { readonly platform: SocialPlatform; readonly limit: number },
    creds?: SocialCredentials,
  ): Promise<readonly SocialPostSummary[]>;
  createPost(
    params: {
      readonly platform: SocialPlatform;
      readonly message: string;
      readonly imageUrl?: string;
      readonly confirmed: boolean;
    },
    creds?: SocialCredentials,
  ): Promise<SocialPublishResult>;
  likePost(
    params: { readonly platform: SocialPlatform; readonly postId: string },
    creds?: SocialCredentials,
  ): Promise<SocialLikeResult>;
}

/** Driven port: finds playable Quran MP3s or kid-safe songs/videos from the internet. */
export interface MediaFinder {
  findMedia(params: {
    readonly kind: MediaKind;
    readonly query: string;
    readonly reciter?: string;
  }): Promise<PlayableMedia>;
}
