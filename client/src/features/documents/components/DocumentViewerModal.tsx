import { useEffect, useState } from 'react';
import { AlertCircle, Download, FileText, Loader2, X } from 'lucide-react';
import { cn } from '../../../core/lib/utils';
import { useDocumentDetailQuery } from '../hooks/useDocuments';
import { useDocumentViewerStore } from '../stores/useDocumentViewerStore';
import { formatCoordinates } from '../utils/formatters';
import { FormatBadge } from './FormatBadge';
import { PdfCanvasViewer } from './PdfCanvasViewer';
import { StructuredCoordinateViewer } from './StructuredCoordinateViewer';

type PdfViewMode = 'document' | 'text';

/**
 * Global modal overlay for inspecting documents and jumping directly to cited coordinates.
 */
export function DocumentViewerModal() {
  const isOpen = useDocumentViewerStore((s) => s.isOpen);
  const documentId = useDocumentViewerStore((s) => s.documentId);
  const targetChunkId = useDocumentViewerStore((s) => s.targetChunkId);
  const targetCoordinates = useDocumentViewerStore((s) => s.targetCoordinates);
  const closeViewer = useDocumentViewerStore((s) => s.closeViewer);

  const [pdfViewMode, setPdfViewMode] = useState<PdfViewMode>('document');

  const { data, isLoading, isError } = useDocumentDetailQuery(isOpen ? documentId : null);

  useEffect(() => {
    setPdfViewMode('document');
  }, [documentId, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeViewer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, closeViewer]);

  if (!isOpen || !documentId) {
    return null;
  }

  const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
  const downloadUrl = `${baseUrl}/documents/${documentId}/raw?download=true`;
  const doc = data?.document;
  const isPdf = doc?.fileType === 'pdf';
  const isCompleted = doc?.status === 'completed';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-pitch/30"
      role="dialog"
      aria-modal="true"
      aria-labelledby="document-viewer-title"
    >
      <div className="fixed inset-0" onClick={closeViewer} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-5xl h-[88vh] bg-surface border border-outline rounded-md flex flex-col overflow-hidden">
        {/* Modal Header */}
        <header className="px-4 py-3 border-b border-outline bg-surface flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {doc ? <FormatBadge fileType={doc.fileType} /> : null}
            <h2
              id="document-viewer-title"
              className="font-t03 text-t03 text-on-surface truncate"
            >
              {doc ? doc.title || doc.originalFilename : 'Loading document...'}
            </h2>
            {targetCoordinates ? (
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-pill border border-pdf-border bg-surface-accent-subtle text-pdf-text font-t05 text-t05 shrink-0">
                {formatCoordinates(targetCoordinates)}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isPdf && isCompleted ? (
              <div
                className="inline-flex rounded-md border border-outline p-0.5 bg-surface-subtle/60"
                role="group"
                aria-label="PDF view mode"
              >
                <button
                  type="button"
                  onClick={() => setPdfViewMode('document')}
                  aria-pressed={pdfViewMode === 'document'}
                  className={cn(
                    'px-2.5 py-1 rounded-xs font-t05 text-t05 transition-colors duration-instant ease-instant',
                    pdfViewMode === 'document'
                      ? 'bg-surface text-on-surface border border-outline'
                      : 'text-on-surface-variant hover:text-on-surface'
                  )}
                >
                  Document
                </button>
                <button
                  type="button"
                  onClick={() => setPdfViewMode('text')}
                  aria-pressed={pdfViewMode === 'text'}
                  className={cn(
                    'px-2.5 py-1 rounded-xs font-t05 text-t05 transition-colors duration-instant ease-instant',
                    pdfViewMode === 'text'
                      ? 'bg-surface text-on-surface border border-outline'
                      : 'text-on-surface-variant hover:text-on-surface'
                  )}
                >
                  Extracted Text
                </button>
              </div>
            ) : null}

            <a
              href={downloadUrl}
              download
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t05 text-t05 transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download Original</span>
            </a>

            <button
              type="button"
              onClick={closeViewer}
              aria-label="Close viewer"
              className="w-8 h-8 rounded-pill hover:bg-surface-subtle flex items-center justify-center text-on-surface transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-surface">
          {isLoading ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-on-surface-variant font-t04 text-t04">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Loading document viewer...</span>
            </div>
          ) : isError || !data ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="max-w-md w-full rounded-md border border-status-failed-border bg-status-failed-bg p-4 flex items-center gap-2.5 font-t04 text-t04 text-status-failed-text">
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Could not load document details.</span>
              </div>
            </div>
          ) : !isCompleted ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="max-w-md w-full rounded-md border border-outline bg-surface-subtle/50 p-5 flex items-start gap-3">
                <FileText className="w-5 h-5 text-on-surface-variant shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex flex-col gap-1">
                  <h3 className="font-t04 text-t04-medium text-on-surface">
                    Preview unavailable
                  </h3>
                  <p className="font-t05 text-t05 text-on-surface-variant">
                    {data.document.status === 'failed'
                      ? 'Document processing failed. You can still download the original file.'
                      : `Document is currently ${data.document.status}. Preview will be available once indexing completes.`}
                  </p>
                </div>
              </div>
            </div>
          ) : isPdf && pdfViewMode === 'document' ? (
            <PdfCanvasViewer
              documentId={data.document.id}
              initialPage={targetCoordinates?.pageNumber}
              onSwitchToExtractedText={() => setPdfViewMode('text')}
            />
          ) : (
            <div className="flex-1 overflow-y-auto p-4">
              <StructuredCoordinateViewer
                document={data.document}
                chunks={data.chunks}
                targetChunkId={targetChunkId}
                targetCoordinates={targetCoordinates}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
