import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AxiosError, AxiosHeaders } from 'axios';
import { OCR_LANGUAGE_OPTIONS, type DocumentDTO } from '@documind/shared';
import { apiClient } from '../src/core/api/client';
import { useDocumentUploadStore } from '../src/features/documents/stores/useDocumentUploadStore';
import { useDocumentViewerStore } from '../src/features/documents/stores/useDocumentViewerStore';
import { RerunOcrModal } from '../src/features/documents/components/RerunOcrModal';
import { DocumentTable } from '../src/features/documents/components/DocumentTable';
import { ChunkInspectorDrawer } from '../src/features/documents/components/ChunkInspectorDrawer';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderWithProviders(ui: React.ReactElement, qc = createQueryClient()) {
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <MemoryRouter>{ui}</MemoryRouter>
      </QueryClientProvider>
    ),
  };
}

const BASE_PDF_DOC: DocumentDTO = {
  id: '11111111-1111-4111-8111-111111111111',
  userId: 'user-1',
  title: 'Scanned Contract',
  originalFilename: 'Scanned_Contract.pdf',
  fileType: 'pdf',
  fileSize: 1024 * 512,
  status: 'completed',
  chunkCount: 8,
  storageUrl: 'https://res.cloudinary.com/demo/raw/upload/scanned.pdf',
  createdAt: '2026-12-01T10:00:00.000Z',
};

const NON_PDF_DOC: DocumentDTO = {
  ...BASE_PDF_DOC,
  id: '22222222-2222-4222-8222-222222222222',
  title: 'Notes',
  originalFilename: 'Meeting_Notes.docx',
  fileType: 'docx',
};

const PROCESSING_PDF_DOC: DocumentDTO = {
  ...BASE_PDF_DOC,
  id: '33333333-3333-4333-8333-333333333333',
  title: 'Processing PDF',
  originalFilename: 'Processing_Report.pdf',
  status: 'processing',
};

const FAILED_PDF_DOC: DocumentDTO = {
  ...BASE_PDF_DOC,
  id: '44444444-4444-4444-8444-444444444444',
  title: 'Failed PDF',
  originalFilename: 'Failed_Scan.pdf',
  status: 'failed',
};

describe('RerunOcrModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useDocumentUploadStore.setState({
      queue: [],
      pendingSseEvents: [],
      duplicateNotice: null,
      inspectedDocumentId: null,
      deleteTarget: null,
    });
    useDocumentViewerStore.getState().closeViewer();
  });

  it('renders nothing when document is null', () => {
    renderWithProviders(<RerunOcrModal document={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders all 10 OCR language options and defaults maxPages to 25 and forceOcr to checked', () => {
    renderWithProviders(<RerunOcrModal document={BASE_PDF_DOC} onClose={vi.fn()} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');

    const languageSelect = within(dialog).getByLabelText(/ocr language/i) as HTMLSelectElement;
    const options = within(languageSelect).getAllByRole('option');
    expect(options).toHaveLength(10);
    for (const opt of OCR_LANGUAGE_OPTIONS) {
      expect(within(languageSelect).getByRole('option', { name: opt.label })).toHaveValue(opt.code);
    }
    expect(languageSelect).toHaveValue('eng');

    const maxPagesInput = within(dialog).getByLabelText(/max pages/i) as HTMLInputElement;
    expect(maxPagesInput).toHaveValue(25);

    const forceOcrCheckbox = within(dialog).getByLabelText(/force ocr/i) as HTMLInputElement;
    expect(forceOcrCheckbox).toBeChecked();

    expect(within(dialog).queryByText(/detected as scanned/i)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/stopped at the page limit/i)).not.toBeInTheDocument();
  });

  it('pre-selects valid metadata.ocrLanguage and falls back to eng when invalid', () => {
    const tamilDoc: DocumentDTO = {
      ...BASE_PDF_DOC,
      metadata: { ocrLanguage: 'tam' },
    };
    const { rerender } = renderWithProviders(
      <RerunOcrModal document={tamilDoc} onClose={vi.fn()} />
    );

    expect(screen.getByLabelText(/ocr language/i)).toHaveValue('tam');

    const invalidDoc: DocumentDTO = {
      ...BASE_PDF_DOC,
      metadata: { ocrLanguage: 'klingon' },
    };
    rerender(
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>
          <RerunOcrModal document={invalidDoc} onClose={vi.fn()} />
        </MemoryRouter>
      </QueryClientProvider>
    );

    expect(screen.getByLabelText(/ocr language/i)).toHaveValue('eng');
  });

  it('displays subtle notices when metadata.isScanned or metadata.ocrTruncated is true', () => {
    const scannedTruncatedDoc: DocumentDTO = {
      ...BASE_PDF_DOC,
      metadata: { isScanned: true, ocrTruncated: true },
    };

    renderWithProviders(<RerunOcrModal document={scannedTruncatedDoc} onClose={vi.fn()} />);

    expect(screen.getByText(/detected as scanned/i)).toBeInTheDocument();
    expect(screen.getByText(/stopped at the page limit/i)).toBeInTheDocument();
  });

  it('validates maxPages is an integer between 1 and 100 before submitting', async () => {
    const user = userEvent.setup();
    const postSpy = vi.spyOn(apiClient, 'post');

    renderWithProviders(<RerunOcrModal document={BASE_PDF_DOC} onClose={vi.fn()} />);

    const maxPagesInput = screen.getByLabelText(/max pages/i);
    const submitBtn = screen.getByRole('button', { name: /start ocr/i });

    await user.clear(maxPagesInput);
    await user.type(maxPagesInput, '0');
    await user.click(submitBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(/1 and 100/i);
    expect(postSpy).not.toHaveBeenCalled();

    await user.clear(maxPagesInput);
    await user.type(maxPagesInput, '101');
    await user.click(submitBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(/1 and 100/i);
    expect(postSpy).not.toHaveBeenCalled();
  });

  it('submits POST /documents/:id/reprocess, enqueues job for live tracking, and closes on success', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          jobId: 'job-ocr-99',
          documentId: BASE_PDF_DOC.id,
          status: 'pending',
          originalFilename: BASE_PDF_DOC.originalFilename,
          fileType: 'pdf',
          fileSize: BASE_PDF_DOC.fileSize,
        },
        timestamp: '2026-12-20T12:00:00.000Z',
      },
    });

    const qc = createQueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');

    renderWithProviders(<RerunOcrModal document={BASE_PDF_DOC} onClose={onClose} />, qc);

    await user.selectOptions(screen.getByLabelText(/ocr language/i), 'tam');
    const maxPagesInput = screen.getByLabelText(/max pages/i);
    await user.clear(maxPagesInput);
    await user.type(maxPagesInput, '40');
    await user.click(screen.getByLabelText(/force ocr/i)); // uncheck to verify false is sent
    await user.click(screen.getByRole('button', { name: /start ocr/i }));

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(`/documents/${BASE_PDF_DOC.id}/reprocess`, {
        ocrLanguage: 'tam',
        maxPages: 40,
        forceOcr: false,
      });
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    const queue = useDocumentUploadStore.getState().queue;
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      jobId: 'job-ocr-99',
      documentId: BASE_PDF_DOC.id,
      filename: BASE_PDF_DOC.originalFilename,
      fileSize: BASE_PDF_DOC.fileSize,
      stage: 'QUEUED',
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['documents'] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['jobs'] });
  });

  it('shows inline error on API failure and keeps modal open', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const apiErr = new AxiosError(
      'Bad Request',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      {
        status: 400,
        statusText: 'Bad Request',
        headers: new AxiosHeaders(),
        config: { headers: new AxiosHeaders() },
        data: {
          success: false,
          error: {
            code: 'BAD_REQUEST',
            message: 'Re-run OCR is only supported for PDF documents.',
          },
          timestamp: '2026-12-20T12:00:00.000Z',
        },
      }
    );
    vi.spyOn(apiClient, 'post').mockRejectedValueOnce(apiErr);

    renderWithProviders(<RerunOcrModal document={BASE_PDF_DOC} onClose={onClose} />);

    await user.click(screen.getByRole('button', { name: /start ocr/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Re-run OCR is only supported for PDF documents.'
    );
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape key and backdrop click', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    renderWithProviders(<RerunOcrModal document={BASE_PDF_DOC} onClose={onClose} />);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    const dialog = screen.getByRole('dialog');
    const backdrop = dialog.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(backdrop).toBeTruthy();
    await user.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('DocumentTable & ChunkInspectorDrawer OCR triggers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useDocumentUploadStore.setState({
      queue: [],
      pendingSseEvents: [],
      duplicateNotice: null,
      inspectedDocumentId: null,
      deleteTarget: null,
    });
  });

  it('DocumentTable renders Re-run OCR button only for completed or failed PDFs and opens modal', async () => {
    const user = userEvent.setup();

    renderWithProviders(
      <DocumentTable
        documents={[BASE_PDF_DOC, NON_PDF_DOC, PROCESSING_PDF_DOC, FAILED_PDF_DOC]}
        totalItems={4}
        page={1}
        totalPages={1}
        isLoading={false}
        searchQuery=""
        fileTypeFilter="all"
        statusFilter="all"
        genreFilter="all"
        tagFilter="all"
        availableTags={[]}
        onSearchChange={vi.fn()}
        onFileTypeChange={vi.fn()}
        onStatusChange={vi.fn()}
        onGenreChange={vi.fn()}
        onTagChange={vi.fn()}
        onPageChange={vi.fn()}
        onClearFilters={vi.fn()}
        onInspect={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
        onUploadClick={vi.fn()}
      />
    );

    // Non-PDF does not show Re-run OCR in kebab menu
    await user.click(
      screen.getByRole('button', { name: `More actions for ${NON_PDF_DOC.originalFilename}` })
    );
    expect(
      screen.queryByRole('menuitem', { name: `Re-run OCR for ${NON_PDF_DOC.originalFilename}` })
    ).not.toBeInTheDocument();

    // Processing PDF does not show Re-run OCR in kebab menu
    await user.click(
      screen.getByRole('button', { name: `More actions for ${PROCESSING_PDF_DOC.originalFilename}` })
    );
    expect(
      screen.queryByRole('menuitem', {
        name: `Re-run OCR for ${PROCESSING_PDF_DOC.originalFilename}`,
      })
    ).not.toBeInTheDocument();

    // Failed PDF shows Re-run OCR in kebab menu
    await user.click(
      screen.getByRole('button', { name: `More actions for ${FAILED_PDF_DOC.originalFilename}` })
    );
    expect(
      await screen.findByRole('menuitem', {
        name: `Re-run OCR for ${FAILED_PDF_DOC.originalFilename}`,
      })
    ).toBeInTheDocument();

    // Completed PDF shows Re-run OCR in kebab menu and opens modal
    await user.click(
      screen.getByRole('button', { name: `More actions for ${BASE_PDF_DOC.originalFilename}` })
    );
    const completedBtn = await screen.findByRole('menuitem', {
      name: `Re-run OCR for ${BASE_PDF_DOC.originalFilename}`,
    });
    expect(completedBtn).toBeInTheDocument();

    await user.click(completedBtn);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(BASE_PDF_DOC.originalFilename)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /start ocr/i })).toBeInTheDocument();
  });

  it('ChunkInspectorDrawer shows notices and Re-run OCR button for PDFs, and Escape closes modal before drawer', async () => {
    const user = userEvent.setup();
    const scannedPdf: DocumentDTO = {
      ...BASE_PDF_DOC,
      metadata: { isScanned: true, ocrTruncated: true, ocrLanguage: 'hin' },
    };

    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          document: scannedPdf,
          chunks: [],
        },
        timestamp: '2026-12-20T12:00:00.000Z',
      },
    });

    useDocumentUploadStore.setState({ inspectedDocumentId: scannedPdf.id });
    renderWithProviders(<ChunkInspectorDrawer />);

    expect(await screen.findByText(/detected as scanned/i)).toBeInTheDocument();
    expect(screen.getByText(/page limit/i)).toBeInTheDocument();

    const rerunBtn = screen.getByRole('button', { name: /re-run ocr/i });
    await user.click(rerunBtn);

    const dialogs = await screen.findAllByRole('dialog');
    expect(dialogs).toHaveLength(2);
    expect(screen.getByLabelText(/ocr language/i)).toHaveValue('hin');

    // First Escape closes only RerunOcrModal
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });
    expect(useDocumentUploadStore.getState().inspectedDocumentId).toBe(scannedPdf.id);

    // Second Escape closes ChunkInspectorDrawer
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('ChunkInspectorDrawer hides Re-run OCR button for non-PDF documents', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValue({
      data: {
        success: true,
        data: {
          document: NON_PDF_DOC,
          chunks: [],
        },
        timestamp: '2026-12-20T12:00:00.000Z',
      },
    });

    useDocumentUploadStore.setState({ inspectedDocumentId: NON_PDF_DOC.id });
    renderWithProviders(<ChunkInspectorDrawer />);

    expect(await screen.findByText(NON_PDF_DOC.originalFilename)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /re-run ocr/i })).not.toBeInTheDocument();
  });
});
