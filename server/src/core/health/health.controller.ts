import type { Request, Response } from 'express';
import { sql } from 'drizzle-orm';
import { Redis } from 'ioredis';
import type { HealthDiagnosticsDTO, HealthServiceStatus } from '@documind/shared';
import { unifiedConfig } from '../config/unifiedConfig.js';
import { db } from '../db/index.js';
import { buildRedisOptions } from '../redis/index.js';

const HEALTH_PROBE_TIMEOUT_MS = 2000;

export interface HealthDependencies {
  checkPostgres?: () => Promise<{ ok: boolean; pgvector: boolean; latencyMs: number }>;
  checkRedis?: () => Promise<{ ok: boolean; latencyMs: number }>;
}

async function defaultCheckPostgres(): Promise<{ ok: boolean; pgvector: boolean; latencyMs: number }> {
  const start = Date.now();
  try {
    await Promise.race([
      db.execute(sql`SELECT 1`),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Postgres probe timeout')), HEALTH_PROBE_TIMEOUT_MS)
      ),
    ]);
    const extResult = await Promise.race([
      db.execute(sql`SELECT 1 FROM pg_extension WHERE extname = 'vector' LIMIT 1`),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('pgvector probe timeout')), HEALTH_PROBE_TIMEOUT_MS)
      ),
    ]);
    const rows = Array.isArray(extResult)
      ? extResult
      : ((extResult as { rows?: unknown[] }).rows ?? []);
    return {
      ok: true,
      pgvector: rows.length > 0,
      latencyMs: Math.max(0, Date.now() - start),
    };
  } catch {
    return {
      ok: false,
      pgvector: false,
      latencyMs: Math.max(0, Date.now() - start),
    };
  }
}

async function defaultCheckRedis(): Promise<{ ok: boolean; latencyMs: number }> {
  const start = Date.now();
  const client = new Redis(unifiedConfig.redis.url, {
    ...buildRedisOptions(),
    connectTimeout: HEALTH_PROBE_TIMEOUT_MS,
    lazyConnect: true,
  });

  try {
    await Promise.race([
      client.connect().then(() => client.ping()),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Redis probe timeout')), HEALTH_PROBE_TIMEOUT_MS)
      ),
    ]);
    return {
      ok: true,
      latencyMs: Math.max(0, Date.now() - start),
    };
  } catch {
    return {
      ok: false,
      latencyMs: Math.max(0, Date.now() - start),
    };
  } finally {
    client.disconnect();
  }
}

/**
 * Public sanitized diagnostics handler for GET /api/health.
 */
export function createHealthHandler(deps: HealthDependencies = {}) {
  const checkPostgres = deps.checkPostgres ?? defaultCheckPostgres;
  const checkRedis = deps.checkRedis ?? defaultCheckRedis;

  return async (_req: Request, res: Response): Promise<void> => {
    const [pgResult, redisResult] = await Promise.all([checkPostgres(), checkRedis()]);

    let status: HealthServiceStatus = 'ok';
    if (!pgResult.ok && !redisResult.ok) {
      status = 'down';
    } else if (!pgResult.ok || !pgResult.pgvector || !redisResult.ok) {
      status = 'degraded';
    }

    const payload: HealthDiagnosticsDTO = {
      status,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      services: {
        postgres: {
          status: pgResult.ok ? 'ok' : 'down',
          pgvector: pgResult.pgvector,
          latencyMs: pgResult.latencyMs,
        },
        redis: {
          status: redisResult.ok ? 'ok' : 'down',
          latencyMs: redisResult.latencyMs,
        },
      },
    };

    res.status(status === 'ok' ? 200 : 503).json(payload);
  };
}
