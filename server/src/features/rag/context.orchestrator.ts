import type { AIProviderType } from '@documind/shared';
import { unifiedConfig } from '../../core/config/unifiedConfig.js';
import type { LLMProvider } from '../ai/llm.provider.js';
import { createLLMProvider } from '../ai/provider.factory.js';
import type { ChatHistoryService } from '../chat-history/history.service.js';
import type { IDocumentRepository } from '../documents/document.repository.js';
import type { SearchService } from '../search/search.service.js';
import { AppError, NotFoundError } from '../../core/errors/AppError.js';
import { CitationTracker } from './citation.service.js';
import { generateFollowUpSuggestions } from './followup.generator.js';
import { buildGroundedPrompt, type PromptHistoryMessage } from './prompt.builder.js';
import type { RagSseDoneData, RagSseEmitFn, RagSseSuggestionsData } from './sse.emitter.js';
import type { RagAnalyticsService, RecordRagQueryLogInput } from './ragAnalytics.service.js';

const GROUNDED_FALLBACK_MESSAGE =
  'The provided documents do not contain information to answer this question.';
const GROUNDED_FALLBACK_PREFIX = 'the provided documents do not contain';
const RAG_RETRIEVAL_LIMIT = 6;
const RAG_HISTORY_LIMIT = 6;

export interface RagExecutionParams {
  userId: string;
  query: string;
  sessionId?: string;
  documentId?: string;
  provider?: AIProviderType;
  signal?: AbortSignal;
  onStreamStart?: () => void;
  emit: RagSseEmitFn;
}

/**
 * Orchestrates RAG context retrieval, prompt grounding, streaming LLM generation,
 * real-time citation tracking, and chat history persistence.
 */
export class ContextOrchestrator {
  constructor(
    private readonly searchService: Pick<SearchService, 'search'>,
    private readonly historyService: ChatHistoryService,
    private readonly documentRepository: Pick<IDocumentRepository, 'findByIdForUser'>,
    private readonly llmProviderFactory: (
      userId: string,
      providerOverride?: AIProviderType
    ) => LLMProvider | Promise<LLMProvider> = (_userId, providerOverride) =>
      createLLMProvider(providerOverride),
    private readonly ragAnalyticsService?: Pick<RagAnalyticsService, 'recordQueryLog'>,
    private readonly followUpGenerator: typeof generateFollowUpSuggestions = generateFollowUpSuggestions
  ) {}

  private async recordTelemetrySafely(input: RecordRagQueryLogInput): Promise<void> {
    if (!this.ragAnalyticsService) {
      return;
    }
    try {
      await this.ragAnalyticsService.recordQueryLog(input);
    } catch {
      // Telemetry failures must never break or delay the RAG SSE stream.
    }
  }

  async execute(params: RagExecutionParams): Promise<void> {
    const { userId, query, sessionId, documentId, provider, signal, onStreamStart, emit } =
      params;

    if (provider === 'gemini' && !unifiedConfig.ai.geminiApiKey) {
      throw new AppError('Gemini API key is not configured.', 400, 'GEMINI_NOT_CONFIGURED');
    }

    let resolvedSessionId: string;
    let lockedDocumentId: string | undefined = documentId;
    let history: PromptHistoryMessage[] = [];

    if (sessionId) {
      const session = await this.historyService.getOwnedSession(userId, sessionId);
      resolvedSessionId = session.id;
      if (session.documentId) {
        lockedDocumentId = session.documentId;
      } else if (documentId) {
        const doc = await this.documentRepository.findByIdForUser(documentId, userId);
        if (!doc) {
          throw new NotFoundError('Document not found.');
        }
        lockedDocumentId = documentId;
      }
      history = await this.historyService.getRecentHistory(
        userId,
        resolvedSessionId,
        RAG_HISTORY_LIMIT
      );
    } else {
      if (documentId) {
        const doc = await this.documentRepository.findByIdForUser(documentId, userId);
        if (!doc) {
          throw new NotFoundError('Document not found.');
        }
      }
      const created = await this.historyService.createSession(userId, {
        query,
        documentId: documentId ?? null,
      });
      resolvedSessionId = created.id;
    }

    onStreamStart?.();

    if (signal?.aborted) {
      return;
    }

    const executionStart = performance.now();
    const retrievalStart = executionStart;

    const ragMinSimilarity = lockedDocumentId ? 0.25 : 0.35;
    const searchResponse = await this.searchService.search(
      userId,
      {
        q: query,
        mode: 'hybrid',
        limit: RAG_RETRIEVAL_LIMIT,
        documentId: lockedDocumentId,
      },
      { minSimilarity: ragMinSimilarity }
    );

    if (signal?.aborted) {
      return;
    }

    let chunks = searchResponse.results;

    // When scoped to a specific document, fall back to top-K nearest chunks if thresholds returned 0.
    if (chunks.length === 0 && lockedDocumentId) {
      try {
        const fallbackResponse = await this.searchService.search(
          userId,
          {
            q: query,
            mode: 'semantic',
            limit: RAG_RETRIEVAL_LIMIT,
            documentId: lockedDocumentId,
          },
          { minSimilarity: 0 }
        );
        chunks = fallbackResponse.results;
      } catch {
        // Embedding provider unavailable; fall through to grounded fallback message.
      }
    }

    const retrievalMs = Math.max(0, Math.round(performance.now() - retrievalStart));

    if (signal?.aborted) {
      return;
    }

    if (chunks.length === 0) {
      const firstTokenMs = Math.max(0, Math.round(performance.now() - executionStart));
      emit('token', { text: GROUNDED_FALLBACK_MESSAGE });
      const exchange = await this.historyService.appendExchange(userId, resolvedSessionId, {
        userMessage: query,
        assistantMessage: GROUNDED_FALLBACK_MESSAGE,
        citations: [],
      });
      const donePayload: RagSseDoneData = {
        complete: true,
        sessionId: resolvedSessionId,
        messageId: exchange.assistantMessage.id,
      };
      emit('done', donePayload);
      const totalMs = Math.max(0, Math.round(performance.now() - executionStart));
      const fallbackProvider: AIProviderType =
        provider ?? unifiedConfig.ai.defaultProvider;
      await this.recordTelemetrySafely({
        userId,
        sessionId: resolvedSessionId,
        messageId: exchange.assistantMessage.id,
        provider: fallbackProvider,
        retrievalMs,
        firstTokenMs,
        totalMs,
        retrievedChunks: 0,
        citedChunks: 0,
        avgSimilarity: 0,
        isRefusal: true,
      });
      return;
    }

    const prompt = buildGroundedPrompt({
      query,
      chunks,
      history,
      maxHistoryMessages: RAG_HISTORY_LIMIT,
    });

    const tracker = new CitationTracker(chunks);
    const llmProvider = await this.llmProviderFactory(userId, provider);
    let firstTokenMs: number | null = null;

    const assistantAnswer = await llmProvider.streamCompletion(
      prompt,
      (delta) => {
        if (signal?.aborted) {
          return;
        }
        if (firstTokenMs === null) {
          firstTokenMs = Math.max(0, Math.round(performance.now() - executionStart));
        }
        emit('token', { text: delta });
        const newCitations = tracker.processDelta(delta);
        for (const citation of newCitations) {
          emit('citation', citation);
        }
      },
      signal
    );

    if (signal?.aborted) {
      return;
    }

    const emittedCitations = tracker.getEmittedCitations();
    const exchange = await this.historyService.appendExchange(userId, resolvedSessionId, {
      userMessage: query,
      assistantMessage: assistantAnswer,
      citations: emittedCitations,
    });

    const donePayload: RagSseDoneData = {
      complete: true,
      sessionId: resolvedSessionId,
      messageId: exchange.assistantMessage.id,
    };
    emit('done', donePayload);

    const totalMs = Math.max(0, Math.round(performance.now() - executionStart));
    const avgSimilarity =
      chunks.reduce((sum, chunk) => sum + chunk.score, 0) / chunks.length;
    const isRefusal =
      emittedCitations.length === 0 &&
      assistantAnswer.trim().toLowerCase().startsWith(GROUNDED_FALLBACK_PREFIX);

    await this.recordTelemetrySafely({
      userId,
      sessionId: resolvedSessionId,
      messageId: exchange.assistantMessage.id,
      provider: llmProvider.providerName,
      retrievalMs,
      firstTokenMs: firstTokenMs ?? totalMs,
      totalMs,
      retrievedChunks: chunks.length,
      citedChunks: emittedCitations.length,
      avgSimilarity,
      isRefusal,
    });

    if (chunks.length > 0 && !isRefusal && !signal?.aborted) {
      try {
        const suggestions = await this.followUpGenerator({
          query,
          answer: assistantAnswer,
          chunks,
          llmProvider,
          signal,
        });
        if (suggestions.length > 0 && !signal?.aborted) {
          const suggestionsPayload: RagSseSuggestionsData = {
            messageId: exchange.assistantMessage.id,
            suggestions,
          };
          emit('suggestions', suggestionsPayload);
        }
      } catch {
        // Follow-up suggestion failures must never break the completed RAG stream.
      }
    }
  }
}
