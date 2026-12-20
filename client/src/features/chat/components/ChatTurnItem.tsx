import { useMemo } from 'react';
import { Info, ThumbsDown, ThumbsUp } from 'lucide-react';
import type { CitationDTO, RagFeedbackValue } from '@documind/shared';
import {
  Citations,
  type CitationItem,
} from '../../../components/ui/citations';
import {
  MessageBubble,
  MessageBubbleContent,
  MessageBubbleGroup,
} from '../../../components/ui/message-bubble';
import { formatCoordinates } from '../../../core/lib/formatCoordinates';
import { cn } from '../../../core/lib/utils';
import { FormatIcon } from '../../documents/components/FormatBadge';
import { MarkdownWithCitations } from './MarkdownWithCitations';

interface ChatTurnItemProps {
  userName: string;
  userPrompt: string;
  assistantMessageId?: string | null;
  assistantContent: string | null;
  citations: CitationDTO[];
  feedback?: RagFeedbackValue;
  timestampLabel?: string;
  isStreaming?: boolean;
  isFirst?: boolean;
  suggestions?: string[];
  onSelectCitation: (citation: CitationDTO) => void;
  onFeedback?: (messageId: string, nextFeedback: RagFeedbackValue) => void;
  onSelectSuggestion?: (question: string) => void;
}

const REFUSAL_PREFIX = 'the provided documents do not contain information';

/**
 * Conversational Q&A turn using themed MessageBubble surfaces and collapsible Citations list.
 */
export function ChatTurnItem({
  userName,
  userPrompt,
  assistantMessageId = null,
  assistantContent,
  citations,
  feedback = null,
  timestampLabel = 'Just now',
  isStreaming = false,
  isFirst = false,
  suggestions,
  onSelectCitation,
  onFeedback,
  onSelectSuggestion,
}: ChatTurnItemProps) {
  const safeAssistantText = assistantContent ?? '';
  const isRefusal =
    !isStreaming &&
    safeAssistantText.trim().toLowerCase().startsWith(REFUSAL_PREFIX) &&
    citations.length === 0;
  const canRate = !isStreaming && assistantContent !== null && Boolean(assistantMessageId) && Boolean(onFeedback);

  const feedbackControls = canRate && assistantMessageId && onFeedback ? (
    <div className="flex items-center gap-1.5 px-1 pt-0.5" role="group" aria-label="Response feedback">
      <button
        type="button"
        aria-label="Helpful"
        title="Helpful"
        aria-pressed={feedback === 'up'}
        onClick={() => onFeedback(assistantMessageId, feedback === 'up' ? null : 'up')}
        className={cn(
          'inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#222222]',
          feedback === 'up'
            ? 'bg-[#ECFDF5] text-[#047857] border-[#047857]/30'
            : 'bg-white text-[#6A6A6A] border-[#DDDDDD] hover:text-[#222222] hover:border-[#222222]'
        )}
      >
        <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Not helpful"
        title="Not helpful"
        aria-pressed={feedback === 'down'}
        onClick={() => onFeedback(assistantMessageId, feedback === 'down' ? null : 'down')}
        className={cn(
          'inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#222222]',
          feedback === 'down'
            ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/30'
            : 'bg-white text-[#6A6A6A] border-[#DDDDDD] hover:text-[#222222] hover:border-[#222222]'
        )}
      >
        <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
      </button>
    </div>
  ) : null;

  const visibleSuggestions = useMemo(
    () =>
      !isStreaming && assistantContent !== null && suggestions && suggestions.length > 0
        ? suggestions.slice(0, 3)
        : [],
    [isStreaming, assistantContent, suggestions]
  );

  const suggestionChips =
    visibleSuggestions.length > 0 && onSelectSuggestion ? (
      <div
        className="flex flex-col gap-1.5 pt-1 px-1 w-full max-w-[92%]"
        aria-label="Suggested follow-ups"
      >
        <span className="font-t05 text-t05 text-[#6A6A6A]">
          Suggested follow-ups
        </span>
        <div className="flex flex-wrap gap-1.5">
          {visibleSuggestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => onSelectSuggestion(question)}
              className="inline-flex items-center rounded-full bg-[#FFFFFF] border border-[#DDDDDD] px-3 py-1.5 font-t05 text-t05 text-[#222222] transition-colors hover:bg-[#FFF1F2] hover:border-[#FF385C] hover:text-[#E00B41] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#222222] text-left"
            >
              {question}
            </button>
          ))}
        </div>
      </div>
    ) : null;

  const citationItems = useMemo<CitationItem[]>(() => {
    return citations.map((citation) => ({
      id: citation.chunkId,
      index: citation.index,
      title: citation.documentTitle,
      domain: `${formatCoordinates(citation.coordinates)} · ${Math.round(citation.similarity * 100)}% match`,
      icon: <FormatIcon fileType={citation.fileType} />,
      onClick: () => onSelectCitation(citation),
    }));
  }, [citations, onSelectCitation]);

  return (
    <article
      className={cn(
        'flex flex-col gap-3',
        !isFirst && 'pt-4 border-t border-outline'
      )}
    >
      <MessageBubbleGroup spacing="default">
        <div
          data-slot="message"
          data-from="user"
          className="flex flex-col items-end gap-1"
        >
          <span className="font-t05 text-t05 text-on-surface-variant px-1">
            {userName} · {timestampLabel}
          </span>
          <MessageBubble variant="solid" align="end" animateIn>
            <MessageBubbleContent className="text-pretty">
              {userPrompt}
            </MessageBubbleContent>
          </MessageBubble>
        </div>

        {isRefusal ? (
          <div data-slot="message" data-from="assistant" className="flex flex-col items-start gap-1.5">
            <MessageBubble variant="outline" align="start">
              <MessageBubbleContent className="flex items-start gap-2.5 max-w-[90%]">
                <Info
                  className="w-4 h-4 text-on-surface-variant shrink-0 mt-1"
                  aria-hidden="true"
                />
                <p className="font-t04 text-t04 text-on-surface">{safeAssistantText}</p>
              </MessageBubbleContent>
            </MessageBubble>
            {feedbackControls}
            {suggestionChips}
          </div>
        ) : assistantContent !== null || isStreaming ? (
          <div
            data-slot="message"
            data-from="assistant"
            className="flex flex-col items-start gap-1.5"
          >
            <span className="font-t05 text-t05 text-on-surface-variant px-1">
              DocMind
            </span>
            <MessageBubble variant="soft" align="start">
              <MessageBubbleContent className="max-w-[92%]">
                <MarkdownWithCitations
                  content={safeAssistantText}
                  citations={citations}
                  isStreaming={isStreaming}
                  onSelectCitation={onSelectCitation}
                />
              </MessageBubbleContent>
            </MessageBubble>

            {citationItems.length > 0 ? (
              <div className="w-full max-w-[92%] px-1">
                <Citations citations={citationItems} />
              </div>
            ) : null}

            {feedbackControls}
            {suggestionChips}
          </div>
        ) : null}
      </MessageBubbleGroup>
    </article>
  );
}
