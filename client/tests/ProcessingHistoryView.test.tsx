import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ProcessingJobDTO } from '@documind/shared';
import { ProcessingHistoryView } from '../src/features/documents/views/ProcessingHistoryView';
import { useDocumentViewerStore } from '../src/features/documents/stores/useDocumentViewerStore';
import { apiClient } from '../src/core/api/client';

function renderProcessingHistory() {
  const qc = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={['/jobs']}>
        <ProcessingHistoryView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const COMPLETED_JOB: ProcessingJobDTO = {
  id: 'job-completed-1',
  documentId: 'doc-1',
  originalFilename: 'Quarterly_Report.pdf',
  fileType: 'pdf',
  status: 'completed',
  stage: 'COMPLETED',
  progress: 100,
  attemptCount: 1,
  createdAt: '2026-12-10T10:00:00.000Z',
  startedAt: '2026-12-10T10:00:01.000Z',
  completedAt: '2026-12-10T10:00:05.500Z',
};

const ACTIVE_JOB: ProcessingJobDTO = {
  id: 'job-active-1',
  documentId: 'doc-2',
  originalFilename: 'Architecture_Spec.docx',
  fileType: 'docx',
  status: 'active',
  stage: 'CHUNKING',
  progress: 55,
  attemptCount: 1,
  createdAt: '2026-12-10T10:05:00.000Z',
  startedAt: '2026-12-10T10:05:01.000Z',
  completedAt: null,
};

const FAILED_JOB: ProcessingJobDTO = {
  id: 'job-failed-1',
  documentId: 'doc-3',
  originalFilename: 'Corrupt_Ledger.xlsx',
  fileType: 'xlsx',
  status: 'failed',
  stage: 'FAILED',
  progress: 30,
  attemptCount: 3,
  errorLog: 'Error: Invalid ZIP header in spreadsheet payload',
  createdAt: '2026-12-10T09:50:00.000Z',
  startedAt: '2026-12-10T09:50:01.000Z',
  completedAt: '2026-12-10T09:50:03.000Z',
};

function mockJobsResponse(items: ProcessingJobDTO[]) {
  return {
    data: {
      success: true,
      data: {
        items,
        pagination: {
          totalItems: items.length,
          totalPages: 1,
          currentPage: 1,
          limit: 20,
        },
      },
      timestamp: '2026-12-10T10:10:00.000Z',
    },
  };
}

describe('ProcessingHistoryView (Processing History & Job Observability)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders job list with filename, format badge, stage/status, progress %, attempt count, and duration', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      mockJobsResponse([COMPLETED_JOB, ACTIVE_JOB, FAILED_JOB])
    );

    renderProcessingHistory();

    expect(await screen.findByText('Quarterly_Report.pdf')).toBeInTheDocument();
    expect(screen.getByText('Architecture_Spec.docx')).toBeInTheDocument();
    expect(screen.getByText('Corrupt_Ledger.xlsx')).toBeInTheDocument();

    expect(screen.getByText('PDF')).toBeInTheDocument();
    expect(screen.getByText('DOCX')).toBeInTheDocument();
    expect(screen.getByText('XLSX')).toBeInTheDocument();

    expect(screen.getByText('COMPLETED')).toBeInTheDocument();
    expect(screen.getByText('CHUNKING')).toBeInTheDocument();
    expect(screen.getByText('FAILED')).toBeInTheDocument();

    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('55%')).toBeInTheDocument();
    expect(screen.getByText('30%')).toBeInTheDocument();

    const failedRow = screen.getByText('Corrupt_Ledger.xlsx').closest('tr')!;
    expect(within(failedRow).getByText('3')).toBeInTheDocument();
    expect(screen.getByText('4.5s')).toBeInTheDocument();
    expect(screen.getByText('2.0s')).toBeInTheDocument();
  });

  it('filters jobs by status tab (All, Active, Failed, Completed)', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      mockJobsResponse([COMPLETED_JOB, ACTIVE_JOB, FAILED_JOB])
    );

    renderProcessingHistory();

    expect(await screen.findByText('Quarterly_Report.pdf')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /active/i }));
    expect(screen.getByText('Architecture_Spec.docx')).toBeInTheDocument();
    expect(screen.queryByText('Quarterly_Report.pdf')).not.toBeInTheDocument();
    expect(screen.queryByText('Corrupt_Ledger.xlsx')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /failed/i }));
    expect(screen.getByText('Corrupt_Ledger.xlsx')).toBeInTheDocument();
    expect(screen.queryByText('Architecture_Spec.docx')).not.toBeInTheDocument();
    expect(screen.queryByText('Quarterly_Report.pdf')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /completed/i }));
    expect(screen.getByText('Quarterly_Report.pdf')).toBeInTheDocument();
    expect(screen.queryByText('Architecture_Spec.docx')).not.toBeInTheDocument();
    expect(screen.queryByText('Corrupt_Ledger.xlsx')).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /all/i }));
    expect(screen.getByText('Quarterly_Report.pdf')).toBeInTheDocument();
    expect(screen.getByText('Architecture_Spec.docx')).toBeInTheDocument();
    expect(screen.getByText('Corrupt_Ledger.xlsx')).toBeInTheDocument();
  });

  it('expands errorLog for failed jobs and calls POST /jobs/:id/retry when clicking Retry', async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, 'get').mockResolvedValue(mockJobsResponse([FAILED_JOB]));
    const postSpy = vi.spyOn(apiClient, 'post').mockResolvedValueOnce({
      data: {
        success: true,
        data: { jobId: FAILED_JOB.id, status: 'queued' },
        timestamp: '2026-12-10T10:12:00.000Z',
      },
    });

    renderProcessingHistory();

    expect(await screen.findByText('Corrupt_Ledger.xlsx')).toBeInTheDocument();
    expect(
      screen.queryByText('Error: Invalid ZIP header in spreadsheet payload')
    ).not.toBeInTheDocument();

    const expandButton = screen.getByRole('button', {
      name: /view error.*Corrupt_Ledger\.xlsx/i,
    });
    await user.click(expandButton);

    expect(
      await screen.findByText('Error: Invalid ZIP header in spreadsheet payload')
    ).toBeInTheDocument();

    const retryButton = screen.getByRole('button', {
      name: /retry.*Corrupt_Ledger\.xlsx/i,
    });
    await user.click(retryButton);

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledWith(`/jobs/${FAILED_JOB.id}/retry`);
    });
  });

  it('renders empty state when there are no processing jobs', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(mockJobsResponse([]));

    renderProcessingHistory();

    expect(await screen.findByText(/no processing jobs yet/i)).toBeInTheDocument();
  });

  it('renders error state with retry button and refetches on click', async () => {
    const user = userEvent.setup();
    const getSpy = vi
      .spyOn(apiClient, 'get')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(mockJobsResponse([COMPLETED_JOB]));

    renderProcessingHistory();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText(/unable to load processing jobs/i)).toBeInTheDocument();

    const retryBtn = screen.getByRole('button', { name: /retry/i });
    await user.click(retryBtn);

    expect(await screen.findByText('Quarterly_Report.pdf')).toBeInTheDocument();
    expect(getSpy).toHaveBeenCalledTimes(2);
  });

  it('opens the document viewer when clicking View on a completed job and shows em-dash on active jobs', async () => {
    const user = userEvent.setup();
    useDocumentViewerStore.getState().closeViewer();
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce(
      mockJobsResponse([COMPLETED_JOB, ACTIVE_JOB])
    );

    renderProcessingHistory();

    const viewBtn = await screen.findByRole('button', {
      name: /view document.*Quarterly_Report\.pdf/i,
    });
    await user.click(viewBtn);

    expect(useDocumentViewerStore.getState().isOpen).toBe(true);
    expect(useDocumentViewerStore.getState().documentId).toBe(COMPLETED_JOB.documentId);

    const activeRow = screen.getByText('Architecture_Spec.docx').closest('tr')!;
    expect(within(activeRow).getByText('—')).toBeInTheDocument();
  });
});
