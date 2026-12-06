import { Clock } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function formatBucketLabel(iso, bucketUnit) {
  try {
    const d = new Date(iso);
    if (bucketUnit === 'hour') {
      return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(d);
    }
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(d);
  } catch {
    return '';
  }
}

export function ResponseTimeTrendChart({ timeSeries = [], responseTime, bucketUnit = 'hour' }) {
  const hasAnyData = timeSeries.some((pt) => pt.hasData && pt.avgResponseTimeMs != null);
  const data = timeSeries.map((pt) => ({
    label: formatBucketLabel(pt.bucketStart, bucketUnit),
    latency: pt.avgResponseTimeMs,
  }));

  const dist = responseTime?.distribution;

  return (
    <section className="glass-card rounded-2xl p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink-primary">Response Time Trend</h2>
          <p className="text-xs text-ink-muted">
            Average HTTP latency (ms) across successful checks
          </p>
        </div>
        <Clock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
      </div>

      <div className="relative mt-4 h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={hasAnyData ? data : []} margin={{ top: 10, right: 14, left: -10, bottom: 0 }}>
            <defs>
              <linearGradient id="pwRespFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              axisLine={{ stroke: 'var(--border-default)' }}
              tickLine={false}
            />
            <YAxis
              unit="ms"
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              axisLine={{ stroke: 'var(--border-default)' }}
              tickLine={false}
            />
            {hasAnyData && (
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--glass-bg-strong)',
                  borderColor: 'var(--border-default)',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                }}
                formatter={(val) => (val != null ? [`${val} ms`, 'Avg Latency'] : ['No data', 'Avg Latency'])}
              />
            )}
            {hasAnyData && (
              <Area
                type="monotone"
                dataKey="latency"
                stroke="#4f46e5"
                strokeWidth={2}
                fill="url(#pwRespFill)"
                connectNulls={false}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>

        {!hasAnyData && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="glass-card rounded-xl px-4 py-3 text-center">
              <p className="text-xs font-semibold text-ink-primary">No latency samples in range</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Response-time telemetry populates from successful checks.
              </p>
            </div>
          </div>
        )}
      </div>

      {dist && responseTime?.successfulSampleCount > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[11px] text-ink-muted">
          <span className="font-semibold text-ink-secondary">Distribution:</span>
          <span className="glass-pill rounded-full px-2.5 py-0.5">&lt;200ms: {dist.under200ms}</span>
          <span className="glass-pill rounded-full px-2.5 py-0.5">200–500ms: {dist.between200And500ms}</span>
          <span className="glass-pill rounded-full px-2.5 py-0.5">500–1000ms: {dist.between500And1000ms}</span>
          <span className="glass-pill rounded-full px-2.5 py-0.5">&gt;1000ms: {dist.over1000ms}</span>
        </div>
      )}
    </section>
  );
}
