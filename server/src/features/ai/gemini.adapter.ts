import { GoogleGenAI } from '@google/genai';
import pLimit from 'p-limit';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';
import {
  assertValid768Embedding,
  STANDARD_EMBEDDING_DIMENSIONS,
  type AIProvider,
} from './ai.provider.js';

export const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';
export const GEMINI_BATCH_SIZE = 100;
export const GEMINI_BATCH_CONCURRENCY = 4;
export const GEMINI_REQUEST_TIMEOUT_MS = 45_000;

export interface GeminiEmbeddingClient {
  models: {
    embedContent(params: {
      model: string;
      contents: string | string[];
      config?: { outputDimensionality?: number; abortSignal?: AbortSignal };
    }): Promise<{
      embeddings?: Array<{ values?: number[] }>;
    }>;
  };
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Cloud Google Gemini embedding provider using gemini-embedding-001 (768 dimensions).
 */
export class GeminiAdapter implements AIProvider {
  readonly providerName = 'gemini' as const;
  readonly dimensions = STANDARD_EMBEDDING_DIMENSIONS;
  private readonly apiKey: string;
  private client: GeminiEmbeddingClient | null;
  private readonly timeoutMs: number;

  constructor(
    apiKey: string = unifiedConfig.ai.geminiApiKey ?? '',
    client?: GeminiEmbeddingClient,
    timeoutMs: number = GEMINI_REQUEST_TIMEOUT_MS
  ) {
    this.apiKey = apiKey;
    this.client = client ?? null;
    this.timeoutMs = timeoutMs;
  }

  private getClient(): GeminiEmbeddingClient {
    if (!this.client) {
      if (!this.apiKey) {
        throw new Error('GEMINI_API_KEY is not configured.');
      }
      this.client = new GoogleGenAI({ apiKey: this.apiKey }) as unknown as GeminiEmbeddingClient;
    }
    return this.client;
  }

  async generateEmbedding(text: string): Promise<number[]> {
    const response = await withTimeout(
      this.getClient().models.embedContent({
        model: GEMINI_EMBEDDING_MODEL,
        contents: text,
        config: {
          outputDimensionality: STANDARD_EMBEDDING_DIMENSIONS,
          abortSignal: AbortSignal.timeout(this.timeoutMs),
        },
      }),
      this.timeoutMs,
      'Gemini embedding request'
    );

    const values = response.embeddings?.[0]?.values;
    return assertValid768Embedding(values, this.providerName);
  }

  async generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const batches: string[][] = [];
    for (let offset = 0; offset < texts.length; offset += GEMINI_BATCH_SIZE) {
      batches.push(texts.slice(offset, offset + GEMINI_BATCH_SIZE));
    }

    const limit = pLimit(GEMINI_BATCH_CONCURRENCY);
    const client = this.getClient();

    const batchResults = await Promise.all(
      batches.map((batch) =>
        limit(async () => {
          const response = await withTimeout(
            client.models.embedContent({
              model: GEMINI_EMBEDDING_MODEL,
              contents: batch.length === 1 ? batch[0] : batch,
              config: {
                outputDimensionality: STANDARD_EMBEDDING_DIMENSIONS,
                abortSignal: AbortSignal.timeout(this.timeoutMs),
              },
            }),
            this.timeoutMs,
            'Gemini batch embedding request'
          );

          const embeddings = response.embeddings ?? [];
          if (embeddings.length !== batch.length) {
            throw new Error(
              `gemini batch embedding count mismatch: expected ${batch.length}, received ${embeddings.length}`
            );
          }

          return embeddings.map((item) =>
            assertValid768Embedding(item.values, this.providerName)
          );
        })
      )
    );

    return batchResults.flat();
  }
}
