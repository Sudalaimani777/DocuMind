import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Loader2,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type { ProcessingJobDTO } from '@documind/shared';
import { cn } from '../../../core/lib/utils';
import { FormatBadge, FormatIcon } from '../components/FormatBadge';
import { useProcessingJobsQuery, useRetryJobMutation } from '../hooks/useDocuments';
import { useDocumentViewerStore } from '../stores/useDocumentViewerStore';

type JobStatusFilter = 'all' | 'active' | 'failed' | 'completed';

const DEFAULT_PAGE_LIMIT = 20;
const SKELETON_ROWS = [1, 2, 3, 4];

const STATUS_TABS: Array<{ id: JobStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'failed', label: 'Failed' },
  { id: 'completed', label: 'Completed' },
];

const STAGE_STYLE_MAP: Record<
  string,
  { pillClass: string; Icon: typeof Clock; spin?: boolean }
> = {
  QUEUED: {
    pillClass: 'bg-gray-100 text-gray-700 border-gray-200',
    Icon: Clock,
  },
  EXTRACTING: {
    pillClass: 'bg-blue-50 text-blue-700 border-blue-200',
    Icon: Loader2,
    spin: true,
  },
  CHUNKING: {
    pillClass: 'bg-blue-50 text-blue-700 border-blue-200',
    Icon: Loader2,
    spin: true,
  },
  EMBEDDING: {
    pillClass: 'bg-purple-50 text-purple-700 border-purple-200',
    Icon: Loader2,
    spin: true,
  },
  COMPLETED: {
    pillClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Icon: CheckCircle2,
  },
  FAILED: {
    pillClass: 'bg-rose-50 text-rose-700 border-rose-200',
    Icon: AlertCircle,
  },
};

function matchesStatusFilter(job: ProcessingJobDTO, filter: JobStatusFilter): boolean {
  if (filter === 'all') return true;
  const stage = job.stage.toUpperCase();
  const status = job.status.toLowerCase();
  if (filter === 'failed') return status === 'failed' || stage === 'FAILED';
  if (filter === 'completed') return status === 'completed' || stage === 'COMPLETED';
  return (
    status === 'active' ||
    status === 'queued' ||
    (stage !== 'COMPLETED' && stage !== 'FAILED')
  );
}

function formatDuration(
  startedAt?: string | null,
  completedAt?: string | null
): string {
  if (!startedAt) return '—';
  const startMs = new Date(startedAt).getTime();
  if (Number.isNaN(startMs)) return '—';

  if (!completedAt) return 'Running';
  const endMs = new Date(completedAt).getTime();
  if (Number.isNaN(endMs) || endMs < startMs) return '—';

  const diffMs = endMs - startMs;
  if (diffMs < 1000) return `${diffMs}ms`;
  const totalSec = diffMs / 1000;
  if (totalSec < 60) return `${totalSec.toFixed(1)}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  return `${mins}m ${secs}s`;
}

function JobStageBadge({ stage }: { stage: string }) {
  const normalized = stage.toUpperCase();
  const cfg = STAGE_STYLE_MAP[normalized] ?? STAGE_STYLE_MAP.QUEUED;
  const Icon = cfg.Icon;

  return (
    <span
      title={normalized}
      className={cn(
        'inline-flex items-center justify-center w-7 h-7 rounded-pill border',
        cfg.pillClass
      )}
    >
      <Icon
        className={cn('w-3.5 h-3.5', cfg.spin ? 'animate-spin' : undefined)}
        aria-hidden="true"
      />
      <span className="sr-only">{normalized}</span>
    </span>
  );
}

/**
 * Processing History & Job Observability view (/jobs).
 */
export function ProcessingHistoryView() {
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<JobStatusFilter>('all');
  const [expandedJobIds, setExpandedJobIds] = useState<Record<string, boolean>>({});

  const jobsQuery = useProcessingJobsQuery({ page, limit: DEFAULT_PAGE_LIMIT });
  const retryMutation = useRetryJobMutation();
  const openViewer = useDocumentViewerStore((s) => s.openViewer);

  const allJobs = jobsQuery.data?.items ?? [];
  const totalItems = jobsQuery.data?.pagination.totalItems ?? allJobs.length;
  const currentPage = jobsQuery.data?.pagination.currentPage ?? page;
  const totalPages = jobsQuery.data?.pagination.totalPages ?? 1;

  const visibleJobs = allJobs.filter((job) =>
    matchesStatusFilter(job, statusFilter)
  );

  const toggleExpand = (jobId: string) => {
    setExpandedJobIds((prev) => ({ ...prev, [jobId]: !prev[jobId] }));
  };

  return (
    <>
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-t01 text-t01 text-on-surface tracking-tight text-balance">
            Processing Jobs
          </h1>
          <p className="font-t04 text-t04 text-on-surface-variant text-pretty">
            Monitor document ingestion stages, processing durations, and retry failed jobs.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void jobsQuery.refetch()}
          disabled={jobsQuery.isFetching}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t05 text-t05 transition-colors duration-instant ease-instant self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-50"
        >
          <RefreshCw
            className={cn('w-3.5 h-3.5', jobsQuery.isFetching ? 'animate-spin' : undefined)}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </section>

      <section
        aria-label="Processing Jobs"
        className="bg-surface border border-outline rounded-md flex flex-col"
      >
        {/* Status Filter Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border-b border-outline">
          <div
            role="tablist"
            aria-label="Filter jobs by status"
            className="inline-flex items-center gap-1 p-1 rounded-md bg-surface-subtle/60 border border-outline self-start"
          >
            {STATUS_TABS.map((tab) => {
              const isSelected = statusFilter === tab.id;
              const count = allJobs.filter((j) =>
                matchesStatusFilter(j, tab.id)
              ).length;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1 rounded-[6px] font-t05 text-t05 transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus',
                    isSelected
                      ? 'bg-surface text-on-surface border border-outline font-medium'
                      : 'text-on-surface-variant hover:text-on-surface border border-transparent'
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="tabular-nums text-on-surface-variant">
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
            {visibleJobs.length} of {totalItems} jobs
          </span>
        </div>

        {/* Content states */}
        {jobsQuery.isLoading ? (
          <div className="divide-y divide-outline">
            {SKELETON_ROWS.map((row) => (
              <div
                key={row}
                className="p-3.5 flex items-center justify-between gap-4 animate-pulse"
              >
                <div className="h-4 w-56 bg-surface-subtle rounded" />
                <div className="h-4 w-24 bg-surface-subtle rounded" />
                <div className="h-4 w-20 bg-surface-subtle rounded" />
                <div className="h-4 w-16 bg-surface-subtle rounded" />
              </div>
            ))}
          </div>
        ) : jobsQuery.isError ? (
          <div
            role="alert"
            className="m-3.5 bg-status-failed-bg border border-status-failed-border rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-status-failed-text">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex flex-col gap-0.5">
                <span className="font-t04 text-t04 font-semibold">
                  Unable to load processing jobs
                </span>
                <span className="font-t05 text-t05 font-normal">
                  Check your connection or try refreshing the job history.
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void jobsQuery.refetch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-surface border border-outline text-on-surface hover:bg-surface-subtle font-t05 text-t05 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : visibleJobs.length === 0 ? (
          <div className="py-12 px-5 flex flex-col items-center justify-center text-center gap-3">
            <span className="w-10 h-10 rounded-md bg-surface-subtle text-on-surface-variant flex items-center justify-center">
              <Activity className="w-5 h-5" aria-hidden="true" />
            </span>
            {statusFilter !== 'all' && allJobs.length > 0 ? (
              <>
                <div className="flex flex-col gap-1">
                  <h2 className="font-t04 text-t04 font-semibold text-on-surface">
                    No jobs match this filter
                  </h2>
                  <p className="font-t05 text-t05 text-on-surface-variant font-normal">
                    Switch to another status tab to inspect other ingestion jobs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className="px-3.5 py-1.5 rounded-md border border-outline bg-surface text-on-surface hover:bg-surface-subtle font-t04 text-t04-medium transition-colors duration-instant ease-instant"
                >
                  Show all jobs
                </button>
              </>
            ) : (
              <>
                <div className="flex flex-col gap-1 max-w-sm">
                  <h2 className="font-t04 text-t04 font-semibold text-on-surface">
                    No processing jobs yet
                  </h2>
                  <p className="font-t05 text-t05 text-on-surface-variant font-normal text-pretty">
                    Upload documents in the library to track extraction, chunking, and embedding progress here.
                  </p>
                </div>
                <Link
                  to="/library"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-secondary text-on-secondary hover:bg-primary font-t04 text-t04-medium transition-colors duration-instant ease-instant"
                >
                  <span>Go to Documents</span>
                </Link>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline bg-surface-subtle/60">
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant whitespace-nowrap"
                    >
                      Document
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant whitespace-nowrap"
                    >
                      Format
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant whitespace-nowrap"
                    >
                      Stage
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant whitespace-nowrap"
                    >
                      Progress
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant whitespace-nowrap"
                    >
                      Attempts
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant whitespace-nowrap"
                    >
                      Duration
                    </th>
                    <th
                      scope="col"
                      className="px-3.5 py-2.5 font-t05 text-t05 text-on-surface-variant text-right whitespace-nowrap"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline">
                  {visibleJobs.map((job) => {
                    const isFailed =
                      job.status.toLowerCase() === 'failed' ||
                      job.stage.toUpperCase() === 'FAILED';
                    const isCompleted =
                      job.status.toLowerCase() === 'completed' ||
                      job.stage.toUpperCase() === 'COMPLETED';
                    const isExpanded = Boolean(expandedJobIds[job.id]);
                    const filename = job.originalFilename || job.documentId;

                    return (
                      <Fragment key={job.id}>
                        <tr className="hover:bg-surface-subtle/60 transition-colors duration-instant ease-instant">
                          <td className="px-3.5 py-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <FormatIcon fileType={job.fileType ?? 'pdf'} />
                              <span
                                title={filename}
                                className="font-t04 text-t04-medium text-on-surface max-w-[220px] truncate"
                              >
                                {filename}
                              </span>
                            </div>
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            {job.fileType ? (
                              <FormatBadge fileType={job.fileType} />
                            ) : (
                              <span className="font-t05 text-t05 text-on-surface-variant">
                                —
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <JobStageBadge stage={job.stage} />
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-16 h-1.5 rounded-[2px] bg-surface-subtle overflow-hidden"
                                aria-hidden="true"
                              >
                                <div
                                  className={cn(
                                    'h-full rounded-[2px] transition-all duration-standard',
                                    isFailed ? 'bg-rose-500' : 'bg-secondary'
                                  )}
                                  style={{
                                    width: `${Math.max(0, Math.min(100, job.progress))}%`,
                                  }}
                                />
                              </div>
                              <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                                {job.progress}%
                              </span>
                            </div>
                          </td>
                          <td className="px-3.5 py-3 font-t05 text-t05 text-on-surface-variant tabular-nums whitespace-nowrap">
                            {job.attemptCount}
                          </td>
                          <td className="px-3.5 py-3 font-mono text-mono-sm text-on-surface-variant tabular-nums whitespace-nowrap">
                            {formatDuration(job.startedAt, job.completedAt)}
                          </td>
                          <td className="px-3.5 py-3 whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              {isFailed && job.errorLog ? (
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  title={isExpanded ? 'Hide error' : 'View error'}
                                  aria-label={`${isExpanded ? 'Hide' : 'View'} error for ${filename}`}
                                  onClick={() => toggleExpand(job.id)}
                                  className="w-8 h-8 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle inline-flex items-center justify-center transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                                >
                                  {isExpanded ? (
                                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                                  ) : (
                                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                                  )}
                                </button>
                              ) : null}
                              {isFailed ? (
                                <button
                                  type="button"
                                  disabled={retryMutation.isPending}
                                  title="Retry job"
                                  aria-label={`Retry ${filename}`}
                                  onClick={() => retryMutation.mutate(job.id)}
                                  className="w-8 h-8 rounded-md bg-secondary text-on-secondary hover:bg-primary inline-flex items-center justify-center transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus disabled:opacity-50"
                                >
                                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                                </button>
                              ) : isCompleted ? (
                                <button
                                  type="button"
                                  title="View document"
                                  aria-label={`View Document ${filename}`}
                                  onClick={() => openViewer({ documentId: job.documentId })}
                                  className="w-8 h-8 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle inline-flex items-center justify-center transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                                >
                                  <Eye className="w-4 h-4" aria-hidden="true" />
                                </button>
                              ) : (
                                <span className="font-t05 text-t05 text-on-surface-variant">
                                  —
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                        {isFailed && isExpanded && job.errorLog ? (
                          <tr className="bg-status-failed-bg/40">
                            <td colSpan={7} className="px-3.5 py-3">
                              <div className="flex flex-col gap-1">
                                <span className="font-t05 text-t05 font-medium text-status-failed-text">
                                  Error Log
                                </span>
                                <pre className="font-mono text-mono-sm text-status-failed-text whitespace-pre-wrap break-words bg-surface border border-status-failed-border rounded-md p-2.5">
                                  {job.errorLog}
                                </pre>
                              </div>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {totalPages > 1 ? (
              <div className="flex items-center justify-between px-3.5 py-3 border-t border-outline">
                <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                  Page {currentPage} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                    className="px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface font-t05 text-t05 hover:bg-surface-subtle disabled:opacity-50 disabled:pointer-events-none"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage(currentPage + 1)}
                    className="px-3 py-1.5 rounded-md border border-outline bg-surface text-on-surface font-t05 text-t05 hover:bg-surface-subtle disabled:opacity-50 disabled:pointer-events-none"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>
    </>
  );
}

export default ProcessingHistoryView;
