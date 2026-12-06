import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import { StatCard } from '../StatCard.jsx';
import { formatDurationSeconds } from '../../services/incidentService.js';

export function IncidentStats({ stats, loading }) {
  if (loading && !stats) {
    return (
      <section aria-label="Incident statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="glass-card h-28 animate-pulse rounded-2xl p-5">
            <div className="h-3 w-24 rounded bg-slate-400/20" />
            <div className="mt-4 h-7 w-14 rounded bg-slate-400/25" />
          </div>
        ))}
      </section>
    );
  }

  return (
    <section aria-label="Incident statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Open Incidents"
        value={String(stats?.open ?? 0)}
        subtitle={stats?.open > 0 ? 'Active outages detected' : 'All systems operational'}
        icon={AlertTriangle}
        tone={stats?.open > 0 ? 'warning' : 'success'}
      />
      <StatCard
        label="Total Incidents"
        value={String(stats?.total ?? 0)}
        subtitle={`${stats?.bySeverity?.CRITICAL ?? 0} critical · ${stats?.bySeverity?.HIGH ?? 0} high`}
        icon={ShieldAlert}
        tone="brand"
      />
      <StatCard
        label="Resolved Incidents"
        value={String(stats?.resolved ?? 0)}
        subtitle="Automatically recovered"
        icon={CheckCircle2}
        tone="success"
      />
      <StatCard
        label="Avg Downtime Duration"
        value={
          stats?.averageDurationSeconds != null
            ? formatDurationSeconds(stats.averageDurationSeconds)
            : '—'
        }
        subtitle="Across resolved incidents"
        icon={Clock}
        tone="neutral"
      />
    </section>
  );
}
