import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import type { RagFeedbackValue } from '@documind/shared';
import { createApp } from '../src/app.js';
import { NotFoundError } from '../src/core/errors/AppError.js';
import { ACCESS_TOKEN_COOKIE, signAccessToken } from '../src/core/utils/jwt.js';
import {
  RagAnalyticsService,
  type RecordRagQueryLogInput,
} from '../src/features/rag/ragAnalytics.service.js';
import {
  DrizzleRagAnalyticsRepository,
  type IRagAnalyticsRepository,
  type RagQueryLogRow,
} from '../src/features/rag/ragAnalytics.repository.js';

function createMockRepo(): {
  repo: IRagAnalyticsRepository;
  recordQueryLog: ReturnType<typeof vi.fn>;
  setMessageFeedback: ReturnType<typeof vi.fn>;
  getQueryLogsSince: ReturnType<typeof vi.fn>;
} {
  const recordQueryLog = vi.fn().mockResolvedValue(undefined);
  const setMessageFeedback = vi.fn().mockResolvedValue(true);
  const getQueryLogsSince = vi.fn().mockResolvedValue([] as RagQueryLogRow[]);

  return {
    repo: {
      recordQueryLog,
      setMessageFeedback,
      getQueryLogsSince,
    },
    recordQueryLog,
    setMessageFeedback,
    getQueryLogsSince,
  };
}

describe('RagAnalyticsService', () => {
  let mock: ReturnType<typeof createMockRepo>;
  let service: RagAnalyticsService;

  beforeEach(() => {
    mock = createMockRepo();
    service = new RagAnalyticsService(mock.repo);
  });

  describe('recordQueryLog', () => {
    it('delegates telemetry payload to repository', async () => {
      const payload: RecordRagQueryLogInput = {
        userId: 'user-1',
        sessionId: 'session-1',
        messageId: 'msg-1',
        provider: 'ollama',
        retrievalMs: 42,
        firstTokenMs: 180,
        totalMs: 920,
        retrievedChunks: 5,
        citedChunks: 3,
        avgSimilarity: 0.84,
        isRefusal: false,
      };

      await service.recordQueryLog(payload);

      expect(mock.recordQueryLog).toHaveBeenCalledTimes(1);
      expect(mock.recordQueryLog).toHaveBeenCalledWith(payload);
    });
  });

  describe('getAnalyticsForUser', () => {
    it('returns zeroed metrics, null satisfactionPercent, and 7 zero-filled dailyTrend days for zero-query user', async () => {
      const now = new Date('2026-12-09T12:00:00.000Z');
      mock.getQueryLogsSince.mockResolvedValueOnce([]);

      const result = await service.getAnalyticsForUser('user-empty', now);

      expect(result.totalQueries).toBe(0);
      expect(result.groundedRatePercent).toBe(0);
      expect(result.refusalRatePercent).toBe(0);
      expect(result.avgSimilarityPercent).toBe(0);
      expect(result.avgFirstTokenMs).toBe(0);
      expect(result.avgTotalMs).toBe(0);
      expect(result.feedback).toEqual({
        up: 0,
        down: 0,
        satisfactionPercent: null,
      });
      expect(result.providerBreakdown).toEqual({
        ollama: 0,
        gemini: 0,
      });
      expect(result.dailyTrend).toHaveLength(7);
      expect(result.dailyTrend.map((d) => d.date)).toEqual([
        '2026-12-03',
        '2026-12-04',
        '2026-12-05',
        '2026-12-06',
        '2026-12-07',
        '2026-12-08',
        '2026-12-09',
      ]);
      for (const point of result.dailyTrend) {
        expect(point.queries).toBe(0);
        expect(point.grounded).toBe(0);
        expect(point.refusals).toBe(0);
      }
    });

    it('aggregates grounded rate, refusal rate, similarity, latency, feedback, provider split, and daily trend', async () => {
      const now = new Date('2026-12-09T15:00:00.000Z');
      const logs: RagQueryLogRow[] = [
        {
          provider: 'ollama',
          retrievalMs: 30,
          firstTokenMs: 100,
          totalMs: 500,
          retrievedChunks: 4,
          citedChunks: 2,
          avgSimilarity: 0.8,
          isRefusal: false,
          feedback: 'up',
          createdAt: new Date('2026-12-07T10:00:00.000Z'),
        },
        {
          provider: 'gemini',
          retrievalMs: 50,
          firstTokenMs: 200,
          totalMs: 900,
          retrievedChunks: 6,
          citedChunks: 3,
          avgSimilarity: 0.9,
          isRefusal: false,
          feedback: 'up',
          createdAt: new Date('2026-12-09T09:00:00.000Z'),
        },
        {
          provider: 'ollama',
          retrievalMs: 40,
          firstTokenMs: 300,
          totalMs: 700,
          retrievedChunks: 2,
          citedChunks: 0,
          avgSimilarity: 0.4,
          isRefusal: true,
          feedback: 'down',
          createdAt: new Date('2026-12-09T11:00:00.000Z'),
        },
        {
          provider: 'gemini',
          retrievalMs: 40,
          firstTokenMs: 200,
          totalMs: 1100,
          retrievedChunks: 5,
          citedChunks: 2,
          avgSimilarity: 0.7,
          isRefusal: false,
          feedback: null,
          createdAt: new Date('2026-12-09T14:00:00.000Z'),
        },
      ];
      mock.getQueryLogsSince.mockResolvedValueOnce(logs);

      const result = await service.getAnalyticsForUser('user-1', now);

      expect(result.totalQueries).toBe(4);
      expect(result.groundedRatePercent).toBe(75);
      expect(result.refusalRatePercent).toBe(25);
      expect(result.avgSimilarityPercent).toBe(70);
      expect(result.avgFirstTokenMs).toBe(200);
      expect(result.avgTotalMs).toBe(800);
      expect(result.feedback).toEqual({
        up: 2,
        down: 1,
        satisfactionPercent: 67,
      });
      expect(result.providerBreakdown).toEqual({
        ollama: 2,
        gemini: 2,
      });
      expect(result.dailyTrend).toHaveLength(7);

      const dec07 = result.dailyTrend.find((d) => d.date === '2026-12-07');
      expect(dec07).toEqual({ date: '2026-12-07', queries: 1, grounded: 1, refusals: 0 });

      const dec09 = result.dailyTrend.find((d) => d.date === '2026-12-09');
      expect(dec09).toEqual({ date: '2026-12-09', queries: 3, grounded: 2, refusals: 1 });
    });
  });

  describe('setMessageFeedback', () => {
    it('updates feedback for an owned message and returns messageId and feedback', async () => {
      mock.setMessageFeedback.mockResolvedValueOnce(true);

      const feedback: RagFeedbackValue = 'up';
      const res = await service.setMessageFeedback('user-1', 'msg-1', feedback);

      expect(mock.setMessageFeedback).toHaveBeenCalledWith('user-1', 'msg-1', 'up');
      expect(res).toEqual({ messageId: 'msg-1', feedback: 'up' });
    });

    it('supports clearing feedback with null', async () => {
      mock.setMessageFeedback.mockResolvedValueOnce(true);

      const res = await service.setMessageFeedback('user-1', 'msg-1', null);

      expect(mock.setMessageFeedback).toHaveBeenCalledWith('user-1', 'msg-1', null);
      expect(res).toEqual({ messageId: 'msg-1', feedback: null });
    });

    it('throws NotFoundError when message is missing or owned by another user', async () => {
      mock.setMessageFeedback.mockResolvedValueOnce(false);

      await expect(
        service.setMessageFeedback('user-b', 'msg-of-user-a', 'down')
      ).rejects.toThrow(NotFoundError);
    });
  });
});

describe('DrizzleRagAnalyticsRepository', () => {
  it('updates existing rag_query_logs row directly without querying chat_messages', async () => {
    const returning = vi.fn().mockResolvedValue([{ id: 'log-1' }]);
    const whereUpdate = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where: whereUpdate });
    const update = vi.fn().mockReturnValue({ set });
    const select = vi.fn();
    const insert = vi.fn();

    const repo = new DrizzleRagAnalyticsRepository({
      update,
      select,
      insert,
    } as never);

    const updated = await repo.setMessageFeedback('user-1', 'msg-1', 'up');

    expect(updated).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(select).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('verifies session ownership and upserts feedback for legacy assistant message without rag_query_logs row', async () => {
    const returning = vi.fn().mockResolvedValue([]);
    const whereUpdate = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where: whereUpdate });
    const update = vi.fn().mockReturnValue({ set });

    const createdAt = new Date('2026-12-01T10:00:00.000Z');
    const limit = vi.fn().mockResolvedValue([
      { id: 'legacy-msg-1', sessionId: 'session-1', createdAt },
    ]);
    const whereSelect = vi.fn().mockReturnValue({ limit });
    const innerJoin = vi.fn().mockReturnValue({ where: whereSelect });
    const from = vi.fn().mockReturnValue({ innerJoin });
    const select = vi.fn().mockReturnValue({ from });

    const onConflictDoUpdate = vi.fn().mockResolvedValue(undefined);
    const values = vi.fn().mockReturnValue({ onConflictDoUpdate });
    const insert = vi.fn().mockReturnValue({ values });

    const repo = new DrizzleRagAnalyticsRepository({
      update,
      select,
      insert,
    } as never);

    const updated = await repo.setMessageFeedback('user-1', 'legacy-msg-1', 'down');

    expect(updated).toBe(true);
    expect(select).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        sessionId: 'session-1',
        messageId: 'legacy-msg-1',
        feedback: 'down',
        createdAt,
      })
    );
    expect(onConflictDoUpdate).toHaveBeenCalledTimes(1);
  });

  it('returns false when message does not exist or belongs to another user', async () => {
    const returning = vi.fn().mockResolvedValue([]);
    const whereUpdate = vi.fn().mockReturnValue({ returning });
    const set = vi.fn().mockReturnValue({ where: whereUpdate });
    const update = vi.fn().mockReturnValue({ set });

    const limit = vi.fn().mockResolvedValue([]);
    const whereSelect = vi.fn().mockReturnValue({ limit });
    const innerJoin = vi.fn().mockReturnValue({ where: whereSelect });
    const from = vi.fn().mockReturnValue({ innerJoin });
    const select = vi.fn().mockReturnValue({ from });

    const insert = vi.fn();

    const repo = new DrizzleRagAnalyticsRepository({
      update,
      select,
      insert,
    } as never);

    const updated = await repo.setMessageFeedback('user-b', 'msg-of-user-a', 'up');

    expect(updated).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/v1/chat/messages/:id/feedback', () => {
  const USER_ID = '11111111-1111-4111-8111-111111111111';
  const MESSAGE_ID = '44444444-4444-4444-8444-444444444444';

  function authCookie(userId = USER_ID): string {
    const token = signAccessToken({
      id: userId,
      email: 'alice@example.com',
      name: 'Alice',
      organization: 'Acme Corp',
    });
    return `${ACCESS_TOKEN_COOKIE}=${token}`;
  }

  it('returns 401 when unauthenticated', async () => {
    const mock = createMockRepo();
    const service = new RagAnalyticsService(mock.repo);
    const app = createApp({ ragAnalyticsService: service });

    const res = await request(app)
      .patch(`/api/v1/chat/messages/${MESSAGE_ID}/feedback`)
      .send({ feedback: 'up' });

    expect(res.status).toBe(401);
  });

  it('returns 400 on invalid feedback value', async () => {
    const mock = createMockRepo();
    const service = new RagAnalyticsService(mock.repo);
    const app = createApp({ ragAnalyticsService: service });

    const res = await request(app)
      .patch(`/api/v1/chat/messages/${MESSAGE_ID}/feedback`)
      .set('Cookie', authCookie())
      .send({ feedback: 'invalid' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('updates feedback and returns 200 with { messageId, feedback }', async () => {
    const mock = createMockRepo();
    mock.setMessageFeedback.mockResolvedValueOnce(true);
    const service = new RagAnalyticsService(mock.repo);
    const app = createApp({ ragAnalyticsService: service });

    const res = await request(app)
      .patch(`/api/v1/chat/messages/${MESSAGE_ID}/feedback`)
      .set('Cookie', authCookie())
      .send({ feedback: 'up' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ messageId: MESSAGE_ID, feedback: 'up' });
    expect(mock.setMessageFeedback).toHaveBeenCalledWith(USER_ID, MESSAGE_ID, 'up');
  });

  it('returns 404 when message is not owned by the authenticated user', async () => {
    const mock = createMockRepo();
    mock.setMessageFeedback.mockResolvedValueOnce(false);
    const service = new RagAnalyticsService(mock.repo);
    const app = createApp({ ragAnalyticsService: service });

    const res = await request(app)
      .patch(`/api/v1/chat/messages/${MESSAGE_ID}/feedback`)
      .set('Cookie', authCookie())
      .send({ feedback: 'down' });

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
