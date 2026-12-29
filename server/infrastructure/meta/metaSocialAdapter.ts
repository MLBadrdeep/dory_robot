/**
 * Driven adapter: Meta Graph API v22.0 for Facebook Pages & Instagram Professional accounts.
 * Supports verifying connections, listing recent posts, publishing posts (with mandatory
 * confirmation), and liking Facebook Page posts.
 */
import type { SocialGateway } from '../../application/ports.ts';
import {
  InvalidToolArgsError,
  SocialNotConnectedError,
  SocialUpstreamError,
} from '../../domain/errors.ts';
import {
  mergeSocialCredentials,
  type SocialCredentials,
  type SocialPostSummary,
} from '../../domain/social.ts';
import type { SocialVerifyResult } from '../../../shared/apiContract.ts';

const GRAPH_BASE = 'https://graph.facebook.com/v22.0';

interface GraphErrorBody {
  readonly error?: { readonly message?: string };
}

async function graphRequest<T>(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit = {},
): Promise<T> {
  const res = await fetchFn(url, init);
  const body = (await res.json().catch(() => ({}))) as T & GraphErrorBody;
  if (!res.ok) {
    throw new SocialUpstreamError(
      body.error?.message ?? `Meta Graph API returned HTTP ${res.status}.`,
    );
  }
  return body;
}

function formBody(fields: Record<string, string>): URLSearchParams {
  return new URLSearchParams(fields);
}

function requireFacebook(creds: SocialCredentials): { pageId: string; token: string } {
  if (!creds.facebookPageId || !creds.facebookAccessToken) {
    throw new SocialNotConnectedError(
      'Facebook Page is not connected yet. Connect it from the Social button (Page ID + Page Access Token).',
    );
  }
  return { pageId: creds.facebookPageId, token: creds.facebookAccessToken };
}

function requireInstagram(creds: SocialCredentials): { igUserId: string; token: string } {
  if (!creds.instagramUserId || !creds.instagramAccessToken) {
    throw new SocialNotConnectedError(
      'Instagram Professional account is not connected yet. Connect it from the Social button (IG User ID + Access Token).',
    );
  }
  return { igUserId: creds.instagramUserId, token: creds.instagramAccessToken };
}

export interface MetaSocialAdapterConfig {
  readonly defaults?: SocialCredentials;
  readonly fetchFn?: typeof fetch;
}

export function createMetaSocialAdapter(config: MetaSocialAdapterConfig = {}): SocialGateway {
  const fetchFn = config.fetchFn ?? fetch;

  return {
    async verify(creds): Promise<SocialVerifyResult> {
      const merged = mergeSocialCredentials(creds, config.defaults);
      let facebook = false;
      let facebookName: string | undefined;
      let instagram = false;
      let instagramUsername: string | undefined;

      if (merged.facebookPageId && merged.facebookAccessToken) {
        try {
          const url = `${GRAPH_BASE}/${encodeURIComponent(merged.facebookPageId)}?fields=id,name&access_token=${encodeURIComponent(merged.facebookAccessToken)}`;
          const data = await graphRequest<{ id?: string; name?: string }>(fetchFn, url);
          if (data.id) {
            facebook = true;
            facebookName = data.name;
          }
        } catch {
          facebook = false;
        }
      }

      if (merged.instagramUserId && merged.instagramAccessToken) {
        try {
          const url = `${GRAPH_BASE}/${encodeURIComponent(merged.instagramUserId)}?fields=id,username&access_token=${encodeURIComponent(merged.instagramAccessToken)}`;
          const data = await graphRequest<{ id?: string; username?: string }>(fetchFn, url);
          if (data.id) {
            instagram = true;
            instagramUsername = data.username;
          }
        } catch {
          instagram = false;
        }
      }

      return {
        facebook,
        instagram,
        ...(facebookName ? { facebookName } : {}),
        ...(instagramUsername ? { instagramUsername } : {}),
      };
    },

    async listPosts({ platform, limit }, creds): Promise<readonly SocialPostSummary[]> {
      const merged = mergeSocialCredentials(creds, config.defaults);
      const safeLimit = Math.min(Math.max(1, limit), 10);

      if (platform === 'facebook') {
        const { pageId, token } = requireFacebook(merged);
        const url = `${GRAPH_BASE}/${encodeURIComponent(pageId)}/posts?fields=id,message,created_time,permalink_url&limit=${safeLimit}&access_token=${encodeURIComponent(token)}`;
        const res = await graphRequest<{
          data?: { id: string; message?: string; created_time?: string; permalink_url?: string }[];
        }>(fetchFn, url);
        return (res.data ?? []).map((item) => ({
          id: item.id,
          platform: 'facebook' as const,
          text: item.message ?? '',
          createdAt: item.created_time ?? '',
          ...(item.permalink_url ? { permalink: item.permalink_url } : {}),
        }));
      }

      const { igUserId, token } = requireInstagram(merged);
      const url = `${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media?fields=id,caption,timestamp,permalink&limit=${safeLimit}&access_token=${encodeURIComponent(token)}`;
      const res = await graphRequest<{
        data?: { id: string; caption?: string; timestamp?: string; permalink?: string }[];
      }>(fetchFn, url);
      return (res.data ?? []).map((item) => ({
        id: item.id,
        platform: 'instagram' as const,
        text: item.caption ?? '',
        createdAt: item.timestamp ?? '',
        ...(item.permalink ? { permalink: item.permalink } : {}),
      }));
    },

    async createPost({ platform, message, imageUrl, confirmed }, creds) {
      if (!confirmed) {
        throw new InvalidToolArgsError(
          'Post publishing requires explicit user confirmation (confirmed: true) after reading the exact text aloud.',
        );
      }
      const trimmed = message.trim();
      if (!trimmed) {
        throw new InvalidToolArgsError('Post message cannot be empty.');
      }

      const merged = mergeSocialCredentials(creds, config.defaults);

      if (platform === 'facebook') {
        const { pageId, token } = requireFacebook(merged);
        if (imageUrl?.trim()) {
          const res = await graphRequest<{ id?: string; post_id?: string }>(
            fetchFn,
            `${GRAPH_BASE}/${encodeURIComponent(pageId)}/photos`,
            {
              method: 'POST',
              body: formBody({
                url: imageUrl.trim(),
                caption: trimmed,
                access_token: token,
              }),
            },
          );
          return { id: res.post_id ?? res.id ?? '', platform: 'facebook', message: trimmed };
        }
        const res = await graphRequest<{ id?: string }>(
          fetchFn,
          `${GRAPH_BASE}/${encodeURIComponent(pageId)}/feed`,
          {
            method: 'POST',
            body: formBody({
              message: trimmed,
              access_token: token,
            }),
          },
        );
        return { id: res.id ?? '', platform: 'facebook', message: trimmed };
      }

      const { igUserId, token } = requireInstagram(merged);
      const cleanImageUrl = imageUrl?.trim();
      if (!cleanImageUrl) {
        throw new InvalidToolArgsError(
          'Instagram posts require a public HTTPS imageUrl. Ask for an image link or publish to Facebook instead.',
        );
      }
      const container = await graphRequest<{ id?: string }>(
        fetchFn,
        `${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media`,
        {
          method: 'POST',
          body: formBody({
            image_url: cleanImageUrl,
            caption: trimmed,
            access_token: token,
          }),
        },
      );
      if (!container.id) {
        throw new SocialUpstreamError('Instagram did not return a media container ID.');
      }
      const published = await graphRequest<{ id?: string }>(
        fetchFn,
        `${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media_publish`,
        {
          method: 'POST',
          body: formBody({
            creation_id: container.id,
            access_token: token,
          }),
        },
      );
      return { id: published.id ?? container.id, platform: 'instagram', message: trimmed };
    },

    async likePost({ platform, postId }, creds) {
      if (platform === 'instagram') {
        throw new InvalidToolArgsError(
          'Meta official Instagram Graph API does not allow automated likes. Likes are supported on Facebook Page posts only.',
        );
      }
      const trimmedId = postId.trim();
      if (!trimmedId) {
        throw new InvalidToolArgsError('postId is required.');
      }
      const merged = mergeSocialCredentials(creds, config.defaults);
      const { token } = requireFacebook(merged);
      await graphRequest<{ success?: boolean }>(
        fetchFn,
        `${GRAPH_BASE}/${encodeURIComponent(trimmedId)}/likes`,
        {
          method: 'POST',
          body: formBody({ access_token: token }),
        },
      );
      return { ok: true, platform: 'facebook', postId: trimmedId };
    },
  };
}
