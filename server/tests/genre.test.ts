import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ACCESS_TOKEN_COOKIE, signAccessToken } from '../src/core/utils/jwt.js';
import {
  classifyDocumentGenre,
  GENRE_CLASSIFICATION_TIMEOUT_MS,
  normalizeGenreLabel,
} from '../src/features/processing/genre.classifier.js';
import { AuthService } from '../src/features/auth/auth.service.js';
import type { IUserRepository, UserRecord } from '../src/features/auth/user.repository.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';

function authCookie(): string {
  const token = signAccessToken({
    id: USER_ID,
    email: 'alice@example.com',
    name: 'Alice',
    organization: 'Acme Corp',
  });
  return `${ACCESS_TOKEN_COOKIE}=${token}`;
}

describe('AI Genre Classifier & Profile Media Security', () => {
  it('normalizes known genre labels and falls back to General on unknown output', () => {
    expect(normalizeGenreLabel('Technology')).toBe('Technology');
    expect(normalizeGenreLabel('  science  ')).toBe('Science');
    expect(normalizeGenreLabel('Unknown Category')).toBe('General');
  });

  it('classifies excerpt using LLMProvider and falls back to General on error', async () => {
    const genre = await classifyDocumentGenre({
      excerpt: 'Quarterly EBITDA revenue balance sheet and margin forecast.',
      llmProvider: {
        providerName: 'gemini',
        async streamCompletion(_prompt, onChunk) {
          await onChunk('Finance');
          return 'Finance';
        },
      },
    });
    expect(genre).toBe('Finance');

    const fallback = await classifyDocumentGenre({
      excerpt: 'Some document text',
      llmProvider: {
        providerName: 'ollama',
        async streamCompletion() {
          throw new Error('Ollama offline');
        },
      },
    });
    expect(fallback).toBe('General');
  });

  it('passes { disableThinking: true } as the 4th argument to llmProvider.streamCompletion', async () => {
    const streamCompletion = vi.fn(async (_prompt, onChunk) => {
      await onChunk('Technology');
      return 'Technology';
    });

    const genre = await classifyDocumentGenre({
      excerpt: 'Kubernetes cluster ingress controller and container runtime architecture.',
      llmProvider: {
        providerName: 'ollama',
        streamCompletion,
      },
    });

    expect(genre).toBe('Technology');
    expect(streamCompletion).toHaveBeenCalledTimes(1);
    expect(streamCompletion.mock.calls[0]?.[3]).toEqual({ disableThinking: true });
  });

  it('uses >= 25000ms timeout and logs a warning via console.warn when classification fails or times out', async () => {
    expect(GENRE_CLASSIFICATION_TIMEOUT_MS).toBeGreaterThanOrEqual(25000);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const err = new Error('Request aborted');
      const genre = await classifyDocumentGenre({
        excerpt: 'Some document excerpt for timeout test.',
        llmProvider: {
          providerName: 'ollama',
          async streamCompletion() {
            throw err;
          },
        },
      });

      expect(genre).toBe('General');
      expect(warnSpy).toHaveBeenCalledWith(
        '[GenreClassifier] Classification failed or timed out:',
        err
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  it('rejects spoofed or SVG files on POST /api/v1/auth/me/media and persists valid PNG', async () => {
    const baseUser: UserRecord = {
      id: USER_ID,
      name: 'Alice',
      organization: 'Acme Corp',
      email: 'alice@example.com',
      avatarUrl: null,
      coverUrl: null,
      passwordHash: 'hash',
      tokenVersion: 1,
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    };

    const userRepo: IUserRepository = {
      findByEmail: vi.fn(async () => baseUser),
      findById: vi.fn(async () => baseUser),
      create: vi.fn(async () => baseUser),
      incrementTokenVersion: vi.fn(async () => 2),
      updateProfileMedia: vi.fn(async (_id, data) => ({
        ...baseUser,
        ...data,
      })),
    };

    const authService = new AuthService(userRepo, {
      uploadImage: vi.fn(async (_buf, publicId) => ({
        publicId: `documind/profiles/${publicId}`,
        secureUrl: `https://res.cloudinary.com/demo/image/upload/${publicId}.png`,
        bytes: 128,
      })),
      deleteImage: vi.fn(async () => undefined),
    });

    const app = createApp({ authService });

    // Reject SVG payload
    const svgRes = await request(app)
      .post('/api/v1/auth/me/media')
      .set('Cookie', authCookie())
      .attach('avatar', Buffer.from('<svg></svg>'), {
        filename: 'xss.svg',
        contentType: 'image/svg+xml',
      });
    expect(svgRes.status).toBe(400);

    // Reject spoofed PNG magic bytes
    const spoofRes = await request(app)
      .post('/api/v1/auth/me/media')
      .set('Cookie', authCookie())
      .attach('avatar', Buffer.from('not a real png file'), {
        filename: 'fake.png',
        contentType: 'image/png',
      });
    expect(spoofRes.status).toBe(400);

    // Valid PNG magic bytes
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const okRes = await request(app)
      .post('/api/v1/auth/me/media')
      .set('Cookie', authCookie())
      .attach('avatar', validPng, {
        filename: 'avatar.png',
        contentType: 'image/png',
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.user.avatarUrl).toContain(`${USER_ID}-avatar.png`);
  });
});
