import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import DashboardView from '../src/features/dashboard/views/DashboardView';
import * as dashboardApi from '../src/features/dashboard/api/dashboard.api';
import { useDocumentUploadStore } from '../src/features/documents/stores/useDocumentUploadStore';

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardView />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('DashboardView', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useDocumentUploadStore.setState({ queue: [] });
  });

  it('renders Dashboard KPIs, AI genre and file type charts, live processing status, and detail drawer', async () => {
    const user = userEvent.setup();
    vi.spyOn(dashboardApi, 'fetchDashboardStats').mockResolvedValue({
      totalDocuments: 8,
      totalChunks: 320,
      totalStorageBytes: 2 * 1024 * 1024,
      formatDistribution: { pdf: 5, docx: 2, xlsx: 1, pptx: 0, md: 2, txt: 1, csv: 3 },
      genreDistribution: {
        Technology: 3,
        Science: 2,
        Finance: 1,
        Legal: 1,
        Operations: 0,
        General: 1,
      },
      queueMetrics: { queued: 0, active: 1, failed: 0, activeJobs: [] },
    });
    vi.spyOn(dashboardApi, 'fetchDashboardActivity').mockResolvedValue([
      {
        id: 'doc-1',
        type: 'upload',
        title: 'Scanned Contract.pdf',
        status: 'completed',
        subtitle: 'PDF',
        timestamp: '2026-11-27T10:00:00.000Z',
      },
      {
        id: 'chat-1',
        type: 'chat',
        title: 'Indemnity Cap Query',
        status: 'completed',
        subtitle: 'RAG Session',
        timestamp: '2026-11-27T11:00:00.000Z',
      },
    ]);

    useDocumentUploadStore.setState({
      queue: [
        {
          id: 'local-1',
          filename: 'Annual-Report.pdf',
          fileSize: 1024,
          stage: 'EXTRACTING',
          progress: 32,
        },
      ],
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('320')).toBeInTheDocument();
    });

    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByText('Documents by Topic')).toBeInTheDocument();
    expect(screen.getByText('Documents by File Type')).toBeInTheDocument();
    expect(screen.getByText('Markdown')).toBeInTheDocument();
    expect(screen.getByText('Plain Text')).toBeInTheDocument();
    expect(screen.getByText('CSV')).toBeInTheDocument();
    expect(screen.getByText('Technology')).toBeInTheDocument();
    expect(screen.getByText('2.0 MB')).toBeInTheDocument();
    expect(screen.queryByText('Processing Documents')).not.toBeInTheDocument();
    expect(screen.queryByText('Annual-Report.pdf')).not.toBeInTheDocument();
    expect(screen.getByText('Scanned Contract.pdf')).toBeInTheDocument();
    expect(screen.getByText('Indemnity Cap Query')).toBeInTheDocument();

    await user.click(screen.getByText('Scanned Contract.pdf'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Open in Documents')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
