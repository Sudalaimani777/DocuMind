import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /api/health', () => {
  it('returns 200 and status ok when postgres, pgvector, and redis are healthy', async () => {
    const app = createApp({
      healthDeps: {
        checkPostgres: async () => ({ ok: true, pgvector: true, latencyMs: 4 }),
        checkRedis: async () => ({ ok: true, latencyMs: 2 }),
      },
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      status: 'ok',
      services: {
        postgres: { status: 'ok', pgvector: true, latencyMs: 4 },
        redis: { status: 'ok', latencyMs: 2 },
      },
    });
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('returns 503 degraded when pgvector is missing or redis is down', async () => {
    const app = createApp({
      healthDeps: {
        checkPostgres: async () => ({ ok: true, pgvector: false, latencyMs: 5 }),
        checkRedis: async () => ({ ok: false, latencyMs: 2000 }),
      },
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
  });

  it('returns 503 down when both postgres and redis fail', async () => {
    const app = createApp({
      healthDeps: {
        checkPostgres: async () => ({ ok: false, pgvector: false, latencyMs: 2000 }),
        checkRedis: async () => ({ ok: false, latencyMs: 2000 }),
      },
    });

    const res = await request(app).get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body.status).toBe('down');
  });
});
