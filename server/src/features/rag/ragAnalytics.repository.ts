import { and, eq, gte } from 'drizzle-orm';
import type { AIProviderType, RagFeedbackValue } from '@documind/shared';
import { db } from '../../core/db/index.js';
import { chatMessages, chatSessions, ragQueryLogs } from '../../core/db/schema.js';

export interface RecordRagQueryLogInput {
  userId: string;
  sessionId: string | null;
  messageId: string;
  provider: AIProviderType;
  retrievalMs: number;
  firstTokenMs: number;
  totalMs: number;
  retrievedChunks: number;
  citedChunks: number;
  avgSimilarity: number;
  isRefusal: boolean;
}

export interface RagQueryLogRow {
  provider: AIProviderType;
  retrievalMs: number;
  firstTokenMs: number;
  totalMs: number;
  retrievedChunks: number;
  citedChunks: number;
  avgSimilarity: number;
  isRefusal: boolean;
  feedback: RagFeedbackValue;
  createdAt: Date;
}

export interface IRagAnalyticsRepository {
  recordQueryLog(input: RecordRagQueryLogInput): Promise<void>;
  setMessageFeedback(
    userId: string,
    messageId: string,
    feedback: RagFeedbackValue
  ): Promise<boolean>;
  getQueryLogsSince(userId: string, since: Date): Promise<RagQueryLogRow[]>;
}

/**
 * Drizzle PostgreSQL repository for RAG query telemetry and message feedback.
 * All reads and mutations enforce strict userId ownership isolation.
 */
export class DrizzleRagAnalyticsRepository implements IRagAnalyticsRepository {
  constructor(private readonly database = db) {}

  async recordQueryLog(input: RecordRagQueryLogInput): Promise<void> {
    await this.database
      .insert(ragQueryLogs)
      .values({
        userId: input.userId,
        sessionId: input.sessionId,
        messageId: input.messageId,
        provider: input.provider,
        retrievalMs: input.retrievalMs,
        firstTokenMs: input.firstTokenMs,
        totalMs: input.totalMs,
        retrievedChunks: input.retrievedChunks,
        citedChunks: input.citedChunks,
        avgSimilarity: input.avgSimilarity,
        isRefusal: input.isRefusal,
      })
      .onConflictDoNothing({ target: ragQueryLogs.messageId });
  }

  async setMessageFeedback(
    userId: string,
    messageId: string,
    feedback: RagFeedbackValue
  ): Promise<boolean> {
    const updated = await this.database
      .update(ragQueryLogs)
      .set({ feedback })
      .where(and(eq(ragQueryLogs.messageId, messageId), eq(ragQueryLogs.userId, userId)))
      .returning({ id: ragQueryLogs.id });

    if (updated.length > 0) {
      return true;
    }

    // Legacy assistant messages created before telemetry instrumentation have no rag_query_logs row yet.
    const [ownedAssistantMessage] = await this.database
      .select({
        id: chatMessages.id,
        sessionId: chatMessages.sessionId,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .innerJoin(chatSessions, eq(chatMessages.sessionId, chatSessions.id))
      .where(
        and(
          eq(chatMessages.id, messageId),
          eq(chatSessions.userId, userId),
          eq(chatMessages.role, 'assistant')
        )
      )
      .limit(1);

    if (!ownedAssistantMessage) {
      return false;
    }

    await this.database
      .insert(ragQueryLogs)
      .values({
        userId,
        sessionId: ownedAssistantMessage.sessionId,
        messageId: ownedAssistantMessage.id,
        provider: 'ollama',
        retrievalMs: 0,
        firstTokenMs: 0,
        totalMs: 0,
        retrievedChunks: 0,
        citedChunks: 0,
        avgSimilarity: 0,
        isRefusal: false,
        feedback,
        createdAt: ownedAssistantMessage.createdAt,
      })
      .onConflictDoUpdate({
        target: ragQueryLogs.messageId,
        set: { feedback },
      });

    return true;
  }

  async getQueryLogsSince(userId: string, since: Date): Promise<RagQueryLogRow[]> {
    const rows = await this.database
      .select({
        provider: ragQueryLogs.provider,
        retrievalMs: ragQueryLogs.retrievalMs,
        firstTokenMs: ragQueryLogs.firstTokenMs,
        totalMs: ragQueryLogs.totalMs,
        retrievedChunks: ragQueryLogs.retrievedChunks,
        citedChunks: ragQueryLogs.citedChunks,
        avgSimilarity: ragQueryLogs.avgSimilarity,
        isRefusal: ragQueryLogs.isRefusal,
        feedback: ragQueryLogs.feedback,
        createdAt: ragQueryLogs.createdAt,
      })
      .from(ragQueryLogs)
      .where(and(eq(ragQueryLogs.userId, userId), gte(ragQueryLogs.createdAt, since)));

    return rows.map((row) => ({
      ...row,
      feedback: row.feedback ?? null,
    }));
  }
}
