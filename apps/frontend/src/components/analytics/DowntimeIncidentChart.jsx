import { BarChart3 } from 'lucide-react';
import {
  Bar,
  BarChart,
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

export function DowntimeIncidentChart({ timeSeries = [], bucketUnit = 'hour' }) {
  const hasAnyEvents = timeSeries.some((pt) => pt.downSeconds > 0 || pt.incidentCount > 0);
  const data = timeSeries.map((pt) => ({
    label: formatBucketLabel(pt.bucketStart, bucketUnit),
    downtimeMinutes: Number((pt.downSeconds / 60).toFixed(1)),
    incidents: pt.incidentCount,
  }));

  return (
    <section className="glass-card rounded-2xl p-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink-primary">Downtime &amp; Incident Frequency</h2>
          <p className="text-xs text-ink-muted">
            Observed downtime (minutes) and incidents opened per {bucketUnit}
          </p>
        </div>
        <BarChart3 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
      </div>

      <div className="relative mt-4 h-60 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={hasAnyEvents ? data : []} margin={{ top: 10, right: 14, left: -14, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-default)" />
            <XAxis
              dataKey="label"
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              axisLine={{ stroke: 'var(--border-default)' }}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
              axisLine={{ stroke: 'var(--border-default)' }}
              tickLine={false}
            />
            {hasAnyEvents && (
              <Tooltip
                contentStyle={{
                  backgroundColor: 'var(--glass-bg-strong)',
                  borderColor: 'var(--border-default)',
                  borderRadius: '0.75rem',
                  fontSize: '12px',
                  color: 'var(--text-primary)',
                }}
              />
            )}
            {hasAnyEvents && (
              <Bar dataKey="downtimeMinutes" name="Downtime (min)" fill="#f43f5e" radius={[6, 6, 0, 0]} />
            )}
            {hasAnyEvents && (
              <Bar dataKey="incidents" name="Incidents" fill="#f59e0b" radius={[6, 6, 0, 0]} />
            )}
          </BarChart>
        </ResponsiveContainer>

        {!hasAnyEvents && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="glass-card rounded-xl px-4 py-3 text-center">
              <p className="text-xs font-semibold text-ink-primary">Zero downtime recorded in range</p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Outage minutes and incident spikes will appear here if failures occur.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
