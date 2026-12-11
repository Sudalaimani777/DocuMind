import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  FileCode,
  Files,
  FileSpreadsheet,
  FileText,
  FileType,
  HardDrive,
  Loader2,
  MessageSquareText,
  Presentation,
  Search,
  Sparkles,
  Upload,
  X,
  XCircle,
  Clock,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  DashboardActivityItemDTO,
  DocumentFormat,
  DocumentGenre,
} from '@documind/shared';
import { formatFileSize, formatShortDate } from '../../documents/utils/formatters';
import { useDashboardActivity, useDashboardStats } from '../hooks/useDashboard';
import { RagAnalyticsSection } from '../components/RagAnalyticsSection';

const STORAGE_QUOTA_BYTES = 500 * 1024 * 1024; // 500 MB workspace limit

const GENRE_META: Array<{ key: DocumentGenre; color: string }> = [
  { key: 'Technology', color: '#FF385C' },
  { key: 'Science', color: '#1D4ED8' },
  { key: 'Finance', color: '#15803D' },
  { key: 'Legal', color: '#C80739' },
  { key: 'Operations', color: '#C2410C' },
  { key: 'General', color: '#6A6A6A' },
];

const FORMAT_META: Array<{
  key: DocumentFormat;
  label: string;
  color: string;
  iconClass: string;
  Icon: typeof FileText;
}> = [
  {
    key: 'pdf',
    label: 'PDFs',
    color: '#C80739',
    iconClass: 'text-pdf-text',
    Icon: FileText,
  },
  {
    key: 'xlsx',
    label: 'Spreadsheets',
    color: '#15803D',
    iconClass: 'text-xlsx-text',
    Icon: FileSpreadsheet,
  },
  {
    key: 'docx',
    label: 'Word Docs',
    color: '#1D4ED8',
    iconClass: 'text-docx-text',
    Icon: FileType,
  },
  {
    key: 'pptx',
    label: 'Presentations',
    color: '#C2410C',
    iconClass: 'text-pptx-text',
    Icon: Presentation,
  },
  {
    key: 'md',
    label: 'Markdown',
    color: '#7E22CE',
    iconClass: 'text-md-text',
    Icon: FileCode,
  },
  {
    key: 'txt',
    label: 'Plain Text',
    color: '#374151',
    iconClass: 'text-txt-text',
    Icon: FileText,
  },
  {
    key: 'csv',
    label: 'CSV',
    color: '#0F766E',
    iconClass: 'text-csv-text',
    Icon: FileSpreadsheet,
  },
];

function renderDocIcon(subtitle: string) {
  const fmt = subtitle.toLowerCase();
  if (fmt === 'xlsx') {
    return <FileSpreadsheet className="w-4 h-4 text-xlsx-text shrink-0" aria-hidden="true" />;
  }
  if (fmt === 'docx') {
    return <FileType className="w-4 h-4 text-docx-text shrink-0" aria-hidden="true" />;
  }
  if (fmt === 'pptx') {
    return <Presentation className="w-4 h-4 text-pptx-text shrink-0" aria-hidden="true" />;
  }
  if (fmt === 'md') {
    return <FileCode className="w-4 h-4 text-md-text shrink-0" aria-hidden="true" />;
  }
  if (fmt === 'txt') {
    return <FileText className="w-4 h-4 text-txt-text shrink-0" aria-hidden="true" />;
  }
  if (fmt === 'csv') {
    return <FileSpreadsheet className="w-4 h-4 text-csv-text shrink-0" aria-hidden="true" />;
  }
  return <FileText className="w-4 h-4 text-pdf-text shrink-0" aria-hidden="true" />;
}

function renderStatusBadge(status: string) {
  if (status === 'completed') {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-pill bg-status-ready-bg text-status-ready-text border border-status-ready-border shrink-0"
      >
        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="font-t05 text-t05">Ready</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span
        role="status"
        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-pill bg-status-failed-bg text-status-failed-text border border-status-failed-border shrink-0"
      >
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span className="font-t05 text-t05">Failed</span>
      </span>
    );
  }
  return (
    <span
      role="status"
      className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-pill bg-status-processing-bg text-status-processing-text border border-status-processing-border shrink-0"
    >
      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
      <span className="font-t05 text-t05">Processing</span>
    </span>
  );
}

interface DrawerDetail {
  kicker: string;
  title: string;
  body: string;
  actionTo: string;
  actionLabel: string;
}

export default function DashboardView() {
  const { data: stats, isLoading: statsLoading, isError: statsError } = useDashboardStats();
  const { data: activity, isLoading: activityLoading } = useDashboardActivity();
  const [drawer, setDrawer] = useState<DrawerDetail | null>(null);
  const [animateCharts, setAnimateCharts] = useState(true);
  const animatedOnceRef = useRef(false);

  useEffect(() => {
    if (stats && !animatedOnceRef.current) {
      animatedOnceRef.current = true;
      const timer = setTimeout(() => setAnimateCharts(false), 900);
      return () => clearTimeout(timer);
    }
  }, [stats]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const totalDocuments = stats?.totalDocuments ?? 0;
  const totalChunks = stats?.totalChunks ?? 0;
  const totalStorageBytes = stats?.totalStorageBytes ?? 0;
  const storagePct = Math.min(100, Math.round((totalStorageBytes / STORAGE_QUOTA_BYTES) * 1000) / 10);
  const activeJobCount =
    (stats?.queueMetrics.active ?? 0) + (stats?.queueMetrics.queued ?? 0);

  const uploadFeed = (activity ?? []).filter((item) => item.type === 'upload').slice(0, 5);
  const chatFeed = (activity ?? []).filter((item) => item.type === 'chat').slice(0, 5);

  const genreChartData = GENRE_META.map((item) => {
    const count = stats?.genreDistribution?.[item.key] ?? 0;
    const pct = totalDocuments > 0 ? Math.round((count / totalDocuments) * 100) : 0;
    return { name: item.key, value: count, pct, color: item.color };
  });
  const activeGenreSlices = genreChartData.filter((d) => d.value > 0);

  const formatChartData = FORMAT_META.map((item) => {
    const distribution = stats?.formatDistribution as
      | Partial<Record<DocumentFormat, number>>
      | undefined;
    const count = distribution?.[item.key] ?? 0;
    const pct = totalDocuments > 0 ? Math.round((count / totalDocuments) * 100) : 0;
    return {
      key: item.key,
      name: item.label,
      count,
      pct,
      color: item.color,
      iconClass: item.iconClass,
      Icon: item.Icon,
    };
  });

  const openActivityDrawer = (item: DashboardActivityItemDTO) => {
    if (item.type === 'upload') {
      setDrawer({
        kicker: 'Document Details',
        title: item.title,
        body: `File type: ${item.subtitle} · Status: ${item.status === 'completed' ? 'Ready' : item.status} · Uploaded ${formatShortDate(item.timestamp)}.`,
        actionTo: '/library',
        actionLabel: 'Open in Documents',
      });
    } else {
      setDrawer({
        kicker: 'Conversation Details',
        title: item.title,
        body: `AI Chat · Last updated ${formatShortDate(item.timestamp)}.`,
        actionTo: '/history',
        actionLabel: 'View Chat History',
      });
    }
  };

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* Page Header & Quick Actions */}
      <section className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h1 className="font-t01 text-t01 text-on-surface tracking-tight text-balance">
            Dashboard
          </h1>
          <p className="font-t04 text-t04 text-on-surface-variant text-pretty">
            Overview of your uploaded files, AI-organized topics, storage used, and recent activity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/library"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-secondary text-on-secondary font-t04 text-t04-medium hover:bg-primary hover:text-on-primary active:scale-[0.98] transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <span>Upload Document</span>
          </Link>

          <Link
            to="/search"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle hover:border-outline-focus active:scale-[0.98] font-t04 text-t04-medium transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Search Documents</span>
          </Link>

          <Link
            to="/chat"
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle hover:border-outline-focus active:scale-[0.98] font-t04 text-t04-medium transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
          >
            <MessageSquareText className="w-4 h-4" aria-hidden="true" />
            <span>Ask AI</span>
          </Link>
        </div>
      </section>

      {statsError ? (
        <div
          role="alert"
          className="rounded-card border border-status-failed-border bg-status-failed-bg p-4 font-t04 text-t04 text-status-failed-text"
        >
          Unable to load dashboard summary right now. Please try refreshing the page.
        </div>
      ) : null}

      {/* Summary KPIs */}
      <section
        aria-label="Summary metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-stretch"
      >
        <article className="h-full bg-surface border border-outline rounded-card p-4 flex flex-col justify-between gap-2.5">
          <header className="flex items-center justify-between gap-3">
            <span className="font-t05 text-t05 text-on-surface-variant">Documents Uploaded</span>
            <span className="w-8 h-8 rounded-md bg-surface-subtle flex items-center justify-center text-on-surface shrink-0">
              <Files className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div className="flex flex-col gap-0.5">
            <span className="font-t01 text-t01 text-on-surface tabular-nums">
              {statsLoading ? '—' : totalDocuments.toLocaleString()}
            </span>
            <span className="font-t05 text-t05 text-status-ready-text">
              {totalDocuments > 0 ? 'Ready to search & ask' : 'Upload your first file'}
            </span>
          </div>
        </article>

        <article className="h-full bg-surface border border-outline rounded-card p-4 flex flex-col justify-between gap-2.5">
          <header className="flex items-center justify-between gap-3">
            <span className="font-t05 text-t05 text-on-surface-variant">Searchable Sections</span>
            <span className="w-8 h-8 rounded-md bg-surface-subtle flex items-center justify-center text-on-surface shrink-0">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div className="flex flex-col gap-0.5">
            <span className="font-t01 text-t01 text-on-surface tabular-nums">
              {statsLoading ? '—' : totalChunks.toLocaleString()}
            </span>
            <span className="font-t05 text-t05 text-on-surface-variant">
              Indexed passages &amp; tables
            </span>
          </div>
        </article>

        <article className="h-full bg-surface border border-outline rounded-card p-4 flex flex-col justify-between gap-2.5">
          <header className="flex items-center justify-between gap-3">
            <span className="font-t05 text-t05 text-on-surface-variant">Storage Used</span>
            <span className="w-8 h-8 rounded-md bg-surface-subtle flex items-center justify-center text-on-surface shrink-0">
              <HardDrive className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-1.5">
              <span className="font-t01 text-t01 text-on-surface tabular-nums">
                {statsLoading ? '—' : formatFileSize(totalStorageBytes)}
              </span>
              <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                / 500 MB
              </span>
            </div>
            <div
              className="w-full h-1.5 rounded-pill bg-surface-subtle overflow-hidden"
              role="progressbar"
              aria-valuenow={storagePct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Storage used ${storagePct} percent`}
            >
              <div className="h-full bg-primary rounded-pill" style={{ width: `${storagePct}%` }} />
            </div>
            <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
              {storagePct}% of space used
            </span>
          </div>
        </article>

        <article className="h-full bg-surface border border-outline rounded-card p-4 flex flex-col justify-between gap-2.5">
          <header className="flex items-center justify-between gap-3">
            <span className="font-t05 text-t05 text-on-surface-variant">Currently Processing</span>
            <span className="w-8 h-8 rounded-md bg-surface-subtle flex items-center justify-center text-on-surface shrink-0">
              <Clock className="w-4 h-4" aria-hidden="true" />
            </span>
          </header>
          <div className="flex flex-col gap-0.5">
            <span className="font-t01 text-t01 text-on-surface tabular-nums">
              {statsLoading ? '—' : activeJobCount}
            </span>
            <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
              {stats?.queueMetrics.queued ?? 0} waiting · {stats?.queueMetrics.failed ?? 0} failed
            </span>
          </div>
        </article>
      </section>

      {/* Recharts Distribution Cards: AI-Classified Genres + File Formats */}
      <section
        aria-label="Document Distribution"
        className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
      >
        {/* Card 1: AI-Classified Topics & Genres (Recharts PieChart) */}
        <article className="h-full bg-surface border border-outline rounded-card p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-3 border-b border-outline pb-3">
            <div>
              <h2 className="font-t03 text-t03 text-on-surface">Documents by Topic</h2>
              <p className="font-t05 text-t05 text-on-surface-variant">
                Automatically categorized by AI from document content
              </p>
            </div>
          </header>

          <div className="flex flex-col sm:flex-row items-center gap-5 my-auto">
            <div className="relative w-36 h-36 shrink-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={140} minHeight={140}>
                <PieChart>
                  <Pie
                    data={
                      activeGenreSlices.length > 0
                        ? activeGenreSlices
                        : [{ name: 'Empty', value: 1, color: '#EBEBEB' }]
                    }
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={40}
                    outerRadius={62}
                    paddingAngle={activeGenreSlices.length > 1 ? 2 : 0}
                    isAnimationActive={animateCharts}
                    animationDuration={650}
                  >
                    {(activeGenreSlices.length > 0
                      ? activeGenreSlices
                      : [{ name: 'Empty', value: 1, color: '#EBEBEB' }]
                    ).map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  {activeGenreSlices.length > 0 ? (
                    <Tooltip
                      formatter={(value) => [`${value} docs`, 'Files']}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #DDDDDD',
                        fontSize: '12px',
                      }}
                    />
                  ) : null}
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="font-t03 text-t03 text-on-surface tabular-nums leading-none">
                  {totalDocuments.toLocaleString()}
                </span>
                <span className="font-t05 text-t05 text-on-surface-variant">files</span>
              </div>
            </div>

            <ul className="flex-1 w-full divide-y divide-outline">
              {genreChartData.map((item) => (
                <li key={item.name} className="py-1.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="font-t04 text-t04-medium text-on-surface truncate">
                      {item.name}
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
                    {item.value.toLocaleString()} · {item.pct}%
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </article>

        {/* Card 2: Documents by File Type (Single unified Recharts track bars + labels) */}
        <article className="h-full bg-surface border border-outline rounded-card p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-3 border-b border-outline pb-3">
            <div>
              <h2 className="font-t03 text-t03 text-on-surface">Documents by File Type</h2>
              <p className="font-t05 text-t05 text-on-surface-variant">
                Breakdown of supported formats in your library
              </p>
            </div>
          </header>

          <div className="flex items-center gap-4 my-auto">
            <div className="grid grid-rows-7 h-56 shrink-0">
              {formatChartData.map(({ key, name, color, iconClass, Icon }) => (
                <div key={key} className="flex items-center gap-2">
                  <Icon
                    className={`w-4 h-4 ${iconClass} shrink-0`}
                    style={{ color }}
                    aria-hidden="true"
                  />
                  <span className="font-t04 text-t04-medium text-on-surface">{name}</span>
                </div>
              ))}
            </div>

            <div className="relative flex-1 min-w-[100px] h-56">
              <div
                aria-hidden="true"
                className="absolute inset-0 grid grid-rows-7 pointer-events-none"
              >
                {formatChartData.map(({ key }) => (
                  <div key={key} className="flex items-center">
                    <div className="w-full h-2.5 rounded-pill bg-surface-subtle" />
                  </div>
                ))}
              </div>
              <div className="relative z-10 w-full h-full">
                <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={160}>
                  <BarChart
                    data={formatChartData}
                    layout="vertical"
                    margin={{ top: 0, right: 0, left: 0, bottom: 0 }}
                  >
                    <XAxis
                      type="number"
                      hide
                      domain={[0, Math.max(totalDocuments, 1)]}
                    />
                    <YAxis type="category" dataKey="name" hide />
                    <Tooltip
                      cursor={false}
                      formatter={(value) => [`${value} docs`, 'Files']}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #DDDDDD',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      barSize={10}
                      radius={[5, 5, 5, 5]}
                      isAnimationActive={animateCharts}
                      animationDuration={650}
                    >
                      {formatChartData.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-rows-7 h-56 shrink-0 text-right">
              {formatChartData.map(({ key, count, pct }) => (
                <div key={key} className="flex items-center justify-end">
                  <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                    {count.toLocaleString()} · {pct}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </article>
      </section>

      {/* RAG Quality & Usage Analytics */}
      <RagAnalyticsSection animateCharts={animateCharts} />

      {/* Recent Activity Feeds */}
      <section
        aria-label="Recent Activity Feeds"
        className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
      >
        <article className="h-full bg-surface border border-outline rounded-card p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-3 border-b border-outline pb-3">
            <div>
              <h2 className="font-t03 text-t03 text-on-surface">Recent Uploads</h2>
              <p className="font-t05 text-t05 text-on-surface-variant">
                Click any file to view its status and details
              </p>
            </div>
            <Link
              to="/library"
              className="font-t04 text-t04-medium text-secondary hover:underline shrink-0"
            >
              View all
            </Link>
          </header>

          {activityLoading ? (
            <div className="py-5 flex items-center justify-center gap-2 font-t04 text-t04 text-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Loading uploads...</span>
            </div>
          ) : uploadFeed.length === 0 ? (
            <p className="py-4 font-t04 text-t04 text-on-surface-variant">
              No uploaded documents yet.
            </p>
          ) : (
            <ul className="divide-y divide-outline">
              {uploadFeed.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openActivityDrawer(item)}
                    className="w-full text-left py-2.5 px-2 -mx-2 rounded-md hover:bg-surface-subtle transition-colors duration-instant ease-instant flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {renderDocIcon(item.subtitle)}
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-t04 text-t04-medium text-on-surface truncate">
                          {item.title}
                        </span>
                        <span className="font-t05 text-t05 text-on-surface-variant truncate">
                          {item.subtitle} · {formatShortDate(item.timestamp)}
                        </span>
                      </div>
                    </div>
                    {renderStatusBadge(item.status)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="h-full bg-surface border border-outline rounded-card p-5 flex flex-col gap-3">
          <header className="flex items-center justify-between gap-3 border-b border-outline pb-3">
            <div>
              <h2 className="font-t03 text-t03 text-on-surface">Recent AI Chats</h2>
              <p className="font-t05 text-t05 text-on-surface-variant">
                Click any conversation to inspect or resume it
              </p>
            </div>
            <Link
              to="/history"
              className="font-t04 text-t04-medium text-secondary hover:underline shrink-0"
            >
              View all
            </Link>
          </header>

          {activityLoading ? (
            <div className="py-5 flex items-center justify-center gap-2 font-t04 text-t04 text-on-surface-variant">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>Loading conversations...</span>
            </div>
          ) : chatFeed.length === 0 ? (
            <p className="py-4 font-t04 text-t04 text-on-surface-variant">
              No AI conversations yet.
            </p>
          ) : (
            <ul className="divide-y divide-outline">
              {chatFeed.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openActivityDrawer(item)}
                    className="w-full text-left py-2.5 px-2 -mx-2 rounded-md hover:bg-surface-subtle transition-colors duration-instant ease-instant flex items-center justify-between gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                  >
                    <div className="flex flex-col gap-0.5 min-w-0">
                      <span className="font-t04 text-t04-medium text-on-surface truncate">
                        {item.title}
                      </span>
                      <span className="font-t05 text-t05 text-on-surface-variant">
                        AI Conversation
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
                      {formatShortDate(item.timestamp)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>

      {/* Detail Drawer */}
      {drawer ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-pitch/20"
          role="dialog"
          aria-modal="true"
          aria-labelledby="drawer-title"
          onClick={() => setDrawer(null)}
        >
          <div
            className="w-full max-w-md bg-surface border-l border-outline min-h-screen p-32 flex flex-col justify-between gap-20"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-col gap-20">
              <header className="flex items-start justify-between gap-15 border-b border-outline pb-15">
                <div>
                  <span className="font-t05 text-t05 text-secondary">{drawer.kicker}</span>
                  <h2 id="drawer-title" className="font-t03 text-t03 text-on-surface mt-1">
                    {drawer.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawer(null)}
                  aria-label="Close detail view"
                  className="w-9 h-9 rounded-pill hover:bg-surface-subtle flex items-center justify-center text-on-surface transition-colors duration-instant ease-instant focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-focus"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </header>
              <div className="bg-surface-subtle rounded-md p-15 font-t04 text-t04 text-on-surface">
                {drawer.body}
              </div>
            </div>
            <footer className="flex items-center justify-end gap-15 pt-20 border-t border-outline">
              <Link
                to={drawer.actionTo}
                className="px-20 py-2.5 rounded-md border border-outline text-on-surface font-t04 text-t04-medium hover:bg-surface-subtle transition-colors duration-instant ease-instant"
              >
                {drawer.actionLabel}
              </Link>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                className="px-20 py-2.5 rounded-md bg-secondary text-on-secondary font-t04 text-t04-medium hover:bg-primary hover:text-on-primary transition-colors duration-instant ease-instant"
              >
                Done
              </button>
            </footer>
          </div>
        </div>
      ) : null}
    </div>
  );
}
