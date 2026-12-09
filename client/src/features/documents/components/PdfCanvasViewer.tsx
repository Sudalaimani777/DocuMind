import { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  RotateCw,
} from 'lucide-react';
import { cn } from '../../../core/lib/utils';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

const ZOOM_LEVELS = [0.75, 1, 1.25, 1.5] as const;

export interface PdfCanvasViewerProps {
  documentId: string;
  initialPage?: number;
  onSwitchToExtractedText: () => void;
}

function clampPage(page: number, numPages: number): number {
  if (numPages <= 0) return 1;
  return Math.min(Math.max(Math.trunc(page), 1), numPages);
}

/**
 * Renders PDF pages in-app onto a canvas using pdfjs-dist with page navigation and zoom controls.
 */
export function PdfCanvasViewer({
  documentId,
  initialPage,
  onSwitchToExtractedText,
}: PdfCanvasViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [scale, setScale] = useState<number>(1);
  const [isLoadingDoc, setIsLoadingDoc] = useState(true);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;

    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const pdfUrl = `${baseUrl}/documents/${documentId}/raw`;

    setIsLoadingDoc(true);
    setErrorMessage(null);
    setPdfDoc(null);
    setNumPages(0);

    const loadingTask = pdfjsLib.getDocument({
      url: pdfUrl,
      withCredentials: true,
    });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void doc.cleanup();
          return;
        }
        const total = Math.max(1, doc.numPages);
        const clamped = clampPage(initialPage ?? 1, total);
        setPdfDoc(doc);
        setNumPages(total);
        setCurrentPage(clamped);
        setPageInput(String(clamped));
        setIsLoadingDoc(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load PDF binary.';
        setErrorMessage(msg);
        setIsLoadingDoc(false);
      });

    return () => {
      cancelled = true;
      if (typeof loadingTask.destroy === 'function') {
        void loadingTask.destroy();
      }
    };
  }, [documentId, retryCount]);

  useEffect(() => {
    if (!pdfDoc || numPages <= 0 || initialPage === undefined) return;
    const clamped = clampPage(initialPage, numPages);
    setCurrentPage(clamped);
    setPageInput(String(clamped));
  }, [initialPage, pdfDoc, numPages]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    setIsRenderingPage(true);

    pdfDoc
      .getPage(currentPage)
      .then((page) => {
        if (cancelled || !canvasRef.current) return;
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const context = canvas.getContext('2d');
        if (!context) {
          throw new Error('Canvas 2D context is unavailable.');
        }

        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);

        renderTask = page.render({
          canvasContext: context,
          canvas,
          viewport,
        });

        return renderTask.promise;
      })
      .then(() => {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (
          err &&
          typeof err === 'object' &&
          'name' in err &&
          err.name === 'RenderingCancelledException'
        ) {
          return;
        }
        setErrorMessage('Failed to render PDF page.');
        setIsRenderingPage(false);
      });

    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [pdfDoc, currentPage, scale]);

  const goToPage = (nextPage: number) => {
    const clamped = clampPage(nextPage, numPages);
    setCurrentPage(clamped);
    setPageInput(String(clamped));
  };

  const commitPageInput = () => {
    const parsed = Number.parseInt(pageInput, 10);
    if (Number.isNaN(parsed)) {
      setPageInput(String(currentPage));
      return;
    }
    goToPage(parsed);
  };

  const citedPage =
    initialPage !== undefined && numPages > 0
      ? clampPage(initialPage, numPages)
      : initialPage;

  if (isLoadingDoc) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 py-12 text-on-surface-variant font-t04 text-t04">
        <Loader2 className="w-5 h-5 animate-spin text-on-surface" aria-hidden="true" />
        <span>Loading PDF document...</span>
      </div>
    );
  }

  if (errorMessage) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-md border border-status-failed-border bg-status-failed-bg p-5 flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle
              className="w-5 h-5 text-status-failed-text shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <h3 className="font-t04 text-t04-medium text-status-failed-text">
                Failed to load PDF preview
              </h3>
              <p className="font-t05 text-t05 text-status-failed-text/90">
                {errorMessage}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t05 text-t05 transition-colors duration-instant ease-instant"
            >
              <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
            <button
              type="button"
              onClick={onSwitchToExtractedText}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-on-surface text-surface hover:bg-pitch font-t05 text-t05 transition-colors duration-instant ease-instant"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Switch to Extracted Text</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col min-h-0">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 border-b border-outline bg-surface">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage <= 1}
            aria-label="Previous page"
            className="w-8 h-8 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors duration-instant ease-instant"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              commitPageInput();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="number"
              min={1}
              max={numPages}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={commitPageInput}
              aria-label="Current page"
              className="w-14 h-8 px-2 rounded-md border border-outline bg-surface text-center font-mono text-mono-sm text-on-surface tabular-nums focus:outline-none focus:border-outline-focus"
            />
            <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
              of {numPages}
            </span>
          </form>

          <button
            type="button"
            onClick={() => goToPage(currentPage + 1)}
            disabled={currentPage >= numPages}
            aria-label="Next page"
            className="w-8 h-8 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors duration-instant ease-instant"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-1" role="group" aria-label="Zoom level">
          {ZOOM_LEVELS.map((level) => {
            const pct = Math.round(level * 100);
            const active = scale === level;
            return (
              <button
                key={pct}
                type="button"
                onClick={() => setScale(level)}
                aria-pressed={active}
                className={cn(
                  'px-2.5 py-1 rounded-md border font-mono text-mono-sm tabular-nums transition-colors duration-instant ease-instant',
                  active
                    ? 'bg-on-surface text-surface border-on-surface'
                    : 'bg-surface text-on-surface border-outline hover:bg-surface-subtle'
                )}
              >
                {pct}%
              </button>
            );
          })}
        </div>
      </div>

      {/* Cited Page Banner */}
      {citedPage !== undefined ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-surface-accent-subtle border-b border-pdf-border">
          <span className="font-t05 text-t05 text-on-surface">
            Cited location: <strong className="font-semibold">Page {citedPage}</strong>
          </span>
          <button
            type="button"
            onClick={onSwitchToExtractedText}
            className="font-t05 text-t05 text-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus rounded-xs"
          >
            Switch to Extracted Text
          </button>
        </div>
      ) : null}

      {/* Canvas Viewport */}
      <div className="flex-1 overflow-auto bg-surface-subtle/60 p-6 flex justify-center items-start relative">
        {isRenderingPage ? (
          <div className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface border border-outline font-t05 text-t05 text-on-surface-variant">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            <span>Rendering...</span>
          </div>
        ) : null}
        <canvas
          ref={canvasRef}
          className="bg-surface border border-outline shadow-sm max-w-full h-auto"
        />
      </div>
    </div>
  );
}
