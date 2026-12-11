import type { AIProviderName } from './ai.provider.js';

/**
 * Optional per-request options for LLM completion calls.
 */
export interface LLMCompletionOptions {
  disableThinking?: boolean;
}

/**
 * Pluggable streaming LLM provider interface for RAG generation.
 */
export interface LLMProvider {
  readonly providerName: AIProviderName;
  streamCompletion(
    prompt: string,
    onChunk: (text: string) => void | Promise<void>,
    signal?: AbortSignal,
    options?: LLMCompletionOptions
  ): Promise<string>;
}
