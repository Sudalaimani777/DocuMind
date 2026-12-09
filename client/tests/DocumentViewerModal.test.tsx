import { describe, it, expect, beforeEach, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DocumentChunkDTO, DocumentDTO } from '@documind/shared';
import * as pdfjsLib from 'pdfjs-dist';
import { DocumentViewerModal } from '../src/features/documents/components/DocumentViewerModal';
import { useDocumentViewerStore } from '../src/features/documents/stores/useDocumentViewerStore';
import { apiClient } from '../src/core/api/client';

const { mockGetDocument, mockRender, mockGetPage, mockDestroy } = vi.hoisted(() => {
  const renderFn = vi.fn(() => ({
    promise: Promise.resolve(),
    cancel: vi.fn(),
  }));
  const getPageFn = vi.fn(async () => ({
    getViewport: ({ scale }: { scale: number }) => ({
      width: 600 * scale,
      height: 800 * scale,
    }),
    render: renderFn,
  }));
  const destroyFn = vi.fn(async () => undefined);
  const getDocumentFn = vi.fn(() => ({
    promise: Promise.resolve({
      numPages: 5,
      getPage: getPageFn,
      destroy: destroyFn,
    }),
    destroy: vi.fn(),
  }));

  return {
    mockGetDocument: getDocumentFn,
    mockRender: renderFn,
    mockGetPage: getPageFn,
    mockDestroy: destroyFn,
  };
});

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: { workerSrc: '' },
  getDocument: mockGetDocument,
}));

function renderModal() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={qc}>
      <DocumentViewerModal />
    </QueryClientProvider>
  );
}

const PDF_DOC: DocumentDTO = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'user-1',
  title: 'Annual Security Report',
  originalFilename: 'annual-security-report.pdf',
  fileType: 'pdf',
  fileSize: 102400,
  status: 'completed',
  chunkCount: 2,
  storageUrl: 'https://res.cloudinary.com/demo/raw/upload/annual.pdf',
  createdAt: '2026-12-09T00:00:00.000Z',
};

const PDF_CHUNKS: DocumentChunkDTO[] = [
  {
    id: 'chunk-p1',
    documentId: PDF_DOC.id,
    chunkIndex: 0,
    content: 'Executive summary on page 1.',
    coordinates: { pageNumber: 1 },
  },
  {
    id: 'chunk-p3',
    documentId: PDF_DOC.id,
    chunkIndex: 1,
    content: 'Zero trust controls verified on page 3.',
    coordinates: { pageNumber: 3 },
  },
];

describe('DocumentViewerModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();
    HTMLCanvasElement.prototype.getContext = vi.fn(
      () => ({}) as unknown as CanvasRenderingContext2D
    );

    mockGetDocument.mockImplementation(() => ({
      promise: Promise.resolve({
        numPages: 5,
        getPage: mockGetPage,
        destroy: mockDestroy,
      }),
      destroy: vi.fn(),
    }));

    useDocumentViewerStore.getState().closeViewer();
  });

  it('opens via useDocumentViewerStore and closes on Escape key and Close button', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: { document: PDF_DOC, chunks: PDF_CHUNKS },
      },
    });

    renderModal();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    useDocumentViewerStore.getState().openViewer({
      documentId: PDF_DOC.id,
      chunkId: 'chunk-p3',
      coordinates: { pageNumber: 3 },
    });

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(await screen.findByText('Annual Security Report')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    useDocumentViewerStore.getState().openViewer({
      documentId: PDF_DOC.id,
    });
    await screen.findByRole('dialog');

    const closeBtn = screen.getByRole('button', { name: /close viewer/i });
    await userEvent.click(closeBtn);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('renders Download Original link pointing to /api/v1/documents/:id/raw?download=true', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: { document: PDF_DOC, chunks: PDF_CHUNKS },
      },
    });

    useDocumentViewerStore.getState().openViewer({ documentId: PDF_DOC.id });
    renderModal();

    const downloadLink = await screen.findByRole('link', { name: /download original/i });
    expect(downloadLink).toHaveAttribute(
      'href',
      `/api/v1/documents/${PDF_DOC.id}/raw?download=true`
    );
  });

  it('clamps PDF initialPage to 1..numPages and allows toggling to Extracted Text', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: { document: PDF_DOC, chunks: PDF_CHUNKS },
      },
    });

    useDocumentViewerStore.getState().openViewer({
      documentId: PDF_DOC.id,
      chunkId: 'chunk-p3',
      coordinates: { pageNumber: 99 },
    });

    renderModal();

    await waitFor(() => {
      expect(pdfjsLib.getDocument).toHaveBeenCalledWith(
        expect.objectContaining({
          url: `/api/v1/documents/${PDF_DOC.id}/raw`,
          withCredentials: true,
        })
      );
    });

    const pageInput = (await screen.findByLabelText(/current page/i)) as HTMLInputElement;
    await waitFor(() => {
      expect(pageInput.value).toBe('5');
    });
    expect(mockGetPage).toHaveBeenCalledWith(5);
    expect(mockRender).toHaveBeenCalled();

    const extractedTextBtn = screen.getByRole('button', { name: /^extracted text$/i });
    await userEvent.click(extractedTextBtn);

    expect(await screen.findByText(/Zero trust controls verified on page 3/i)).toBeInTheDocument();
    expect(screen.getByTestId('chunk-card-chunk-p3')).toHaveAttribute('data-highlighted', 'true');
  });

  it('shows Retry and Switch to Extracted Text fallback when PDF loading fails', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: { document: PDF_DOC, chunks: PDF_CHUNKS },
      },
    });

    mockGetDocument.mockImplementationOnce(() => ({
      promise: Promise.reject(new Error('502 Bad Gateway')),
      destroy: vi.fn(),
    }));

    useDocumentViewerStore.getState().openViewer({
      documentId: PDF_DOC.id,
      chunkId: 'chunk-p3',
      coordinates: { pageNumber: 3 },
    });

    renderModal();

    expect(await screen.findByText(/failed to load pdf/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
    const switchBtn = screen.getByRole('button', { name: /switch to extracted text/i });

    await userEvent.click(switchBtn);
    expect(await screen.findByText(/Zero trust controls verified on page 3/i)).toBeInTheDocument();
  });

  it('shows a clear status notice for non-completed documents', async () => {
    const pendingDoc: DocumentDTO = {
      ...PDF_DOC,
      id: '22222222-2222-4222-8222-222222222222',
      status: 'processing',
      chunkCount: 0,
    };

    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: { document: pendingDoc, chunks: [] },
      },
    });

    useDocumentViewerStore.getState().openViewer({ documentId: pendingDoc.id });
    renderModal();

    expect(await screen.findByText(/currently processing/i)).toBeInTheDocument();
    expect(mockGetDocument).not.toHaveBeenCalled();
  });
});
