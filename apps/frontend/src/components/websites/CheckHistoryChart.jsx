import { Activity } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function formatTickTime(iso) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function CheckHistoryChart({ checks }) {
  // History arrives newest-first; reverse for chronological left-to-right chart
  const chartData = [...(checks || [])]
    .reverse()
    .map((item) => ({
      time: formatTickTime(item.checkedAt),
      responseTime: item.responseTime,
      status: item.status,
      statusCode: item.statusCode,
    }));

  const hasEnoughPoints = chartData.length >= 2;

  return (
    <section className="glass-card rounded-2xl p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink-primary">Response Time History</h2>
          <p className="text-xs text-ink-muted">
            Actual recorded latency (ms) from historical health checks
          </p>
        </div>
        <span className="glass-pill inline-flex w-fit items-center rounded-full px-3 py-1 text-xs font-medium text-ink-muted">
          {chartData.length} {chartData.length === 1 ? 'check' : 'checks'}
        </span>
      </div>

      <div className="relative mt-4 h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={hasEnoughPoints ? chartData : []} margin={{ top: 12, right: 16, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id="pwLatencyFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.35} />
                <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
            <XAxis
              dataKey="time"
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
            {hasEnoughPoints && (
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--glass-bg-strong)',
                  borderColor: 'var(--border-default)',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                }}
                formatter={(value) => [`${value} ms`, 'Response Time']}
              />
            )}
            {hasEnoughPoints && (
              <Area
                type="monotone"
                dataKey="responseTime"
                stroke="#4f46e5"
                strokeWidth={2}
                fill="url(#pwLatencyFill)"
              />
            )}
          </AreaChart>
        </ResponsiveContainer>

        {!hasEnoughPoints && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="glass-card rounded-2xl px-5 py-4 text-center">
              <Activity className="mx-auto h-5 w-5 text-ink-muted" aria-hidden="true" />
              <p className="mt-2 text-xs font-semibold text-ink-primary">
                Not enough check history yet
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Run at least two health checks to visualize response time trends.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
