import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { ACCESS_TOKEN_COOKIE, signAccessToken } from '../src/core/utils/jwt.js';
import type { ISettingsRepository, StoredWorkspaceSettings } from '../src/features/settings/settings.repository.js';
import { DrizzleSettingsRepository } from '../src/features/settings/settings.repository.js';
import { SettingsService } from '../src/features/settings/settings.service.js';
import { db } from '../src/core/db/index.js';
import type { OcrLanguage } from '@documind/shared';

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

function makeInMemoryRepo(initial: StoredWorkspaceSettings | null = null): ISettingsRepository {
  let stored = initial;
  return {
    findByUserId: vi.fn(async () => stored),
    upsertForUser: vi.fn(async (userId, input) => {
      stored = {
        userId,
        activeAiProvider: input.activeAiProvider,
        chunkSize: input.chunkSize,
        chunkOverlap: input.chunkOverlap,
        ocrLanguage: input.ocrLanguage ?? stored?.ocrLanguage ?? 'eng',
        updatedAt: new Date('2026-11-27T12:00:00.000Z'),
      };
      return stored;
    }),
  };
}

describe('SettingsService & /api/v1/settings', () => {
  it('returns default settings when no row exists for user', async () => {
    const service = new SettingsService(makeInMemoryRepo(null));
    const result = await service.getForUser(USER_ID);
    expect(result.userId).toBe(USER_ID);
    expect(['ollama', 'gemini']).toContain(result.activeAiProvider);
    expect(result.chunkSize).toBe(600);
    expect(result.chunkOverlap).toBe(100);
    expect(result.ocrLanguage).toBe('eng');
  });

  it('persists updated settings and returns them via GET/PUT /api/v1/settings', async () => {
    const service = new SettingsService(makeInMemoryRepo(null));
    const app = createApp({ settingsService: service });

    const putRes = await request(app)
      .put('/api/v1/settings')
      .set('Cookie', authCookie())
      .send({ activeAiProvider: 'gemini', chunkSize: 1000, chunkOverlap: 200 });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data).toMatchObject({
      userId: USER_ID,
      activeAiProvider: 'gemini',
      chunkSize: 1000,
      chunkOverlap: 200,
      ocrLanguage: 'eng',
    });

    const getRes = await request(app).get('/api/v1/settings').set('Cookie', authCookie());
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.activeAiProvider).toBe('gemini');
    expect(getRes.body.data.ocrLanguage).toBe('eng');
  });

  it('updates ocrLanguage to tam and preserves it when omitted in subsequent PUT /api/v1/settings', async () => {
    const repo = makeInMemoryRepo(null);
    const service = new SettingsService(repo);
    const app = createApp({ settingsService: service });

    const updateTamRes = await request(app)
      .put('/api/v1/settings')
      .set('Cookie', authCookie())
      .send({
        activeAiProvider: 'ollama',
        chunkSize: 600,
        chunkOverlap: 100,
        ocrLanguage: 'tam',
      });

    expect(updateTamRes.status).toBe(200);
    expect(updateTamRes.body.data.ocrLanguage).toBe('tam');

    const omitOcrRes = await request(app)
      .put('/api/v1/settings')
      .set('Cookie', authCookie())
      .send({
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 120,
      });

    expect(omitOcrRes.status).toBe(200);
    expect(omitOcrRes.body.data).toMatchObject({
      activeAiProvider: 'gemini',
      chunkSize: 800,
      chunkOverlap: 120,
      ocrLanguage: 'tam',
    });

    const getRes = await request(app).get('/api/v1/settings').set('Cookie', authCookie());
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.ocrLanguage).toBe('tam');
  });

  it('rejects invalid chunkOverlap >= chunkSize with 400', async () => {
    const service = new SettingsService(makeInMemoryRepo(null));
    const app = createApp({ settingsService: service });

    const res = await request(app)
      .put('/api/v1/settings')
      .set('Cookie', authCookie())
      .send({ activeAiProvider: 'ollama', chunkSize: 500, chunkOverlap: 500 });

    expect(res.status).toBe(400);
  });

  it('returns connected latency and sanitizes secret errors on POST /api/v1/settings/test-connection', async () => {
    const service = new SettingsService(makeInMemoryRepo(null), {
      probeOllama: async () => undefined,
      probeGemini: async () => {
        throw new Error('Invalid GEMINI_API_KEY=AIzaSecret123');
      },
      probeCloudinary: async () => undefined,
    });
    const app = createApp({ settingsService: service });

    const okRes = await request(app)
      .post('/api/v1/settings/test-connection')
      .set('Cookie', authCookie())
      .send({ provider: 'ollama' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toMatchObject({
      provider: 'ollama',
      status: 'connected',
    });
    expect(typeof okRes.body.data.latencyMs).toBe('number');

    const errRes = await request(app)
      .post('/api/v1/settings/test-connection')
      .set('Cookie', authCookie())
      .send({ provider: 'gemini' });
    expect(errRes.status).toBe(200);
    expect(errRes.body.data.status).toBe('error');
    expect(errRes.body.data.message).not.toContain('AIzaSecret123');
  });

  it('DrizzleSettingsRepository normalizes unknown ocrLanguage to eng and omits it from conflict update when undefined', async () => {
    const repo = new DrizzleSettingsRepository();
    const updatedAt = new Date('2026-11-27T12:00:00.000Z');

    const limitMock = vi.fn(async () => [
      {
        userId: USER_ID,
        activeAiProvider: 'ollama',
        chunkSize: 600,
        chunkOverlap: 100,
        ocrLanguage: 'unknown_lang',
        updatedAt,
      },
    ]);
    const whereMock = vi.fn(() => ({ limit: limitMock }));
    const fromMock = vi.fn(() => ({ where: whereMock }));
    const selectSpy = vi.spyOn(db, 'select').mockReturnValue({ from: fromMock } as never);

    try {
      const found = await repo.findByUserId(USER_ID);
      expect(found?.ocrLanguage).toBe('eng');
    } finally {
      selectSpy.mockRestore();
    }

    let capturedValues: Record<string, unknown> | undefined;
    let capturedConflictSet: Record<string, unknown> | undefined;
    const returningMock = vi.fn(async () => [
      {
        userId: USER_ID,
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 100,
        ocrLanguage: 'tam',
        updatedAt,
      },
    ]);
    const onConflictDoUpdateMock = vi.fn((cfg: { set: Record<string, unknown> }) => {
      capturedConflictSet = cfg.set;
      return { returning: returningMock };
    });
    const valuesMock = vi.fn((vals: Record<string, unknown>) => {
      capturedValues = vals;
      return { onConflictDoUpdate: onConflictDoUpdateMock };
    });
    const insertSpy = vi.spyOn(db, 'insert').mockReturnValue({ values: valuesMock } as never);

    try {
      const preserved = await repo.upsertForUser(USER_ID, {
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 100,
      });
      expect(preserved.ocrLanguage).toBe('tam');
      expect(capturedValues?.ocrLanguage).toBe('eng');
      expect('ocrLanguage' in (capturedConflictSet ?? {})).toBe(false);

      await repo.upsertForUser(USER_ID, {
        activeAiProvider: 'gemini',
        chunkSize: 800,
        chunkOverlap: 100,
        ocrLanguage: 'invalid_code' as OcrLanguage,
      });
      expect(capturedValues?.ocrLanguage).toBe('eng');
      expect(capturedConflictSet?.ocrLanguage).toBe('eng');
    } finally {
      insertSpy.mockRestore();
    }
  });
});
