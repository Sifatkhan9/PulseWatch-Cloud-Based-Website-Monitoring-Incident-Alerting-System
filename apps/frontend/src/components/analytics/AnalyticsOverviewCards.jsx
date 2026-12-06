import { AlertTriangle, Clock, ShieldCheck, TimerOff } from 'lucide-react';
import { StatCard } from '../StatCard.jsx';
import { formatDurationSeconds } from '../../services/incidentService.js';

export function AnalyticsOverviewCards({ availability, responseTime, incidents, loading }) {
  if (loading && !availability) {
    return (
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="glass-card h-28 animate-pulse rounded-2xl p-5">
            <div className="h-3 w-24 rounded bg-slate-400/20" />
            <div className="mt-4 h-7 w-16 rounded bg-slate-400/25" />
          </div>
        ))}
      </section>
    );
  }

  const uptimeValue =
    availability?.uptimePercentage != null ? `${availability.uptimePercentage}%` : '—';
  const uptimeSubtitle =
    availability?.dataStatus === 'INSUFFICIENT_DATA'
      ? 'Insufficient monitoring data'
      : `${availability?.sampleCount ?? 0} checks · ${availability?.coveragePercentage ?? 0}% coverage`;

  const avgLatency =
    responseTime?.averageMs != null ? `${responseTime.averageMs} ms` : '—';
  const latencySubtitle =
    responseTime?.minMs != null
      ? `Min ${responseTime.minMs}ms · Med ${responseTime.medianMs ?? '—'}ms · Max ${responseTime.maxMs}ms`
      : 'No successful checks in range';

  const downtimeSeconds = incidents?.totalDowntimeSeconds ?? 0;

  return (
    <section aria-label="Analytics overview metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Time-Based Uptime"
        value={uptimeValue}
        subtitle={uptimeSubtitle}
        icon={ShieldCheck}
        tone={
          availability?.uptimePercentage == null
            ? 'neutral'
            : availability.uptimePercentage >= 99
              ? 'success'
              : 'warning'
        }
      />
      <StatCard
        label="Avg Response Time"
        value={avgLatency}
        subtitle={latencySubtitle}
        icon={Clock}
        tone="brand"
      />
      <StatCard
        label="Total Downtime"
        value={formatDurationSeconds(downtimeSeconds)}
        subtitle={
          incidents?.longestIncidentSeconds > 0
            ? `Longest outage: ${formatDurationSeconds(incidents.longestIncidentSeconds)}`
            : 'No recorded downtime'
        }
        icon={TimerOff}
        tone={downtimeSeconds > 0 ? 'warning' : 'success'}
      />
      <StatCard
        label="Incidents in Period"
        value={String(incidents?.total ?? 0)}
        subtitle={`${incidents?.open ?? 0} open · ${incidents?.resolved ?? 0} resolved (${incidents?.incidentsPerDay ?? 0}/day)`}
        icon={AlertTriangle}
        tone={incidents?.open > 0 ? 'warning' : 'neutral'}
      />
    </section>
  );
}
