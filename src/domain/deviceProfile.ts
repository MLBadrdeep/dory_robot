/**
 * Pure per-device profile & social connection helpers + safe localStorage persistence.
 * No React or SDK imports.
 */
import {
  CHILD_GENDERS,
  CURRICULUM_GRADES,
  type ChildGender,
  type ChildProfile,
  type CurriculumGrade,
  type SocialConnectionSummary,
} from '../../shared/apiContract.ts';

export const DEVICE_ID_STORAGE_KEY = 'dory.deviceId';
export const PROFILE_STORAGE_KEY = 'dory.profile';
export const SOCIAL_STORAGE_KEY = 'dory.social';

export interface StoredSocialConfig {
  readonly facebookPageId: string;
  readonly facebookToken: string;
  readonly facebookName: string;
  readonly instagramUserId: string;
  readonly instagramToken: string;
  readonly instagramUsername: string;
}

export const EMPTY_SOCIAL_CONFIG: StoredSocialConfig = {
  facebookPageId: '',
  facebookToken: '',
  facebookName: '',
  instagramUserId: '',
  instagramToken: '',
  instagramUsername: '',
};

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  return globalThis.localStorage ?? null;
}

function generateDeviceId(): string {
  const randomUuid = globalThis.crypto?.randomUUID?.();
  if (randomUuid) {
    return `dev-${randomUuid}`;
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Returns the stable ID for this browser/device, creating it once on first visit. */
export function getOrCreateDeviceId(storage?: StorageLike | null): string {
  const store = getStorage(storage);
  const existing = store?.getItem(DEVICE_ID_STORAGE_KEY)?.trim();
  if (existing) {
    return existing;
  }
  const id = generateDeviceId();
  store?.setItem(DEVICE_ID_STORAGE_KEY, id);
  return id;
}

export function createEmptyProfile(deviceId: string, grade: CurriculumGrade | null = null): ChildProfile {
  return {
    deviceId,
    name: '',
    gender: null,
    grade,
    likes: '',
    favoriteGames: '',
    friends: '',
  };
}

const cleanText = (value: unknown, maxLen: number): string => {
  if (typeof value !== 'string') {
    return '';
  }
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
};

function parseGender(value: unknown): ChildGender | null {
  return typeof value === 'string' && (CHILD_GENDERS as readonly string[]).includes(value)
    ? (value as ChildGender)
    : null;
}

function parseGrade(value: unknown): CurriculumGrade | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = Number(value);
  return (CURRICULUM_GRADES as readonly number[]).includes(num) ? (num as CurriculumGrade) : null;
}

/** Merges a partial profile patch (e.g. from the `save_child_profile` voice tool) without wiping prior values. */
export function mergeChildProfile(
  current: ChildProfile,
  patch: Readonly<Record<string, unknown>>,
): ChildProfile {
  const nextName = 'name' in patch ? cleanText(patch.name, 40) : '';
  const nextGender = 'gender' in patch ? parseGender(patch.gender) : null;
  const nextGrade = 'grade' in patch ? parseGrade(patch.grade) : null;
  const nextLikes = 'likes' in patch ? cleanText(patch.likes, 160) : '';
  const nextGames = 'favoriteGames' in patch ? cleanText(patch.favoriteGames, 160) : '';
  const nextFriends = 'friends' in patch ? cleanText(patch.friends, 160) : '';

  return {
    deviceId: current.deviceId,
    name: nextName || current.name,
    gender: nextGender ?? current.gender,
    grade: nextGrade ?? current.grade,
    likes: nextLikes || current.likes,
    favoriteGames: nextGames || current.favoriteGames,
    friends: nextFriends || current.friends,
  };
}

export function loadChildProfile(
  fallbackGrade: CurriculumGrade | null = null,
  storage?: StorageLike | null,
): ChildProfile {
  const store = getStorage(storage);
  const deviceId = getOrCreateDeviceId(store);
  const base = createEmptyProfile(deviceId, fallbackGrade);
  const raw = store?.getItem(PROFILE_STORAGE_KEY);
  if (!raw) {
    return base;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return mergeChildProfile(base, parsed);
  } catch {
    return base;
  }
}

export function saveChildProfile(profile: ChildProfile, storage?: StorageLike | null): void {
  const store = getStorage(storage);
  store?.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
}

export function loadSocialConfig(storage?: StorageLike | null): StoredSocialConfig {
  const store = getStorage(storage);
  const raw = store?.getItem(SOCIAL_STORAGE_KEY);
  if (!raw) {
    return EMPTY_SOCIAL_CONFIG;
  }
  try {
    const p = JSON.parse(raw) as Record<string, unknown>;
    return {
      facebookPageId: cleanText(p.facebookPageId, 120),
      facebookToken: cleanText(p.facebookToken, 600),
      facebookName: cleanText(p.facebookName, 80),
      instagramUserId: cleanText(p.instagramUserId, 120),
      instagramToken: cleanText(p.instagramToken, 600),
      instagramUsername: cleanText(p.instagramUsername, 80),
    };
  } catch {
    return EMPTY_SOCIAL_CONFIG;
  }
}

export function saveSocialConfig(config: StoredSocialConfig, storage?: StorageLike | null): void {
  const store = getStorage(storage);
  store?.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(config));
}

/** Token-free summary safe to send to POST /api/token and into the system instruction. */
export function toSocialSummary(config: StoredSocialConfig): SocialConnectionSummary {
  const facebook = Boolean(config.facebookPageId && config.facebookToken);
  const instagram = Boolean(config.instagramUserId && config.instagramToken);
  return {
    facebook,
    instagram,
    ...(facebook && config.facebookName ? { facebookName: config.facebookName } : {}),
    ...(instagram && config.instagramUsername ? { instagramUsername: config.instagramUsername } : {}),
  };
}
