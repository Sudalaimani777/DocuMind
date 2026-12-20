import { eq } from 'drizzle-orm';
import { ocrLanguageSchema, type AIProviderType, type OcrLanguage } from '@documind/shared';
import { db } from '../../core/db/index.js';
import { workspaceSettings } from '../../core/db/schema.js';

const DEFAULT_OCR_LANGUAGE: OcrLanguage = 'eng';

export interface StoredWorkspaceSettings {
  userId: string;
  activeAiProvider: AIProviderType;
  chunkSize: number;
  chunkOverlap: number;
  ocrLanguage: OcrLanguage;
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
      ocrLanguage?: OcrLanguage;
    }
  ): Promise<StoredWorkspaceSettings>;
}

function normalizeProvider(value: string): AIProviderType {
  return value === 'gemini' ? 'gemini' : 'ollama';
}

function normalizeOcrLanguage(value: string): OcrLanguage {
  const parsed = ocrLanguageSchema.safeParse(value);
  return parsed.success ? parsed.data : DEFAULT_OCR_LANGUAGE;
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
      ocrLanguage: normalizeOcrLanguage(row.ocrLanguage),
      updatedAt: row.updatedAt,
    };
  }

  async upsertForUser(
    userId: string,
    input: {
      activeAiProvider: AIProviderType;
      chunkSize: number;
      chunkOverlap: number;
      ocrLanguage?: OcrLanguage;
    }
  ): Promise<StoredWorkspaceSettings> {
    const now = new Date();
    const normalizedOcrLanguage =
      input.ocrLanguage !== undefined ? normalizeOcrLanguage(input.ocrLanguage) : undefined;
    const [row] = await db
      .insert(workspaceSettings)
      .values({
        userId,
        activeAiProvider: input.activeAiProvider,
        chunkSize: input.chunkSize,
        chunkOverlap: input.chunkOverlap,
        ocrLanguage: normalizedOcrLanguage ?? DEFAULT_OCR_LANGUAGE,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: workspaceSettings.userId,
        set: {
          activeAiProvider: input.activeAiProvider,
          chunkSize: input.chunkSize,
          chunkOverlap: input.chunkOverlap,
          ...(normalizedOcrLanguage !== undefined ? { ocrLanguage: normalizedOcrLanguage } : {}),
          updatedAt: now,
        },
      })
      .returning();

    return {
      userId: row.userId,
      activeAiProvider: normalizeProvider(row.activeAiProvider),
      chunkSize: row.chunkSize,
      chunkOverlap: row.chunkOverlap,
      ocrLanguage: normalizeOcrLanguage(row.ocrLanguage),
      updatedAt: row.updatedAt,
    };
  }
}
