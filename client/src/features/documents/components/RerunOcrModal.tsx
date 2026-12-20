import { useEffect, useState, type FormEvent } from 'react';
import { Info, Loader2, ScanText, X } from 'lucide-react';
import {
  OCR_LANGUAGE_OPTIONS,
  ocrLanguageSchema,
  reprocessDocumentSchema,
  type DocumentDTO,
  type OcrLanguage,
} from '@documind/shared';
import { extractApiErrorMessage } from '../../../core/api/client';
import { useReprocessDocumentMutation } from '../hooks/useDocuments';

interface RerunOcrModalProps {
  document: DocumentDTO | null;
  onClose: () => void;
}

const DEFAULT_MAX_PAGES = 25;

function getInitialLanguage(document: DocumentDTO): OcrLanguage {
  const parsed = ocrLanguageSchema.safeParse(document.metadata?.ocrLanguage);
  return parsed.success ? parsed.data : 'eng';
}

/**
 * Accessible modal dialog to configure and trigger multi-language OCR re-processing on a PDF.
 */
export function RerunOcrModal({ document, onClose }: RerunOcrModalProps) {
  const reprocessMutation = useReprocessDocumentMutation();

  const [ocrLanguage, setOcrLanguage] = useState<OcrLanguage>('eng');
  const [maxPages, setMaxPages] = useState<string>(String(DEFAULT_MAX_PAGES));
  const [forceOcr, setForceOcr] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!document) return;
    setOcrLanguage(getInitialLanguage(document));
    setMaxPages(String(DEFAULT_MAX_PAGES));
    setForceOcr(true);
    setErrorMessage(null);
  }, [document]);

  useEffect(() => {
    if (!document) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!reprocessMutation.isPending) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [document, reprocessMutation.isPending, onClose]);

  if (!document) {
    return null;
  }

  const isScanned = document.metadata?.isScanned === true;
  const ocrTruncated = document.metadata?.ocrTruncated === true;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const trimmed = maxPages.trim();
    if (!/^\d+$/.test(trimmed)) {
      setErrorMessage('Max Pages must be a whole number between 1 and 100.');
      return;
    }

    const numericMaxPages = Number(trimmed);
    const parsed = reprocessDocumentSchema.safeParse({
      ocrLanguage,
      maxPages: numericMaxPages,
      forceOcr,
    });

    if (!parsed.success) {
      setErrorMessage(
        numericMaxPages < 1 || numericMaxPages > 100
          ? 'Max Pages must be a whole number between 1 and 100.'
          : (parsed.error.issues[0]?.message ?? 'Invalid OCR options.')
      );
      return;
    }

    try {
      await reprocessMutation.mutateAsync({
        documentId: document.id,
        payload: parsed.data,
      });
      onClose();
    } catch (err) {
      setErrorMessage(extractApiErrorMessage(err, 'Failed to start OCR re-processing.'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-20 bg-pitch/25"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rerun-ocr-title"
    >
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={() => {
          if (!reprocessMutation.isPending) {
            onClose();
          }
        }}
      />

      <div className="relative z-10 w-full max-w-md bg-surface border border-outline rounded-card p-32 flex flex-col gap-20">
        <header className="flex items-start justify-between gap-15 border-b border-outline pb-15">
          <div className="flex items-start gap-15 min-w-0">
            <span className="w-10 h-10 rounded-md bg-surface-subtle border border-outline text-on-surface flex items-center justify-center shrink-0">
              <ScanText className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id="rerun-ocr-title" className="font-t01 text-t01 text-on-surface">
                Re-run OCR
              </h2>
              <p
                title={document.originalFilename}
                className="font-t05 text-t05 text-on-surface-variant truncate mt-0.5"
              >
                {document.originalFilename}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={reprocessMutation.isPending}
            onClick={onClose}
            aria-label="Close Re-run OCR dialog"
            className="w-9 h-9 rounded-pill hover:bg-surface-subtle flex items-center justify-center text-on-surface transition-colors duration-instant ease-instant disabled:opacity-50 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {(isScanned || ocrTruncated) ? (
          <div className="rounded-md border border-outline bg-surface-subtle px-15 py-3 flex items-start gap-2.5 text-on-surface">
            <Info className="w-4 h-4 text-on-surface-variant shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex flex-col gap-1 font-t05 text-t05 text-on-surface-variant">
              {isScanned ? (
                <p>This PDF was detected as scanned and previously processed with OCR.</p>
              ) : null}
              {ocrTruncated ? (
                <p>Previous OCR stopped at the page limit. Increase Max Pages to extract more pages.</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-20">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="rerun-ocr-language"
              className="font-t05 text-t05 text-on-surface"
            >
              OCR Language
            </label>
            <select
              id="rerun-ocr-language"
              value={ocrLanguage}
              disabled={reprocessMutation.isPending}
              onChange={(e) => setOcrLanguage(e.target.value as OcrLanguage)}
              className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-t04 text-t04 focus-visible:outline-none focus-visible:border-outline-focus focus-visible:ring-1 focus-visible:ring-outline-focus disabled:opacity-50"
            >
              {OCR_LANGUAGE_OPTIONS.map((option) => (
                <option key={option.code} value={option.code}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="rerun-ocr-max-pages"
              className="font-t05 text-t05 text-on-surface"
            >
              Max Pages
            </label>
            <input
              id="rerun-ocr-max-pages"
              type="number"
              min={1}
              max={100}
              step={1}
              value={maxPages}
              disabled={reprocessMutation.isPending}
              onChange={(e) => {
                setMaxPages(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              className="w-full px-3 py-2 rounded-md bg-surface border border-outline text-on-surface font-mono text-mono-md tabular-nums focus-visible:outline-none focus-visible:border-outline-focus focus-visible:ring-1 focus-visible:ring-outline-focus disabled:opacity-50"
            />
            <span className="font-t05 text-t05 text-on-surface-variant">
              Enter a page limit from 1 to 100.
            </span>
          </div>

          <label
            htmlFor="rerun-ocr-force"
            className="flex items-start gap-2.5 cursor-pointer select-none"
          >
            <input
              id="rerun-ocr-force"
              type="checkbox"
              checked={forceOcr}
              disabled={reprocessMutation.isPending}
              onChange={(e) => setForceOcr(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded-xs border border-outline accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus focus-visible:ring-offset-2"
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-t04 text-t04-medium text-on-surface">Force OCR</span>
              <span className="font-t05 text-t05 text-on-surface-variant">
                Run OCR even if this PDF already contains embedded text.
              </span>
            </span>
          </label>

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-md border border-status-failed-border bg-status-failed-bg px-15 py-2.5 font-t05 text-t05 text-status-failed-text"
            >
              {errorMessage}
            </div>
          ) : null}

          <footer className="flex items-center justify-end gap-15 pt-15 border-t border-outline">
            <button
              type="button"
              disabled={reprocessMutation.isPending}
              onClick={onClose}
              className="px-20 py-2.5 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reprocessMutation.isPending}
              className="px-20 py-2.5 rounded-md bg-primary text-on-primary hover:bg-secondary font-t04 text-t04-medium transition-colors duration-instant ease-instant disabled:opacity-60 inline-flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus focus-visible:ring-offset-2"
            >
              {reprocessMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Starting...</span>
                </>
              ) : (
                'Start OCR'
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
