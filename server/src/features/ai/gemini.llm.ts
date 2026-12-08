import { GoogleGenAI } from '@google/genai';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';
import { AppError } from '../../core/errors/AppError.js';
import type { LLMProvider } from './llm.provider.js';

export const GEMINI_FALLBACK_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
] as const;

const RETRYABLE_GEMINI_STATUSES = new Set([404, 429, 503]);

export interface GeminiLLMClient {
  models: {
    generateContentStream(params: {
      model: string;
      contents: string;
      config?: {
        abortSignal?: AbortSignal;
      };
    }): Promise<AsyncIterable<{ text?: string }>>;
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (signal.reason instanceof Error) {
    throw signal.reason;
  }
  const abortError = new Error(typeof signal.reason === 'string' ? signal.reason : 'The operation was aborted');
  abortError.name = 'AbortError';
  throw abortError;
}

function extractGeminiStatus(error: unknown): number | null {
  if (!error || typeof error !== 'object') return null;
  const record = error as { status?: unknown; statusCode?: unknown; code?: unknown; message?: unknown };
  for (const candidate of [record.status, record.statusCode, record.code]) {
    if (typeof candidate === 'number' && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  if (typeof record.message === 'string') {
    const trimmed = record.message.trim();
    if (trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed) as { code?: unknown; error?: { code?: unknown } };
        const nestedCode = parsed.error?.code ?? parsed.code;
        if (typeof nestedCode === 'number' && Number.isFinite(nestedCode)) {
          return nestedCode;
        }
      } catch {
        // Ignore unparseable JSON messages
      }
    }
    const match = record.message.match(/"code"\s*:\s*(\d{3})/);
    if (match) {
      return Number(match[1]);
    }
  }
  return null;
}

function toFriendlyGeminiError(error: unknown, status: number | null): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (status === 429) {
    return new AppError(
      'Cloud AI rate limit reached across available models. Please wait a moment or switch to Ollama (Local).',
      429,
      'GEMINI_RATE_LIMITED'
    );
  }
  if (status === 503) {
    return new AppError(
      'Cloud AI is temporarily experiencing high demand across fallback models. Please try again shortly or switch to Ollama (Local).',
      503,
      'GEMINI_UNAVAILABLE'
    );
  }
  if (status === 401 || status === 403) {
    return new AppError(
      'Cloud AI authentication failed. Check your GEMINI_API_KEY configuration.',
      status,
      'GEMINI_AUTH_ERROR'
    );
  }
  return new AppError(
    'Cloud AI failed to generate a response. Please try again or switch to Ollama (Local).',
    502,
    'GEMINI_STREAM_ERROR'
  );
}

/**
 * Cloud Google Gemini streaming LLM provider using @google/genai generateContentStream
 * with automatic pre-token model fallback on 429/503/404.
 */
export class GeminiLLMProvider implements LLMProvider {
  readonly providerName = 'gemini' as const;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fallbackModels: readonly string[];
  private client: GeminiLLMClient | null;

  constructor(
    apiKey: string = unifiedConfig.ai.geminiApiKey ?? '',
    model: string = unifiedConfig.ai.geminiLlmModel,
    client?: GeminiLLMClient,
    fallbackModels: readonly string[] = GEMINI_FALLBACK_MODELS
  ) {
    this.apiKey = apiKey;
    this.model = model;
    this.client = client ?? null;
    this.fallbackModels = fallbackModels;
  }

  private getClient(): GeminiLLMClient {
    if (!this.client) {
      if (!this.apiKey) {
        throw new AppError('GEMINI_API_KEY is not configured.', 500, 'LLM_CONFIG_ERROR');
      }
      this.client = new GoogleGenAI({ apiKey: this.apiKey }) as unknown as GeminiLLMClient;
    }
    return this.client;
  }

  private getCandidateModels(): string[] {
    const seen = new Set<string>([this.model]);
    const candidates = [this.model];
    for (const fallback of this.fallbackModels) {
      if (!seen.has(fallback)) {
        seen.add(fallback);
        candidates.push(fallback);
      }
    }
    return candidates;
  }

  async streamCompletion(
    prompt: string,
    onChunk: (text: string) => void | Promise<void>,
    signal?: AbortSignal
  ): Promise<string> {
    throwIfAborted(signal);

    const client = this.getClient();
    const candidates = this.getCandidateModels();

    for (let idx = 0; idx < candidates.length; idx += 1) {
      const candidateModel = candidates[idx];
      let hasEmittedToken = false;

      try {
        const stream = await client.models.generateContentStream({
          model: candidateModel,
          contents: prompt,
          ...(signal ? { config: { abortSignal: signal } } : {}),
        });

        let fullText = '';
        for await (const chunk of stream) {
          throwIfAborted(signal);
          if (typeof chunk.text === 'string' && chunk.text.length > 0) {
            hasEmittedToken = true;
            fullText += chunk.text;
            await onChunk(chunk.text);
          }
        }

        return fullText;
      } catch (error) {
        if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
          throw error;
        }

        const status = extractGeminiStatus(error);
        const canRetry =
          !hasEmittedToken &&
          status !== null &&
          RETRYABLE_GEMINI_STATUSES.has(status) &&
          idx < candidates.length - 1;

        if (canRetry) {
          console.warn(
            `[GeminiLLMProvider] Model ${candidateModel} returned HTTP ${status}; falling back to ${candidates[idx + 1]}`
          );
          continue;
        }

        throw toFriendlyGeminiError(error, status);
      }
    }

    throw new AppError('Cloud AI failed to generate a response.', 502, 'GEMINI_STREAM_ERROR');
  }
}
