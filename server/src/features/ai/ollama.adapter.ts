import pLimit from 'p-limit';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';
import {
  assertValid768Embedding,
  STANDARD_EMBEDDING_DIMENSIONS,
  type AIProvider,
} from './ai.provider.js';

export const OLLAMA_EMBEDDING_MODEL = 'nomic-embed-text';
export const OLLAMA_BATCH_SIZE = 16;
export const OLLAMA_REQUEST_TIMEOUT_MS = 45_000;
const EMBEDDING_CONCURRENCY = 5;

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'TimeoutError' || error.name === 'AbortError')
  );
}

/**
 * Local Ollama embedding provider using nomic-embed-text (768 dimensions).
 * Uses batched /api/embed calls with automatic 404 fallback to /api/embeddings.
 */
export class OllamaAdapter implements AIProvider {
  readonly providerName = 'ollama' as const;
  readonly dimensions = STANDARD_EMBEDDING_DIMENSIONS;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private useLegacyEndpoint = false;

  constructor(
    baseUrl: string = unifiedConfig.ai.ollamaBaseUrl,
    fetchImpl: typeof fetch = fetch,
    timeoutMs: number = OLLAMA_REQUEST_TIMEOUT_MS
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchImpl = fetchImpl;
    this.timeoutMs = timeoutMs;
  }

  async generateEmbedding(text: string): Promise<number[]> {
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/api/embeddings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
        body: JSON.stringify({
          model: OLLAMA_EMBEDDING_MODEL,
          prompt: text,
        }),
      });

      if (!response.ok) {
        throw new Error(`Ollama embeddings request failed with HTTP ${response.status}`);
      }

      const payload = (await response.json()) as { embedding?: unknown };
      return assertValid768Embedding(payload.embedding, this.providerName);
    } catch (error) {
      if (isTimeoutError(error)) {
        throw new Error(`Ollama embedding request timed out after ${this.timeoutMs}ms`);
      }
      throw error;
    }
  }

  private async embedSingleChunkFallback(texts: string[]): Promise<number[][]> {
    const limit = pLimit(EMBEDDING_CONCURRENCY);
    return Promise.all(texts.map((text) => limit(() => this.generateEmbedding(text))));
  }

  async generateBatchEmbeddings(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    if (this.useLegacyEndpoint) {
      return this.embedSingleChunkFallback(texts);
    }

    const results: number[][] = [];
    for (let offset = 0; offset < texts.length; offset += OLLAMA_BATCH_SIZE) {
      const batch = texts.slice(offset, offset + OLLAMA_BATCH_SIZE);
      try {
        const response = await this.fetchImpl(`${this.baseUrl}/api/embed`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(this.timeoutMs),
          body: JSON.stringify({
            model: OLLAMA_EMBEDDING_MODEL,
            input: batch,
          }),
        });

        if (response.status === 404) {
          this.useLegacyEndpoint = true;
          const remaining = await this.embedSingleChunkFallback(texts.slice(offset));
          results.push(...remaining);
          return results;
        }

        if (!response.ok) {
          throw new Error(`Ollama /api/embed request failed with HTTP ${response.status}`);
        }

        const payload = (await response.json()) as { embeddings?: unknown };
        if (!Array.isArray(payload.embeddings) || payload.embeddings.length !== batch.length) {
          const got = Array.isArray(payload.embeddings)
            ? payload.embeddings.length
            : typeof payload.embeddings;
          throw new Error(
            `ollama batch embedding count mismatch: expected ${batch.length}, received ${got}`
          );
        }

        for (const vector of payload.embeddings) {
          results.push(assertValid768Embedding(vector, this.providerName));
        }
      } catch (error) {
        if (isTimeoutError(error)) {
          throw new Error(
            `Ollama batch embedding timed out after ${this.timeoutMs}ms (batch size ${batch.length})`
          );
        }
        throw error;
      }
    }

    return results;
  }
}
