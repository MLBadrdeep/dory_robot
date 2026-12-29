import { timingSafeEqual } from 'node:crypto';
import {
  CURRICULUM_GRADE_LABELS,
  CURRICULUM_SUBJECT_LABELS,
  isConversationMode,
  isCurriculumGrade,
  isCurriculumSubject,
  type ConversationMode,
  type CurriculumGrade,
  type CurriculumSubject,
} from '../domain/curriculum.ts';
import {
  FileTooLargeError,
  InvalidRequestError,
  UnauthorizedError,
  UnsupportedFileTypeError,
} from '../domain/errors.ts';
import {
  CHILD_GENDERS,
  UPLOAD_MIME_TYPES,
  type ChildGender,
  type ChildProfile,
  type SocialConnectionSummary,
} from '../../shared/apiContract.ts';
import type { CurriculumLibrary, FileAnalyzer, UploadedFile } from './ports.ts';

const MAX_FILE_NAME_CHARS = 120;
const MAX_TITLE_CHARS = 80;

/** Size and MIME checks shared by student and teacher uploads. */
export function validateUpload(file: UploadedFile, maxBytes: number): UploadedFile {
  if (file.bytes.byteLength === 0) {
    throw new InvalidRequestError('The uploaded file is empty.');
  }
  if (file.bytes.byteLength > maxBytes) {
    throw new FileTooLargeError(maxBytes);
  }
  const mimeType = file.mimeType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!(UPLOAD_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new UnsupportedFileTypeError(mimeType);
  }
  const fileName = file.fileName.trim().slice(0, MAX_FILE_NAME_CHARS) || 'upload';
  return { fileName, mimeType, bytes: file.bytes };
}

/** Parses an optional grade field coming from a form or JSON body. */
export function parseOptionalGrade(raw: unknown): CurriculumGrade | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  const value = typeof raw === 'string' ? Number(raw) : raw;
  if (!isCurriculumGrade(value)) {
    throw new InvalidRequestError('grade must be 1, 2, 3, 4, 5 or 6.');
  }
  return value;
}

/** Parses an optional conversation mode field (`friend` or `learning`). */
export function parseOptionalMode(raw: unknown): ConversationMode | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (!isConversationMode(raw)) {
    throw new InvalidRequestError('mode must be "friend" or "learning".');
  }
  return raw;
}

const cleanShortText = (raw: unknown, maxLen: number): string => {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
};

/** Parses and sanitizes an optional per-device child profile sent to POST /api/token. */
export function parseOptionalProfile(raw: unknown): Partial<ChildProfile> | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidRequestError('profile must be an object.');
  }
  const obj = raw as Record<string, unknown>;
  const gender =
    typeof obj.gender === 'string' && (CHILD_GENDERS as readonly string[]).includes(obj.gender)
      ? (obj.gender as ChildGender)
      : null;
  const grade = parseOptionalGrade(obj.grade);
  return {
    deviceId: cleanShortText(obj.deviceId, 80),
    name: cleanShortText(obj.name, 40),
    gender,
    grade,
    likes: cleanShortText(obj.likes, 160),
    favoriteGames: cleanShortText(obj.favoriteGames, 160),
    friends: cleanShortText(obj.friends, 160),
  };
}

/** Parses an optional token-free social status summary sent to POST /api/token. */
export function parseOptionalSocialSummary(raw: unknown): SocialConnectionSummary | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidRequestError('socialConnected must be an object.');
  }
  const obj = raw as Record<string, unknown>;
  const facebookName = cleanShortText(obj.facebookName, 80);
  const instagramUsername = cleanShortText(obj.instagramUsername, 80);
  return {
    facebook: Boolean(obj.facebook),
    instagram: Boolean(obj.instagram),
    ...(facebookName ? { facebookName } : {}),
    ...(instagramUsername ? { instagramUsername } : {}),
  };
}

function passcodeMatches(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface AnalyzeUploadDeps {
  readonly analyzer: FileAnalyzer;
  readonly maxBytes: number;
}

/** Use case: a student uploads homework or a book page; returns its text for the live session. */
export function createAnalyzeUpload(deps: AnalyzeUploadDeps) {
  return async (file: UploadedFile, rawGrade: unknown): Promise<{ fileName: string; content: string }> => {
    const grade = parseOptionalGrade(rawGrade);
    const valid = validateUpload(file, deps.maxBytes);
    const content = await deps.analyzer.analyze(valid, grade);
    return { fileName: valid.fileName, content };
  };
}

export interface AddCurriculumDocumentDeps {
  readonly library: CurriculumLibrary;
  readonly maxBytes: number;
  readonly adminPasscode: string;
}

export interface AddCurriculumDocumentInput {
  readonly passcode: string;
  readonly file: UploadedFile;
  readonly grade: unknown;
  readonly subject: unknown;
  readonly title: unknown;
}

/** Use case: a teacher/parent (with the passcode) adds a document to the curriculum library. */
export function createAddCurriculumDocument(deps: AddCurriculumDocumentDeps) {
  return async (
    input: AddCurriculumDocumentInput,
  ): Promise<{ displayName: string; grade: CurriculumGrade; subject: CurriculumSubject }> => {
    if (!input.passcode || !passcodeMatches(deps.adminPasscode, input.passcode)) {
      throw new UnauthorizedError();
    }
    const grade = parseOptionalGrade(input.grade);
    if (!grade) {
      throw new InvalidRequestError('grade is required (1, 2, 3, 4, 5 or 6).');
    }
    if (!isCurriculumSubject(input.subject)) {
      throw new InvalidRequestError('subject is required.');
    }
    const subject = input.subject;
    const valid = validateUpload(input.file, deps.maxBytes);
    const title =
      typeof input.title === 'string' && input.title.trim()
        ? input.title.trim().slice(0, MAX_TITLE_CHARS)
        : valid.fileName.replace(/\.[^.]+$/, '');
    const displayName = `teacher: ${title} (${CURRICULUM_GRADE_LABELS[grade]} - ${CURRICULUM_SUBJECT_LABELS[subject]})`;

    await deps.library.addDocument({ file: valid, displayName, grade, subject });
    return { displayName, grade, subject };
  };
}
