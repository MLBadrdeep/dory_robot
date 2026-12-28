/**
 * HTTP contract shared by the server and the browser client.
 * Types only (plus route/name constants): no runtime side effects, no configuration values.
 */

export type LiveApiVersion = 'v1alpha' | 'v1beta';

export const TOOL_NAMES = [
  'get_unread_emails',
  'get_calendar_events',
  'get_youtube_analytics',
  'search_curriculum',
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

/** Primary grades covered by the official curriculum library. */
export const CURRICULUM_GRADES = [1, 2, 3, 4, 5, 6] as const;
export type CurriculumGrade = (typeof CURRICULUM_GRADES)[number];

/** Textbook edition languages supported by the official curriculum library. */
export const CURRICULUM_LANGUAGES = ['ar', 'en'] as const;
export type CurriculumLanguage = (typeof CURRICULUM_LANGUAGES)[number];

/** Intertwined conversation modes for Dory. */
export const CONVERSATION_MODES = ['friend', 'learning'] as const;
export type ConversationMode = (typeof CONVERSATION_MODES)[number];

/** Stable subject keys stored as File Search metadata. */
export const CURRICULUM_SUBJECTS = [
  'arabic',
  'english',
  'math',
  'science',
  'social_studies',
  'ict',
  'islamic',
  'christian',
] as const;
export type CurriculumSubject = (typeof CURRICULUM_SUBJECTS)[number];

/** Arabic display labels for grades and subjects (UI + model prompts). */
export const CURRICULUM_GRADE_LABELS: Readonly<Record<CurriculumGrade, string>> = {
  1: 'الصف الأول الابتدائي',
  2: 'الصف الثاني الابتدائي',
  3: 'الصف الثالث الابتدائي',
  4: 'الصف الرابع الابتدائي',
  5: 'الصف الخامس الابتدائي',
  6: 'الصف السادس الابتدائي',
};

export const CURRICULUM_SUBJECT_LABELS: Readonly<Record<CurriculumSubject, string>> = {
  arabic: 'اللغة العربية',
  english: 'اللغة الإنجليزية',
  math: 'الرياضيات',
  science: 'العلوم',
  social_studies: 'الدراسات الاجتماعية',
  ict: 'تكنولوجيا المعلومات والاتصالات',
  islamic: 'التربية الدينية الإسلامية',
  christian: 'التربية الدينية المسيحية',
};

/** MIME types accepted for student and teacher uploads. */
export const UPLOAD_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
  'text/plain',
] as const;

/** PCM audio format the live model expects (input) and produces (output). */
export interface AudioFormat {
  readonly inputSampleRate: number;
  readonly outputSampleRate: number;
}

/** GET /api/assistant: the assistant as the browser sees it (no persona, no secrets). */
export interface PublicAssistantProfile {
  readonly name: string;
  readonly tagline: string;
  readonly languageCode: string;
  readonly audio: AudioFormat;
  readonly uploadMaxBytes: number;
}

/** POST /api/token body (optional): the student's grade and starting mode adapt the session. */
export interface LiveSessionRequest {
  readonly grade?: CurriculumGrade;
  readonly mode?: ConversationMode;
}

/** POST /api/token: a short-lived credential to open one live session. */
export interface LiveSessionGrant {
  readonly token: string;
  readonly model: string;
  readonly apiVersion: LiveApiVersion;
  readonly expiresAt: string;
}

/** POST /api/files/analyze: what the student's uploaded file contains. */
export interface FileAnalysisResult {
  readonly fileName: string;
  readonly content: string;
}

/** POST /api/curriculum/upload: the document added to the curriculum library. */
export interface CurriculumUploadResult {
  readonly displayName: string;
  readonly grade: CurriculumGrade;
  readonly subject: CurriculumSubject;
}

export const API_ROUTES = {
  health: '/api/health',
  assistant: '/api/assistant',
  token: '/api/token',
  toolsBase: '/api/tools',
  fileAnalyze: '/api/files/analyze',
  curriculumUpload: '/api/curriculum/upload',
} as const;

/** Header carrying the teacher/parent passcode for curriculum uploads. */
export const ADMIN_PASSCODE_HEADER = 'x-admin-passcode';
