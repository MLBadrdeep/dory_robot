import { describe, expect, it } from 'vitest';
import {
  DEVICE_ID_STORAGE_KEY,
  loadChildProfile,
  loadSocialConfig,
  mergeChildProfile,
  saveChildProfile,
  saveSocialConfig,
  toSocialSummary,
  type StorageLike,
} from './deviceProfile.ts';

function memoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('deviceProfile', () => {
  it('generates and persists a stable deviceId and child profile', () => {
    const store = memoryStorage();
    const first = loadChildProfile(3, store);
    expect(first.deviceId).toMatch(/^dev-/);
    expect(first.grade).toBe(3);

    const updated = mergeChildProfile(first, {
      name: 'آدم',
      gender: 'boy',
      grade: 4,
      likes: 'الفلك والقطط',
      favoriteGames: 'كرة قدم',
      friends: 'يوسف',
    });
    saveChildProfile(updated, store);

    const reloaded = loadChildProfile(null, store);
    expect(reloaded).toEqual(updated);
    expect(store.getItem(DEVICE_ID_STORAGE_KEY)).toBe(first.deviceId);
  });

  it('merges partial voice updates without wiping previously saved details', () => {
    const current = {
      deviceId: 'dev-1',
      name: 'ملك',
      gender: 'girl' as const,
      grade: 2 as const,
      likes: 'الرسم',
      favoriteGames: 'بازل',
      friends: 'سلمى',
    };

    const next = mergeChildProfile(current, { favoriteGames: 'ماينكرافت' });
    expect(next).toEqual({
      ...current,
      favoriteGames: 'ماينكرافت',
    });
  });

  it('builds a token-free social summary for POST /api/token', () => {
    const store = memoryStorage();
    const config = {
      facebookPageId: '123',
      facebookToken: 'EAASecretFbToken',
      facebookName: 'صفحة العائلة',
      instagramUserId: '456',
      instagramToken: 'EAASecretIgToken',
      instagramUsername: 'family_ig',
    };
    saveSocialConfig(config, store);
    const loaded = loadSocialConfig(store);
    const summary = toSocialSummary(loaded);

    expect(summary).toEqual({
      facebook: true,
      instagram: true,
      facebookName: 'صفحة العائلة',
      instagramUsername: 'family_ig',
    });
    expect(JSON.stringify(summary)).not.toContain('EAASecret');
  });
});
