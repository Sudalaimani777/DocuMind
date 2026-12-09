import type {
  RagAnalyticsDTO,
  RagAnalyticsDailyPointDTO,
  RagFeedbackValue,
} from '@documind/shared';
import { NotFoundError } from '../../core/errors/AppError.js';
import type {
  IRagAnalyticsRepository,
  RecordRagQueryLogInput,
} from './ragAnalytics.repository.js';

export type { RecordRagQueryLogInput };

const ANALYTICS_WINDOW_DAYS = 7;

function formatUtcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildDailyTrendWindow(now: Date): {
  since: Date;
  buckets: Map<string, RagAnalyticsDailyPointDTO>;
} {
  const endUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    0,
    0,
    0,
    0
  );
  const dayMs = 24 * 60 * 60 * 1000;
  const since = new Date(endUtcMidnight - (ANALYTICS_WINDOW_DAYS - 1) * dayMs);
  const buckets = new Map<string, RagAnalyticsDailyPointDTO>();

  for (let offset = 0; offset < ANALYTICS_WINDOW_DAYS; offset += 1) {
    const dateStr = formatUtcDate(new Date(since.getTime() + offset * dayMs));
    buckets.set(dateStr, {
      date: dateStr,
      queries: 0,
      grounded: 0,
      refusals: 0,
    });
  }

  return { since, buckets };
}

/**
 * Service encapsulating RAG query telemetry persistence, user feedback mutations,
 * and 7-day analytics aggregation.
 */
export class RagAnalyticsService {
  constructor(private readonly repository: IRagAnalyticsRepository) {}

  async recordQueryLog(input: RecordRagQueryLogInput): Promise<void> {
    await this.repository.recordQueryLog(input);
  }

  async setMessageFeedback(
    userId: string,
    messageId: string,
    feedback: RagFeedbackValue
  ): Promise<{ messageId: string; feedback: RagFeedbackValue }> {
    const updated = await this.repository.setMessageFeedback(userId, messageId, feedback);
    if (!updated) {
      throw new NotFoundError('Message not found.');
    }
    return { messageId, feedback };
  }

  async getAnalyticsForUser(
    userId: string,
    now: Date = new Date()
  ): Promise<RagAnalyticsDTO> {
    const { since, buckets } = buildDailyTrendWindow(now);
    const logs = await this.repository.getQueryLogsSince(userId, since);
    const totalQueries = logs.length;

    if (totalQueries === 0) {
      return {
        totalQueries: 0,
        groundedRatePercent: 0,
        refusalRatePercent: 0,
        avgSimilarityPercent: 0,
        avgFirstTokenMs: 0,
        avgTotalMs: 0,
        feedback: {
          up: 0,
          down: 0,
          satisfactionPercent: null,
        },
        providerBreakdown: {
          ollama: 0,
          gemini: 0,
        },
        dailyTrend: Array.from(buckets.values()),
      };
    }

    let groundedCount = 0;
    let refusalCount = 0;
    let sumSimilarity = 0;
    let sumFirstTokenMs = 0;
    let sumTotalMs = 0;
    let upCount = 0;
    let downCount = 0;
    let ollamaCount = 0;
    let geminiCount = 0;

    for (const log of logs) {
      if (log.isRefusal) {
        refusalCount += 1;
      } else {
        groundedCount += 1;
      }

      sumSimilarity += log.avgSimilarity;
      sumFirstTokenMs += log.firstTokenMs;
      sumTotalMs += log.totalMs;

      if (log.feedback === 'up') {
        upCount += 1;
      } else if (log.feedback === 'down') {
        downCount += 1;
      }

      if (log.provider === 'gemini') {
        geminiCount += 1;
      } else {
        ollamaCount += 1;
      }

      const dayKey = formatUtcDate(log.createdAt);
      const dayBucket = buckets.get(dayKey);
      if (dayBucket) {
        dayBucket.queries += 1;
        if (log.isRefusal) {
          dayBucket.refusals += 1;
        } else {
          dayBucket.grounded += 1;
        }
      }
    }

    const ratedCount = upCount + downCount;

    return {
      totalQueries,
      groundedRatePercent: Math.round((groundedCount / totalQueries) * 100),
      refusalRatePercent: Math.round((refusalCount / totalQueries) * 100),
      avgSimilarityPercent: Math.round((sumSimilarity / totalQueries) * 100),
      avgFirstTokenMs: Math.round(sumFirstTokenMs / totalQueries),
      avgTotalMs: Math.round(sumTotalMs / totalQueries),
      feedback: {
        up: upCount,
        down: downCount,
        satisfactionPercent: ratedCount === 0 ? null : Math.round((upCount / ratedCount) * 100),
      },
      providerBreakdown: {
        ollama: ollamaCount,
        gemini: geminiCount,
      },
      dailyTrend: Array.from(buckets.values()),
    };
  }
}
