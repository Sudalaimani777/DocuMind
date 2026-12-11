import { Link } from 'react-router-dom';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Gauge,
  Loader2,
  MessageSquareText,
  ShieldCheck,
  ThumbsUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useRagAnalytics } from '../hooks/useDashboard';

interface RagAnalyticsSectionProps {
  animateCharts?: boolean;
}

function formatTrendDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[1]}/${parts[2]}`;
  }
  return isoDate;
}

export function RagAnalyticsSection({ animateCharts = false }: RagAnalyticsSectionProps) {
  const { data, isLoading, isError } = useRagAnalytics();

  const totalQueries = data?.totalQueries ?? 0;
  const ollamaCount = data?.providerBreakdown.ollama ?? 0;
  const geminiCount = data?.providerBreakdown.gemini ?? 0;
  const providerTotal = ollamaCount + geminiCount;
  const ollamaPct = providerTotal > 0 ? Math.round((ollamaCount / providerTotal) * 100) : 0;
  const geminiPct = providerTotal > 0 ? Math.round((geminiCount / providerTotal) * 100) : 0;

  const trendData = (data?.dailyTrend ?? []).map((point) => ({
    ...point,
    label: formatTrendDate(point.date),
  }));

  const satisfactionDisplay =
    data?.feedback.satisfactionPercent !== null && data?.feedback.satisfactionPercent !== undefined
      ? `${data.feedback.satisfactionPercent}%`
      : '—';

  return (
    <section
      aria-label="RAG Quality & Usage"
      className="bg-surface border border-outline rounded-card p-5 flex flex-col gap-4"
    >
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-outline pb-3">
        <div>
          <h2 className="font-t03 text-t03 text-on-surface">RAG Quality &amp; Usage</h2>
          <p className="font-t05 text-t05 text-on-surface-variant">
            Last 7 days · Answer grounding, retrieval similarity, response latency, and feedback
          </p>
        </div>
        {totalQueries > 0 ? (
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums shrink-0">
            {totalQueries.toLocaleString()} total {totalQueries === 1 ? 'query' : 'queries'}
          </span>
        ) : null}
      </header>

      {isError ? (
        <div
          role="alert"
          className="rounded-md border border-status-failed-border bg-status-failed-bg p-3 font-t04 text-t04 text-status-failed-text"
        >
          Unable to load RAG quality analytics right now.
        </div>
      ) : isLoading ? (
        <div className="py-8 flex items-center justify-center gap-2 font-t04 text-t04 text-on-surface-variant">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>Loading RAG analytics...</span>
        </div>
      ) : totalQueries === 0 ? (
        <div className="py-6 px-4 rounded-md bg-surface-subtle/60 border border-outline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="w-8 h-8 rounded-md bg-surface border border-outline flex items-center justify-center text-on-surface shrink-0">
              <MessageSquareText className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-0.5">
              <p className="font-t04 text-t04-medium text-on-surface">
                No RAG queries recorded in the last 7 days.
              </p>
              <p className="font-t05 text-t05 text-on-surface-variant">
                Ask a question in AI Chat to start tracking answer grounding, latency, and user
                feedback.
              </p>
            </div>
          </div>
          <Link
            to="/chat"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-surface text-on-surface border border-outline hover:bg-surface-subtle hover:border-outline-focus font-t04 text-t04-medium shrink-0 transition-colors duration-instant ease-instant"
          >
            <span>Open AI Chat</span>
          </Link>
        </div>
      ) : (
        <>
          {/* 4 KPI Pills */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
            <article className="bg-surface border border-outline rounded-md p-3.5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-t05 text-t05 text-on-surface-variant">Grounded Rate</span>
                <ShieldCheck className="w-4 h-4 text-[#15803D] shrink-0" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-t01 text-t01 text-on-surface tabular-nums">
                  {data?.groundedRatePercent ?? 0}%
                </span>
                <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                  {data?.refusalRatePercent ?? 0}% refusal rate
                </span>
              </div>
            </article>

            <article className="bg-surface border border-outline rounded-md p-3.5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-t05 text-t05 text-on-surface-variant">Avg Similarity</span>
                <Activity className="w-4 h-4 text-[#1D4ED8] shrink-0" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-t01 text-t01 text-on-surface tabular-nums">
                  {data?.avgSimilarityPercent ?? 0}%
                </span>
                <span className="font-t05 text-t05 text-on-surface-variant">
                  Vector retrieval match
                </span>
              </div>
            </article>

            <article className="bg-surface border border-outline rounded-md p-3.5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-t05 text-t05 text-on-surface-variant">Avg Latency</span>
                <Gauge className="w-4 h-4 text-on-surface shrink-0" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-t01 text-t01 text-on-surface tabular-nums">
                  {data?.avgTotalMs ?? 0} ms
                </span>
                <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                  First token {data?.avgFirstTokenMs ?? 0} ms
                </span>
              </div>
            </article>

            <article className="bg-surface border border-outline rounded-md p-3.5 flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-t05 text-t05 text-on-surface-variant">Satisfaction Rate</span>
                <ThumbsUp className="w-4 h-4 text-[#FF385C] shrink-0" aria-hidden="true" />
              </div>
              <div className="flex flex-col gap-0.5">
                <span className="font-t01 text-t01 text-on-surface tabular-nums">
                  {satisfactionDisplay}
                </span>
                <span className="font-t05 text-t05 text-on-surface-variant tabular-nums">
                  {data?.feedback.up ?? 0} up · {data?.feedback.down ?? 0} down
                </span>
              </div>
            </article>
          </div>

          {/* 7-Day Grounded vs Refusals BarChart + Provider Split */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
            <div className="lg:col-span-2 border border-outline rounded-md p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-t04 text-t04-medium text-on-surface">
                  7-Day Grounded vs. Refusals
                </span>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 font-t05 text-t05 text-on-surface-variant">
                    <span
                      className="w-2.5 h-2.5 rounded-xs bg-[#15803D]"
                      aria-hidden="true"
                    />
                    Grounded
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-t05 text-t05 text-on-surface-variant">
                    <span
                      className="w-2.5 h-2.5 rounded-xs bg-[#C80739]"
                      aria-hidden="true"
                    />
                    Refusals
                  </span>
                </div>
              </div>

              <div className="w-full h-44">
                <ResponsiveContainer width="100%" height="100%" minWidth={180} minHeight={140}>
                  <BarChart
                    data={trendData}
                    margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#EBEBEB" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#6A6A6A' }}
                      axisLine={{ stroke: '#DDDDDD' }}
                      tickLine={false}
                    />
                    <YAxis
                      allowDecimals={false}
                      tick={{ fontSize: 11, fill: '#6A6A6A' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #DDDDDD',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="grounded"
                      name="Grounded"
                      stackId="rag"
                      fill="#15803D"
                      radius={[0, 0, 0, 0]}
                      isAnimationActive={animateCharts}
                      animationDuration={650}
                    />
                    <Bar
                      dataKey="refusals"
                      name="Refusals"
                      stackId="rag"
                      fill="#C80739"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={animateCharts}
                      animationDuration={650}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-outline rounded-md p-4 flex flex-col justify-between gap-4">
              <div className="flex items-center justify-between gap-2">
                <span className="font-t04 text-t04-medium text-on-surface">Provider Split</span>
                <Cpu className="w-4 h-4 text-on-surface-variant shrink-0" aria-hidden="true" />
              </div>

              <div className="flex flex-col gap-3 my-auto">
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-t04 text-t04-medium text-on-surface">Ollama</span>
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      {ollamaCount} · {ollamaPct}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-pill bg-surface-subtle overflow-hidden">
                    <div
                      className="h-full rounded-pill bg-[#1D4ED8]"
                      style={{ width: `${ollamaPct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-t04 text-t04-medium text-on-surface">Gemini</span>
                    <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">
                      {geminiCount} · {geminiPct}%
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-pill bg-surface-subtle overflow-hidden">
                    <div
                      className="h-full rounded-pill bg-[#FF385C]"
                      style={{ width: `${geminiPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-outline flex items-center gap-1.5 font-t05 text-t05 text-on-surface-variant">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] shrink-0" aria-hidden="true" />
                <span>Tracked across {providerTotal.toLocaleString()} responses</span>
              </div>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
