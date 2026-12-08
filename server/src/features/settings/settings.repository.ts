import { eq } from 'drizzle-orm';
import type { AIProviderType } from '@documind/shared';
import { db } from '../../core/db/index.js';
import { workspaceSettings } from '../../core/db/schema.js';

export interface StoredWorkspaceSettings {
  userId: string;
  activeAiProvider: AIProviderType;
  chunkSize: number;
  chunkOverlap: number;
  updatedAt: Date;
}

export interface ISettingsRepository {
  findByUserId(userId: string): Promise<StoredWorkspaceSettings | null>;
  upsertForUser(
    userId: string,
    input: {
      activeAiProvider: AIProviderType;
      chunkSize: number;
      chunkOverlap: number;
    }
  ): Promise<StoredWorkspaceSettings>;
}

function normalizeProvider(value: string): AIProviderType {
  return value === 'gemini' ? 'gemini' : 'ollama';
}

/**
 * Drizzle PostgreSQL repository for per-user workspace settings.
 */
export class DrizzleSettingsRepository implements ISettingsRepository {
  async findByUserId(userId: string): Promise<StoredWorkspaceSettings | null> {
    const [row] = await db
      .select()
      .from(workspaceSettings)
      .where(eq(workspaceSettings.userId, userId))
      .limit(1);

    if (!row) {
      return null;
    }

    return {
      userId: row.userId,
      activeAiProvider: normalizeProvider(row.activeAiProvider),
      chunkSize: row.chunkSize,
      chunkOverlap: row.chunkOverlap,
      updatedAt: row.updatedAt,
    };
  }

  async upsertForUser(
    userId: string,
    input: {
      activeAiProvider: AIProviderType;
      chunkSize: number;
      chunkOverlap: number;
    }
  ): Promise<StoredWorkspaceSettings> {
    const now = new Date();
    const [row] = await db
      .insert(workspaceSettings)
      .values({
        userId,
        activeAiProvider: input.activeAiProvider,
        chunkSize: input.chunkSize,
        chunkOverlap: input.chunkOverlap,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.userId,
        set: {
          activeAiProvider: input.activeAiProvider,
          chunkSize: input.chunkSize,
          chunkOverlap: input.chunkOverlap,
          updatedAt: now,
        },
      })
      .returning();

    return {
      userId: row.userId,
      activeAiProvider: normalizeProvider(row.activeAiProvider),
      chunkSize: row.chunkSize,
      chunkOverlap: row.chunkOverlap,
      updatedAt: row.updatedAt,
    };
  }
}
