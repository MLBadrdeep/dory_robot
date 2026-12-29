import { describe, expect, it, vi } from 'vitest';
import { InvalidToolArgsError, SocialNotConnectedError } from '../../domain/errors.ts';
import { createMetaSocialAdapter } from './metaSocialAdapter.ts';

const CREDS = {
  facebookPageId: '111',
  facebookAccessToken: 'EAAFbToken',
  instagramUserId: '222',
  instagramAccessToken: 'EAAIgToken',
};

describe('createMetaSocialAdapter', () => {
  it('verifies Facebook and Instagram accounts', async () => {
    const fetchSpy = vi.fn(async (url: string) => {
      if (url.includes('/111?')) {
        return new Response(JSON.stringify({ id: '111', name: 'Dory Page' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: '222', username: 'dory_ig' }), { status: 200 });
    });
    const adapter = createMetaSocialAdapter({ fetchFn: fetchSpy as unknown as typeof fetch });

    await expect(adapter.verify(CREDS)).resolves.toEqual({
      facebook: true,
      instagram: true,
      facebookName: 'Dory Page',
      instagramUsername: 'dory_ig',
    });
  });

  it('lists recent Facebook posts', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [{ id: '111_9', message: 'أهلاً يا صحاب!', created_time: '2026-12-29T06:00:00Z' }],
        }),
        { status: 200 },
      ),
    );
    const adapter = createMetaSocialAdapter({ fetchFn: fetchSpy as unknown as typeof fetch });

    await expect(adapter.listPosts({ platform: 'facebook', limit: 3 }, CREDS)).resolves.toEqual([
      { id: '111_9', platform: 'facebook', text: 'أهلاً يا صحاب!', createdAt: '2026-12-29T06:00:00Z' },
    ]);
  });

  it('refuses to publish without explicit confirmation', async () => {
    const adapter = createMetaSocialAdapter({ fetchFn: vi.fn() as unknown as typeof fetch });

    await expect(
      adapter.createPost({ platform: 'facebook', message: 'Hi', confirmed: false }, CREDS),
    ).rejects.toBeInstanceOf(InvalidToolArgsError);
  });

  it('publishes confirmed Facebook text post and 2-step Instagram photo post', async () => {
    const calls: string[] = [];
    const fetchSpy = vi.fn(async (url: string) => {
      calls.push(url);
      if (url.endsWith('/111/feed')) {
        return new Response(JSON.stringify({ id: 'fb_post_1' }), { status: 200 });
      }
      if (url.endsWith('/222/media')) {
        return new Response(JSON.stringify({ id: 'ig_container_1' }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 'ig_media_1' }), { status: 200 });
    });
    const adapter = createMetaSocialAdapter({ fetchFn: fetchSpy as unknown as typeof fetch });

    await expect(
      adapter.createPost({ platform: 'facebook', message: 'يوم جميل!', confirmed: true }, CREDS),
    ).resolves.toEqual({ id: 'fb_post_1', platform: 'facebook', message: 'يوم جميل!' });

    await expect(
      adapter.createPost({ platform: 'instagram', message: 'بدون صورة', confirmed: true }, CREDS),
    ).rejects.toBeInstanceOf(InvalidToolArgsError);

    await expect(
      adapter.createPost(
        {
          platform: 'instagram',
          message: 'صورة جميلة!',
          imageUrl: 'https://example.com/photo.jpg',
          confirmed: true,
        },
        CREDS,
      ),
    ).resolves.toEqual({ id: 'ig_media_1', platform: 'instagram', message: 'صورة جميلة!' });
    expect(calls).toHaveLength(3);
  });

  it('likes Facebook posts and honestly rejects Instagram automated likes', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ success: true }), { status: 200 }));
    const adapter = createMetaSocialAdapter({ fetchFn: fetchSpy as unknown as typeof fetch });

    await expect(adapter.likePost({ platform: 'facebook', postId: '111_9' }, CREDS)).resolves.toEqual({
      ok: true,
      platform: 'facebook',
      postId: '111_9',
    });
    await expect(adapter.likePost({ platform: 'instagram', postId: '222_9' }, CREDS)).rejects.toBeInstanceOf(
      InvalidToolArgsError,
    );
  });

  it('throws SocialNotConnectedError when credentials are missing', async () => {
    const adapter = createMetaSocialAdapter({ fetchFn: vi.fn() as unknown as typeof fetch });

    await expect(adapter.listPosts({ platform: 'facebook', limit: 3 }, {})).rejects.toBeInstanceOf(
      SocialNotConnectedError,
    );
  });
});
