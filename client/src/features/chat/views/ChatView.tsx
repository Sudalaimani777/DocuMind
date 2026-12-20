import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Loader2 } from 'lucide-react';
import type { AIProviderType, CitationDTO, RagFeedbackValue } from '@documind/shared';
import { PageMessageRail } from '../../../components/ui/message-scroller';
import { toast } from '../../../components/ui/toast';
import { useAuthStore } from '../../../core/store/authStore';
import { useDocumentsQuery } from '../../documents/hooks/useDocuments';
import { streamRagChat, submitMessageFeedback } from '../api/chat.api';
import { chatQueryKeys, useChatMessages } from '../hooks/useChatHistory';
import { useChatStore } from '../store/chatStore';
import { ChatHeader } from '../components/ChatHeader';
import { ChatTurnItem } from '../components/ChatTurnItem';
import { ChatComposer } from '../components/ChatComposer';
import { CitationDrawer } from '../components/CitationDrawer';

interface ConversationTurn {
  id: string;
  userPrompt: string;
  assistantMessageId: string | null;
  assistantContent: string | null;
  citations: CitationDTO[];
  feedback: RagFeedbackValue;
  isStreaming: boolean;
  timestampLabel: string;
}

function formatTurnTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString();
}

/**
 * Grounded RAG AI Document Assistant view matching the Stitch two-column editorial layout,
 * supporting `/chat`, `/chat/:documentId`, and `?sessionId=` resumption.
 */
export function ChatView() {
  const { documentId: routeDocumentId } = useParams<{ documentId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const sessionIdParam = searchParams.get('sessionId');
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const userName = useAuthStore((s) => s.user?.name) ?? 'You';
  const abortControllerRef = useRef<AbortController | null>(null);
  const resumedSessionIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [scopeMode, setScopeMode] = useState<'global' | 'single'>(
    routeDocumentId ? 'single' : 'global'
  );

  const activeSessionId = useChatStore((s) => s.activeSessionId);
  const scopedDocumentId = useChatStore((s) => s.scopedDocumentId);
  const messages = useChatStore((s) => s.messages);
  const isStreaming = useChatStore((s) => s.isStreaming);
  const streamingContent = useChatStore((s) => s.streamingContent);
  const streamingCitations = useChatStore((s) => s.streamingCitations);
  const activeCitation = useChatStore((s) => s.activeCitation);
  const streamError = useChatStore((s) => s.streamError);
  const suggestionsByMessageId = useChatStore((s) => s.suggestionsByMessageId);

  const setActiveSessionId = useChatStore((s) => s.setActiveSessionId);
  const setMessages = useChatStore((s) => s.setMessages);
  const startStream = useChatStore((s) => s.startStream);
  const appendToken = useChatStore((s) => s.appendToken);
  const addCitation = useChatStore((s) => s.addCitation);
  const finishStream = useChatStore((s) => s.finishStream);
  const failStream = useChatStore((s) => s.failStream);
  const setActiveCitation = useChatStore((s) => s.setActiveCitation);
  const setMessageFeedback = useChatStore((s) => s.setMessageFeedback);
  const setSuggestions = useChatStore((s) => s.setSuggestions);
  const resetForScope = useChatStore((s) => s.resetForScope);

  const documentsQuery = useDocumentsQuery({ page: 1, limit: 100 });
  const indexedDocuments = useMemo(
    () => (documentsQuery.data?.items ?? []).filter((doc) => doc.status === 'completed'),
    [documentsQuery.data?.items]
  );

  useEffect(() => {
    const normalizedRouteDocId = routeDocumentId ?? null;
    setScopeMode(normalizedRouteDocId ? 'single' : 'global');
    if (normalizedRouteDocId !== useChatStore.getState().scopedDocumentId) {
      resetForScope(normalizedRouteDocId);
    }
  }, [routeDocumentId, resetForScope]);

  const chatMessagesQuery = useChatMessages(sessionIdParam);

  useEffect(() => {
    if (sessionIdParam) {
      resumedSessionIdRef.current = sessionIdParam;
      setActiveSessionId(sessionIdParam);
      return;
    }

    if (resumedSessionIdRef.current) {
      resumedSessionIdRef.current = null;
      resetForScope(routeDocumentId ?? null);
    }
  }, [sessionIdParam, routeDocumentId, setActiveSessionId, resetForScope]);

  useEffect(() => {
    if (sessionIdParam && chatMessagesQuery.data) {
      setMessages(chatMessagesQuery.data);
    }
  }, [sessionIdParam, chatMessagesQuery.data, setMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({
      behavior: isStreaming ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, streamingContent, isStreaming]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const turns = useMemo<ConversationTurn[]>(() => {
    const result: ConversationTurn[] = [];

    for (let i = 0; i < messages.length; i += 1) {
      const current = messages[i];
      if (current.role === 'user') {
        const next = messages[i + 1];
        if (next && next.role === 'assistant') {
          result.push({
            id: current.id,
            userPrompt: current.content,
            assistantMessageId: next.id,
            assistantContent: next.content,
            citations: next.citations,
            feedback: next.feedback ?? null,
            isStreaming: false,
            timestampLabel: formatTurnTime(current.createdAt),
          });
          i += 1;
        } else {
          const isLastUser = i === messages.length - 1;
          result.push({
            id: current.id,
            userPrompt: current.content,
            assistantMessageId: null,
            assistantContent: isLastUser && isStreaming ? streamingContent : null,
            citations: isLastUser && isStreaming ? streamingCitations : [],
            feedback: null,
            isStreaming: isLastUser && isStreaming,
            timestampLabel: formatTurnTime(current.createdAt),
          });
        }
      }
    }

    return result;
  }, [messages, isStreaming, streamingContent, streamingCitations]);

  const latestAssistantTurnIndex = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (turns[i].assistantMessageId && !turns[i].isStreaming) {
        return i;
      }
    }
    return -1;
  }, [turns]);

  const handleSelectGlobal = () => {
    setScopeMode('global');
    if (scopedDocumentId !== null || activeSessionId !== null) {
      abortControllerRef.current?.abort();
      resumedSessionIdRef.current = null;
      resetForScope(null);
      navigate('/chat');
    }
  };

  const handleSelectSingleMode = () => {
    setScopeMode('single');
    if (!scopedDocumentId && indexedDocuments.length > 0) {
      const firstId = indexedDocuments[0].id;
      abortControllerRef.current?.abort();
      resumedSessionIdRef.current = null;
      resetForScope(firstId);
      navigate(`/chat/${firstId}`);
    }
  };

  const handleSelectDocument = (nextDocumentId: string) => {
    abortControllerRef.current?.abort();
    resumedSessionIdRef.current = null;
    const normalizedDocId = nextDocumentId || null;
    resetForScope(normalizedDocId);
    navigate(normalizedDocId ? `/chat/${normalizedDocId}` : '/chat');
  };

  const handleNewChat = () => {
    abortControllerRef.current?.abort();
    resumedSessionIdRef.current = null;
    resetForScope(scopedDocumentId);
    if (sessionIdParam) {
      setSearchParams({});
    }
  };

  const handleStop = () => {
    const controller = abortControllerRef.current;
    abortControllerRef.current = null;
    controller?.abort();

    const state = useChatStore.getState();
    const hasPartialContent = state.streamingContent.trim().length > 0;

    if (hasPartialContent) {
      if (state.activeSessionId) {
        finishStream(state.activeSessionId);
      } else {
        useChatStore.setState({
          messages: [
            ...state.messages,
            {
              id: crypto.randomUUID(),
              sessionId: 'pending',
              role: 'assistant',
              content: state.streamingContent,
              citations: state.streamingCitations,
              createdAt: new Date().toISOString(),
            },
          ],
          isStreaming: false,
          streamingContent: '',
          streamingCitations: [],
          streamError: null,
        });
      }
      return;
    }

    useChatStore.setState({
      isStreaming: false,
      streamingContent: '',
      streamingCitations: [],
      streamError: null,
    });
  };

  const handleSubmit = async (query: string, provider?: AIProviderType) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    startStream(query);

    try {
      await streamRagChat(
        {
          query,
          sessionId: activeSessionId ?? undefined,
          documentId: scopedDocumentId ?? undefined,
          ...(provider ? { provider } : {}),
        },
        {
          onToken: (token) => {
            if (!controller.signal.aborted) {
              appendToken(token);
            }
          },
          onCitation: (citation) => {
            if (!controller.signal.aborted) {
              addCitation(citation);
            }
          },
          onSuggestions: (payload) => {
            if (!controller.signal.aborted) {
              setSuggestions(payload.messageId, payload.suggestions);
            }
          },
          onError: (message) => {
            if (!controller.signal.aborted) {
              failStream(message);
            }
          },
          onDone: (payload) => {
            if (!controller.signal.aborted) {
              finishStream(payload.sessionId, payload.messageId);
              void queryClient.invalidateQueries({ queryKey: chatQueryKeys.sessions() });
            }
          },
        },
        controller.signal
      );
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        return;
      }
      if (useChatStore.getState().isStreaming) {
        failStream(err instanceof Error ? err.message : 'Failed to stream response.');
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleFeedback = async (messageId: string, nextFeedback: RagFeedbackValue) => {
    const targetMessage = useChatStore
      .getState()
      .messages.find((message) => message.id === messageId);
    const previousFeedback: RagFeedbackValue = targetMessage?.feedback ?? null;

    setMessageFeedback(messageId, nextFeedback);
    try {
      await submitMessageFeedback(messageId, nextFeedback);
    } catch {
      setMessageFeedback(messageId, previousFeedback);
      toast.error('Failed to save feedback. Please try again.');
    }
  };

  return (
    <div className="flex flex-col gap-5 w-full flex-1">
      <ChatHeader
        scopeMode={scopeMode}
        scopedDocumentId={scopedDocumentId}
        indexedDocuments={indexedDocuments}
        hasActiveConversation={messages.length > 0 || Boolean(activeSessionId)}
        onSelectGlobal={handleSelectGlobal}
        onSelectSingleMode={handleSelectSingleMode}
        onSelectDocument={handleSelectDocument}
        onNewChat={handleNewChat}
      />

      <div className="flex flex-col justify-between gap-4 w-full max-w-3xl mx-auto flex-1">
        <section
          id="chat-stream"
          aria-label="Conversation Stream"
          aria-live="polite"
          aria-busy={isStreaming}
          role="log"
          className="flex flex-col gap-4 pb-6"
        >
          {chatMessagesQuery.isLoading && sessionIdParam ? (
            <div className="py-8 flex items-center justify-center gap-2 font-t04 text-t04 text-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin text-secondary" aria-hidden="true" />
              <span>Loading conversation...</span>
            </div>
          ) : turns.length === 0 ? (
            <div className="bg-surface-subtle/50 border border-outline rounded-md p-4 flex flex-col gap-1">
              <h2 className="font-t04 text-t04 font-semibold text-on-surface">
                Ask anything about your documents
              </h2>
              <p className="font-t04 text-t04 text-on-surface-variant">
                Type a question below. Every answer includes verifiable page references.
              </p>
            </div>
          ) : (
            turns.map((turn, idx) => (
              <ChatTurnItem
                key={turn.id}
                userName={userName}
                userPrompt={turn.userPrompt}
                assistantMessageId={turn.assistantMessageId}
                assistantContent={turn.assistantContent}
                citations={turn.citations}
                feedback={turn.feedback}
                timestampLabel={turn.timestampLabel}
                isStreaming={turn.isStreaming}
                isFirst={idx === 0}
                suggestions={
                  idx === latestAssistantTurnIndex && turn.assistantMessageId
                    ? suggestionsByMessageId[turn.assistantMessageId]
                    : undefined
                }
                onSelectCitation={setActiveCitation}
                onFeedback={(messageId, nextFeedback) => void handleFeedback(messageId, nextFeedback)}
                onSelectSuggestion={(question) => void handleSubmit(question)}
              />
            ))
          )}

          {streamError ? (
            <div
              role="alert"
              className="flex items-center gap-2 p-15 rounded-md border border-status-failed-border bg-status-failed-bg text-status-failed-text font-t04 text-t04"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{streamError}</span>
            </div>
          ) : null}

          <div ref={messagesEndRef} className="scroll-mb-36" />
        </section>

        <div className="sticky bottom-0 z-10 bg-surface pt-2 pb-3">
          <ChatComposer
            isStreaming={isStreaming}
            onSubmit={(q, provider) => void handleSubmit(q, provider)}
            onStop={handleStop}
          />
        </div>
      </div>

      <PageMessageRail containerSelector="#chat-stream" />

      <CitationDrawer
        citation={activeCitation}
        onClose={() => setActiveCitation(null)}
      />
    </div>
  );
}

export default ChatView;
