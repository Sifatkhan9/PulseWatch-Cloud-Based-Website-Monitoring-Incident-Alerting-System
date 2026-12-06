import { TrendingUp } from 'lucide-react';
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

export function UptimeTrendChart({ timeSeries = [], bucketUnit = 'hour' }) {
  const hasAnyData = timeSeries.some((pt) => pt.hasData && pt.uptimePercentage != null);
  const data = timeSeries.map((pt) => ({
    label: formatBucketLabel(pt.bucketStart, bucketUnit),
    uptime: pt.uptimePercentage,
    samples: pt.sampleCount,
  }));

  return (
    <section className="glass-card rounded-2xl p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink-primary">Uptime Trend</h2>
          <p className="text-xs text-ink-muted">
            Observed availability percentage per {bucketUnit} (gaps indicate unobserved periods)
          </p>
        </div>
        <TrendingUp className="h-4 w-4 text-ink-muted" aria-hidden="true" />
      </div>

      <div className="relative mt-4 h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={hasAnyData ? data : []} margin={{ top: 10, right: 14, left: -14, bottom: 0 }}>
            <defs>
              <linearGradient id="pwUptimeFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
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
              domain={[0, 100]}
              unit="%"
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
                formatter={(val) => (val != null ? [`${val}%`, 'Uptime'] : ['No data', 'Uptime'])}
              />
            )}
            {hasAnyData && (
              <Area
                type="monotone"
                dataKey="uptime"
                stroke="#10b981"
                strokeWidth={2}
                fill="url(#pwUptimeFill)"
                connectNulls={false}
              />
            )}
          </AreaChart>
        </ResponsiveContainer>

        {!hasAnyData && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="glass-card rounded-xl px-4 py-3 text-center">
              <p className="text-xs font-semibold text-ink-primary">No uptime observations in range</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Real availability trends appear once health checks execute.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
