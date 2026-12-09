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
    vi.spyOn(dashboardApi, 'fetchRagAnalytics').mockResolvedValue({
      totalQueries: 0,
      groundedRatePercent: 0,
      refusalRatePercent: 0,
      avgSimilarityPercent: 0,
      avgFirstTokenMs: 0,
      avgTotalMs: 0,
      feedback: { up: 0, down: 0, satisfactionPercent: null },
      providerBreakdown: { ollama: 0, gemini: 0 },
      dailyTrend: [],
    });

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

  it('renders RagAnalyticsSection with KPIs and Ollama/Gemini provider split when queries exist', async () => {
    vi.spyOn(dashboardApi, 'fetchDashboardStats').mockResolvedValue({
      totalDocuments: 2,
      totalChunks: 40,
      totalStorageBytes: 1024,
      formatDistribution: { pdf: 2, docx: 0, xlsx: 0, pptx: 0, md: 0, txt: 0, csv: 0 },
      genreDistribution: {
        Technology: 2,
        Science: 0,
        Finance: 0,
        Legal: 0,
        Operations: 0,
        General: 0,
      },
      queueMetrics: { queued: 0, active: 0, failed: 0, activeJobs: [] },
    });
    vi.spyOn(dashboardApi, 'fetchDashboardActivity').mockResolvedValue([]);
    vi.spyOn(dashboardApi, 'fetchRagAnalytics').mockResolvedValue({
      totalQueries: 20,
      groundedRatePercent: 85,
      refusalRatePercent: 15,
      avgSimilarityPercent: 78,
      avgFirstTokenMs: 320,
      avgTotalMs: 1450,
      feedback: { up: 9, down: 1, satisfactionPercent: 90 },
      providerBreakdown: { ollama: 12, gemini: 8 },
      dailyTrend: [
        { date: '2026-12-03', queries: 2, grounded: 2, refusals: 0 },
        { date: '2026-12-04', queries: 3, grounded: 2, refusals: 1 },
        { date: '2026-12-05', queries: 4, grounded: 4, refusals: 0 },
        { date: '2026-12-06', queries: 2, grounded: 1, refusals: 1 },
        { date: '2026-12-07', queries: 3, grounded: 3, refusals: 0 },
        { date: '2026-12-08', queries: 4, grounded: 3, refusals: 1 },
        { date: '2026-12-09', queries: 2, grounded: 2, refusals: 0 },
      ],
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText('Grounded Rate')).toBeInTheDocument();
    });

    expect(screen.getByText('RAG Quality & Usage')).toBeInTheDocument();
    expect(screen.getByText('85%')).toBeInTheDocument();

    expect(screen.getByText('Avg Similarity')).toBeInTheDocument();
    expect(screen.getByText('78%')).toBeInTheDocument();

    expect(screen.getByText('Avg Latency')).toBeInTheDocument();
    expect(screen.getByText('1450 ms')).toBeInTheDocument();

    expect(screen.getByText('Satisfaction Rate')).toBeInTheDocument();
    expect(screen.getByText('90%')).toBeInTheDocument();

    expect(screen.getByText('Ollama')).toBeInTheDocument();
    expect(screen.getByText('Gemini')).toBeInTheDocument();
    expect(screen.getByText('12 · 60%')).toBeInTheDocument();
    expect(screen.getByText('8 · 40%')).toBeInTheDocument();
  });

  it('renders a clean empty state in RagAnalyticsSection when totalQueries is 0', async () => {
    vi.spyOn(dashboardApi, 'fetchDashboardStats').mockResolvedValue({
      totalDocuments: 0,
      totalChunks: 0,
      totalStorageBytes: 0,
      formatDistribution: { pdf: 0, docx: 0, xlsx: 0, pptx: 0, md: 0, txt: 0, csv: 0 },
      genreDistribution: {
        Technology: 0,
        Science: 0,
        Finance: 0,
        Legal: 0,
        Operations: 0,
        General: 0,
      },
      queueMetrics: { queued: 0, active: 0, failed: 0, activeJobs: [] },
    });
    vi.spyOn(dashboardApi, 'fetchDashboardActivity').mockResolvedValue([]);
    vi.spyOn(dashboardApi, 'fetchRagAnalytics').mockResolvedValue({
      totalQueries: 0,
      groundedRatePercent: 0,
      refusalRatePercent: 0,
      avgSimilarityPercent: 0,
      avgFirstTokenMs: 0,
      avgTotalMs: 0,
      feedback: { up: 0, down: 0, satisfactionPercent: null },
      providerBreakdown: { ollama: 0, gemini: 0 },
      dailyTrend: [
        { date: '2026-12-03', queries: 0, grounded: 0, refusals: 0 },
        { date: '2026-12-04', queries: 0, grounded: 0, refusals: 0 },
        { date: '2026-12-05', queries: 0, grounded: 0, refusals: 0 },
        { date: '2026-12-06', queries: 0, grounded: 0, refusals: 0 },
        { date: '2026-12-07', queries: 0, grounded: 0, refusals: 0 },
        { date: '2026-12-08', queries: 0, grounded: 0, refusals: 0 },
        { date: '2026-12-09', queries: 0, grounded: 0, refusals: 0 },
      ],
    });

    renderDashboard();

    await waitFor(() => {
      expect(screen.getByText(/No RAG queries recorded in the last 7 days/i)).toBeInTheDocument();
    });

    expect(screen.getByText('RAG Quality & Usage')).toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });
});
