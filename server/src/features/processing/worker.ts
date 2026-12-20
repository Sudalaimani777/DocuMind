import { Worker, type Job } from 'bullmq';
import { eq } from 'drizzle-orm';
import type { CoordinatesDTO, DocumentGenre, WorkspaceSettingsDTO } from '@documind/shared';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';
import { db } from '../../core/db/index.js';
import { documentChunks, documents, processingJobs } from '../../core/db/schema.js';
import { buildRedisOptions } from '../../core/redis/index.js';
import { createAIProvider } from '../ai/ai.factory.js';
import type { AIProvider } from '../ai/ai.provider.js';
import { chunkDocumentContent } from '../chunking/chunker.service.js';
import { extractDocumentContent } from '../extractors/extractors.service.js';
import { extractScannedPdf } from '../extractors/ocr.extractor.js';
import { SettingsService } from '../settings/settings.service.js';
import { classifyDocumentGenre } from './genre.classifier.js';
import {
  DOCUMENT_PROCESSING_QUEUE,
  type DocumentProcessingJobData,
} from './queue.js';
import { sseService as defaultSseService, type SseService } from './sse.service.js';

export interface NewChunkRecord {
  chunkIndex: number;
  content: string;
  coordinates: CoordinatesDTO;
  embedding: number[];
  tokenCount: number;
}

export interface IIngestionRepository {
  updateJobState(
    jobId: string,
    update: {
      status: string;
      stage: string;
      progress: number;
      errorLog?: string | null;
      startedAt?: Date;
      completedAt?: Date;
    }
  ): Promise<void>;
  updateDocumentState(
    documentId: string,
    update: {
      status: string;
      chunkCount?: number;
      metadata?: Record<string, unknown>;
    }
  ): Promise<void>;
  replaceDocumentChunks(
    documentId: string,
    chunks: NewChunkRecord[],
    metadata: Record<string, unknown>,
    genre?: DocumentGenre
  ): Promise<void>;
}

/**
 * Drizzle PostgreSQL persistence layer for worker ingestion state and pgvector chunks.
 */
export class DrizzleIngestionRepository implements IIngestionRepository {
  async updateJobState(
    jobId: string,
    update: {
      status: string;
      stage: string;
      progress: number;
      errorLog?: string | null;
      startedAt?: Date;
      completedAt?: Date;
    }
  ): Promise<void> {
    await db
      .update(processingJobs)
      .set({
        status: update.status,
        stage: update.stage,
        progress: update.progress,
        ...(update.errorLog !== undefined ? { errorLog: update.errorLog } : {}),
        ...(update.startedAt !== undefined ? { startedAt: update.startedAt } : {}),
        ...(update.completedAt !== undefined ? { completedAt: update.completedAt } : {}),
      })
      .where(eq(processingJobs.id, jobId));
  }

  async updateDocumentState(
    documentId: string,
    update: {
      status: string;
      chunkCount?: number;
      metadata?: Record<string, unknown>;
    }
  ): Promise<void> {
    await db
      .update(documents)
      .set({
        status: update.status,
        updatedAt: new Date(),
        ...(update.chunkCount !== undefined ? { chunkCount: update.chunkCount } : {}),
        ...(update.metadata !== undefined ? { metadata: update.metadata } : {}),
      })
      .where(eq(documents.id, documentId));
  }

  async replaceDocumentChunks(
    documentId: string,
    chunks: NewChunkRecord[],
    metadata: Record<string, unknown>,
    genre?: DocumentGenre
  ): Promise<void> {
    await db.transaction(async (tx) => {
      await tx.delete(documentChunks).where(eq(documentChunks.documentId, documentId));

      if (chunks.length > 0) {
        await tx.insert(documentChunks).values(
          chunks.map((chunk) => ({
            documentId,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            coordinates: chunk.coordinates,
            embedding: chunk.embedding,
            tokenCount: chunk.tokenCount,
          }))
        );
      }

      await tx
        .update(documents)
        .set({
          status: 'completed',
          chunkCount: chunks.length,
          metadata,
          ...(genre ? { genre } : {}),
          updatedAt: new Date(),
        })
        .where(eq(documents.id, documentId));
    });
  }
}

export interface IngestionProcessorDeps {
  repository?: IIngestionRepository;
  aiProvider?: AIProvider;
  sseService?: SseService;
  downloadBuffer?: (url: string) => Promise<Buffer>;
  settingsService?: Pick<SettingsService, 'getForUser'>;
  ocrExtractor?: typeof extractScannedPdf;
  classifyGenre?: typeof classifyDocumentGenre;
}

async function defaultDownloadBuffer(url: string): Promise<Buffer> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to download source document (${response.status})`);
  }
  const arrayBuf = await response.arrayBuffer();
  return Buffer.from(arrayBuf);
}

export const EMBEDDING_WORKER_BATCH_SIZE = 128;

/**
 * Orchestrates the full asynchronous ingestion pipeline:
 * Download -> Extract (with OCR fallback for scanned PDFs) -> Chunk -> 768-dim Embed -> Persist Chunks -> Emit SSE.
 */
export class DocumentIngestionProcessor {
  private readonly repository: IIngestionRepository;
  private readonly aiProviderOverride?: AIProvider;
  private readonly sseService: SseService;
  private readonly downloadBuffer: (url: string) => Promise<Buffer>;
  private readonly settingsService: Pick<SettingsService, 'getForUser'>;
  private readonly ocrExtractor: typeof extractScannedPdf;
  private readonly classifyGenre: typeof classifyDocumentGenre;

  constructor(deps: IngestionProcessorDeps = {}) {
    this.repository = deps.repository ?? new DrizzleIngestionRepository();
    this.aiProviderOverride = deps.aiProvider;
    this.sseService = deps.sseService ?? defaultSseService;
    this.downloadBuffer = deps.downloadBuffer ?? defaultDownloadBuffer;
    this.settingsService = deps.settingsService ?? new SettingsService();
    this.ocrExtractor = deps.ocrExtractor ?? extractScannedPdf;
    this.classifyGenre = deps.classifyGenre ?? classifyDocumentGenre;
  }

  async processJob(
    jobData: DocumentProcessingJobData,
    extendLock?: () => Promise<void>
  ): Promise<void> {
    const { jobId, documentId, userId, fileType, storageUrl } = jobData;

    try {
      let userSettings: WorkspaceSettingsDTO = {
        userId,
        activeAiProvider: unifiedConfig.ai.defaultProvider,
        chunkSize: 600,
        chunkOverlap: 100,
        ocrLanguage: 'eng' as const,
        updatedAt: new Date(0).toISOString(),
      };
      try {
        userSettings = await this.settingsService.getForUser(userId);
      } catch {
        // Fall back to unifiedConfig defaults if settings table is unavailable (e.g. unit tests)
      }
      const aiProvider =
        this.aiProviderOverride ?? createAIProvider(userSettings.activeAiProvider);

      await this.repository.updateDocumentState(documentId, { status: 'processing' });
      await this.repository.updateJobState(jobId, {
        status: 'active',
        stage: 'EXTRACTING',
        progress: 15,
        errorLog: null,
        startedAt: new Date(),
      });
      this.sseService.emitProgress({
        jobId,
        documentId,
        userId,
        status: 'active',
        stage: 'EXTRACTING',
        progress: 15,
      });

      const buffer = await this.downloadBuffer(storageUrl);
      if (extendLock) {
        await extendLock().catch(() => undefined);
      }
      await this.reportActiveStage(jobId, documentId, userId, 'EXTRACTING', 25);

      let extraction = await extractDocumentContent(buffer, fileType);

      if ((extraction.isScanned || jobData.forceOcr) && fileType === 'pdf') {
        extraction = await this.ocrExtractor(buffer, {
          language: jobData.ocrLanguage ?? userSettings.ocrLanguage ?? 'eng',
          maxPages: jobData.maxPages,
          onPageProgress: async (page, totalPages) => {
            if (extendLock) {
              await extendLock().catch(() => undefined);
            }
            const ratio = totalPages > 0 ? page / totalPages : 1;
            const progress = Math.min(44, Math.max(15, Math.round(15 + ratio * 29)));
            await this.reportActiveStage(jobId, documentId, userId, 'EXTRACTING', progress);
          },
        });
      } else {
        await this.reportActiveStage(jobId, documentId, userId, 'EXTRACTING', 35);
      }

      if (extraction.segments.length === 0) {
        await this.repository.updateDocumentState(documentId, {
          status: 'completed',
          chunkCount: 0,
          metadata: extraction.metadata,
        });
        await this.repository.updateJobState(jobId, {
          status: 'completed',
          stage: 'COMPLETED',
          progress: 100,
          completedAt: new Date(),
        });
        this.sseService.emitProgress({
          jobId,
          documentId,
          userId,
          status: 'completed',
          stage: 'COMPLETED',
          progress: 100,
        });
        return;
      }

      await this.repository.updateJobState(jobId, {
        status: 'active',
        stage: 'CHUNKING',
        progress: 45,
      });
      this.sseService.emitProgress({
        jobId,
        documentId,
        userId,
        status: 'active',
        stage: 'CHUNKING',
        progress: 45,
      });

      const chunks = chunkDocumentContent(extraction.segments, {
        chunkSize: userSettings.chunkSize,
        chunkOverlap: userSettings.chunkOverlap,
      });

      console.info(
        `[DocMind Worker] Job ${jobId} embedding ${chunks.length} chunk(s) via ${aiProvider.providerName}`
      );

      await this.repository.updateJobState(jobId, {
        status: 'active',
        stage: 'EMBEDDING',
        progress: 70,
      });
      this.sseService.emitProgress({
        jobId,
        documentId,
        userId,
        status: 'active',
        stage: 'EMBEDDING',
        progress: 70,
      });

      const embeddings: number[][] = [];
      for (let offset = 0; offset < chunks.length; offset += EMBEDDING_WORKER_BATCH_SIZE) {
        const batch = chunks.slice(offset, offset + EMBEDDING_WORKER_BATCH_SIZE);
        const batchVectors = await aiProvider.generateBatchEmbeddings(
          batch.map((c) => c.content)
        );
        embeddings.push(...batchVectors);

        if (extendLock) {
          await extendLock().catch(() => undefined);
        }

        const done = offset + batch.length;
        if (done < chunks.length) {
          const progress = Math.min(95, Math.max(71, Math.round(70 + (done / chunks.length) * 25)));
          console.info(
            `[DocMind Worker] Job ${jobId} embedded ${done}/${chunks.length} chunks (${progress}%)`
          );
          await this.repository.updateJobState(jobId, {
            status: 'active',
            stage: 'EMBEDDING',
            progress,
          });
          this.sseService.emitProgress({
            jobId,
            documentId,
            userId,
            status: 'active',
            stage: 'EMBEDDING',
            progress,
          });
        }
      }

      const records: NewChunkRecord[] = chunks.map((chunk, idx) => ({
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        coordinates: chunk.coordinates,
        embedding: embeddings[idx],
        tokenCount: chunk.tokenCount,
      }));

      const genre = await this.classifyGenre({
        excerpt: extraction.segments.map((s) => s.content).join('\n'),
        provider: userSettings.activeAiProvider,
      });

      await this.repository.replaceDocumentChunks(
        documentId,
        records,
        { ...extraction.metadata, genre },
        genre
      );

      await this.repository.updateJobState(jobId, {
        status: 'completed',
        stage: 'COMPLETED',
        progress: 100,
        completedAt: new Date(),
      });
      this.sseService.emitProgress({
        jobId,
        documentId,
        userId,
        status: 'completed',
        stage: 'COMPLETED',
        progress: 100,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown ingestion error';
      console.error(`[DocMind Worker] Job ${jobId} failed: ${errorMessage}`);

      await this.repository.updateDocumentState(documentId, { status: 'failed' });
      await this.repository.updateJobState(jobId, {
        status: 'failed',
        stage: 'FAILED',
        progress: 0,
        errorLog: errorMessage,
        completedAt: new Date(),
      });
      this.sseService.emitProgress({
        jobId,
        documentId,
        userId,
        status: 'failed',
        stage: 'FAILED',
        progress: 0,
        errorLog: errorMessage,
      });

      throw error;
    }
  }

  private async reportActiveStage(
    jobId: string,
    documentId: string,
    userId: string,
    stage: 'EXTRACTING' | 'CHUNKING' | 'EMBEDDING',
    progress: number
  ): Promise<void> {
    await this.repository.updateJobState(jobId, {
      status: 'active',
      stage,
      progress,
    });
    this.sseService.emitProgress({
      jobId,
      documentId,
      userId,
      status: 'active',
      stage,
      progress,
    });
  }
}

/**
 * Starts the BullMQ document-processing worker against Redis.
 */
export function startDocumentWorker(
  processor: DocumentIngestionProcessor = new DocumentIngestionProcessor()
): Worker<DocumentProcessingJobData> {
  return new Worker<DocumentProcessingJobData>(
    DOCUMENT_PROCESSING_QUEUE,
    async (job: Job<DocumentProcessingJobData>, token?: string) => {
      await processor.processJob(job.data, async () => {
        if (token) {
          await job.extendLock(token, 120_000);
        }
      });
    },
    {
      connection: {
        url: unifiedConfig.redis.url,
        ...buildRedisOptions(),
      },
      concurrency: 2,
      lockDuration: 120_000,
    }
  );
}
