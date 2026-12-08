import { Bot, Sparkles } from 'lucide-react';
import type { AIProviderType } from '@documind/shared';
import { toast } from '../../../components/ui/toast';
import { PromptInput, type PromptModel } from '../../../components/ui/prompt-input';
import { useSettings, useUpdateSettings } from '../../settings/hooks/useSettings';

interface ChatComposerProps {
  isStreaming: boolean;
  disabled?: boolean;
  starterPrompts?: readonly string[];
  onSubmit: (query: string, provider?: AIProviderType) => void;
  onStop: () => void;
}

const CHAT_MODELS: PromptModel[] = [
  {
    value: 'gemini',
    label: 'Gemini (Cloud)',
    icon: <Sparkles className="size-3.5" aria-hidden="true" />,
  },
  {
    value: 'ollama',
    label: 'Ollama (Local)',
    icon: <Bot className="size-3.5" aria-hidden="true" />,
  },
];

/**
 * Auto-growing AI chat composer with persisted workspace model selector and Send / Stop controls.
 */
export function ChatComposer({
  isStreaming,
  disabled = false,
  onSubmit,
  onStop,
}: ChatComposerProps) {
  const { data: settings } = useSettings();
  const updateSettingsMutation = useUpdateSettings();
  const selectedModel: AIProviderType = settings?.activeAiProvider ?? 'gemini';

  const handleModelChange = (value: string) => {
    const nextProvider: AIProviderType = value === 'ollama' ? 'ollama' : 'gemini';
    if (nextProvider === selectedModel) return;

    updateSettingsMutation.mutate(
      {
        activeAiProvider: nextProvider,
        chunkSize: settings?.chunkSize ?? 600,
        chunkOverlap: settings?.chunkOverlap ?? 100,
      },
      {
        onError: () => {
          toast.error('Failed to switch AI provider. Please try again.');
        },
      }
    );
  };

  return (
    <section aria-label="Chat Input">
      <PromptInput
        id="chat-prompt-input"
        models={CHAT_MODELS}
        model={selectedModel}
        onModelChange={handleModelChange}
        loading={isStreaming}
        disabled={disabled}
        minRows={2}
        maxRows={6}
        placeholder="Ask a question about your documents..."
        onSubmit={(query, model) =>
          onSubmit(query, model === 'ollama' ? 'ollama' : 'gemini')
        }
        onStop={onStop}
      />
    </section>
  );
}
