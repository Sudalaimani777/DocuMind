import type { SearchResultItemDTO } from '@documind/shared';
import type { LLMProvider } from '../ai/llm.provider.js';
import { sanitizePromptInput } from './prompt.sanitizer.js';

export const FOLLOWUP_TIMEOUT_MS = 6000;
const MAX_SUGGESTIONS = 3;
const MAX_SUGGESTION_LENGTH = 160;
const MAX_CONTEXT_CHUNKS = 3;
const MAX_SNIPPET_LENGTH = 280;
const MAX_ANSWER_LENGTH = 600;

export interface GenerateFollowUpSuggestionsParams {
  query: string;
  answer: string;
  chunks: SearchResultItemDTO[];
  llmProvider: LLMProvider;
  signal?: AbortSignal;
}

function normalizeSuggestions(candidates: string[]): string[] {
  const seen = new Set<string>();
  const results: string[] = [];

  for (const raw of candidates) {
    const trimmed = raw
      .trim()
      .replace(/^["'`]+|["'`]+$/g, '')
      .trim();

    if (!trimmed) {
      continue;
    }

    const bounded =
      trimmed.length > MAX_SUGGESTION_LENGTH
        ? trimmed.slice(0, MAX_SUGGESTION_LENGTH).trim()
        : trimmed;

    if (!bounded) {
      continue;
    }

    const key = bounded.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    results.push(bounded);

    if (results.length >= MAX_SUGGESTIONS) {
      break;
    }
  }

  return results;
}

function tryParseJsonArray(raw: string): string[] | null {
  const stripped = raw
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim();

  const start = stripped.indexOf('[');
  const end = stripped.lastIndexOf(']');
  if (start === -1 || end <= start) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(stripped.slice(start, end + 1));
    if (!Array.isArray(parsed)) {
      return null;
    }
    const strings = parsed.filter((item): item is string => typeof item === 'string');
    return strings.length > 0 ? strings : [];
  } catch {
    return null;
  }
}

/**
 * Parses LLM output into up to 3 concise, deduplicated follow-up questions.
 * Accepts a JSON array of strings (optionally wrapped in code fences) or
 * falls back to bulleted/numbered lines.
 */
export function parseFollowUpSuggestions(raw: string): string[] {
  if (!raw || !raw.trim()) {
    return [];
  }

  const fromJson = tryParseJsonArray(raw);
  if (fromJson !== null) {
    return normalizeSuggestions(fromJson);
  }

  const lineCandidates: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    const bulletMatch = trimmed.match(/^(?:[-*•]|\d+[.)])\s+(.+)$/);
    if (bulletMatch) {
      lineCandidates.push(bulletMatch[1]);
    }
  }

  return normalizeSuggestions(lineCandidates);
}

function buildFollowUpPrompt(
  query: string,
  answer: string,
  chunks: SearchResultItemDTO[]
): string {
  const contextLines = chunks.slice(0, MAX_CONTEXT_CHUNKS).map((chunk, idx) => {
    const title = sanitizePromptInput(chunk.documentTitle || chunk.originalFilename);
    const snippet = sanitizePromptInput(chunk.snippet || chunk.content).slice(
      0,
      MAX_SNIPPET_LENGTH
    );
    return `[${idx + 1}] ${title}: ${snippet}`;
  });

  const safeQuery = sanitizePromptInput(query);
  const safeAnswer = sanitizePromptInput(answer).slice(0, MAX_ANSWER_LENGTH);

  return [
    'Generate exactly 3 concise follow-up questions the user might ask next based ONLY on the provided document excerpts and Q&A.',
    'Rules:',
    '- Return ONLY a valid JSON array of 3 strings, e.g. ["Question 1?", "Question 2?", "Question 3?"].',
    '- Each question must be short (under 160 characters), specific to the documents, and end with a question mark.',
    '- Do not repeat the original question.',
    '- Do not include explanations, markdown, or extra text.',
    '',
    '<document_context>',
    contextLines.join('\n'),
    '</document_context>',
    '',
    `User question: ${safeQuery}`,
    `Assistant answer: ${safeAnswer}`,
  ].join('\n');
}

/**
 * Generates up to 3 follow-up questions for a grounded RAG response.
 * Enforces a hard timeout and never throws; returns [] on any error or abort.
 */
export async function generateFollowUpSuggestions(
  params: GenerateFollowUpSuggestionsParams
): Promise<string[]> {
  const { query, answer, chunks, llmProvider, signal } = params;

  if (signal?.aborted || chunks.length === 0 || !answer.trim()) {
    return [];
  }

  const combinedController = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const onParentAbort = () => {
    combinedController.abort();
  };

  if (signal) {
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const prompt = buildFollowUpPrompt(query, answer, chunks);
    let collected = '';

    const completionPromise = llmProvider
      .streamCompletion(
        prompt,
        (chunk) => {
          collected += chunk;
        },
        combinedController.signal,
        { disableThinking: true }
      )
      .then((finalText) => (finalText && finalText.trim() ? finalText : collected));

    const timeoutPromise = new Promise<string>((resolve) => {
      timeoutId = setTimeout(() => {
        combinedController.abort();
        resolve('');
      }, FOLLOWUP_TIMEOUT_MS);
    });

    const raw = await Promise.race([completionPromise, timeoutPromise]);

    if (combinedController.signal.aborted || signal?.aborted || !raw) {
      return [];
    }

    return parseFollowUpSuggestions(raw);
  } catch {
    return [];
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId);
    }
    if (signal) {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}
