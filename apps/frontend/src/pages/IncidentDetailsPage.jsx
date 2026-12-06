import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { LoadingState } from '../components/LoadingState.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { IncidentStatusBadge } from '../components/incidents/IncidentStatusBadge.jsx';
import { IncidentSeverityBadge } from '../components/incidents/IncidentSeverityBadge.jsx';
import { IncidentTimeline } from '../components/incidents/IncidentTimeline.jsx';
import { CheckHistoryTable } from '../components/websites/CheckHistoryTable.jsx';
import { fetchIncidentById, formatDurationSeconds } from '../services/incidentService.js';
import { extractApiError } from '../services/authService.js';

function formatTimestamp(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

export function IncidentDetailsPage() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDetails = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await fetchIncidentById(id);
      setData(result);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load incident details.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetails();
  }, [loadDetails]);

  if (loading && !data) {
    return <LoadingState message="Loading incident details and timeline..." />;
  }

  if (!data?.incident) {
    return (
      <div className="space-y-4">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Incidents
        </Link>
        <div className="glass-card rounded-2xl p-6 text-sm text-rose-700">
          {error || 'Incident not found.'}
        </div>
      </div>
    );
  }

  const { incident, timeline, checks } = data;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to="/incidents"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Incidents
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-ink-primary sm:text-2xl">
                {incident.title}
              </h1>
              <IncidentStatusBadge status={incident.status} />
              <IncidentSeverityBadge severity={incident.severity} />
            </div>
            <p className="mt-1.5 max-w-2xl text-sm text-ink-secondary">{incident.description}</p>
            {incident.website && (
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                <Link
                  to={`/websites/${incident.website.id}`}
                  className="font-semibold text-brand-600 hover:text-brand-700"
                >
                  View Website Monitor
                </Link>
                <a
                  href={incident.website.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-ink-muted hover:text-brand-600"
                >
                  {incident.website.url}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={loadDetails}
            disabled={loading}
            className="glass-pill inline-flex w-fit items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Failure Reason"
          value={incident.failureType || 'DOWN'}
          subtitle={incident.failureMessage || 'Endpoint failed health checks'}
          icon={AlertTriangle}
          tone="warning"
        />
        <StatCard
          label="Started At"
          value={formatTimestamp(incident.startedAt)}
          subtitle={`${incident.totalFailedChecks} failed check(s) recorded`}
          icon={ShieldAlert}
          tone="brand"
        />
        <StatCard
          label="Downtime Duration"
          value={formatDurationSeconds(incident.durationSeconds, incident.startedAt, incident.status)}
          subtitle={incident.status === 'OPEN' ? 'Incident currently ongoing' : 'Total outage length'}
          icon={Clock}
          tone="neutral"
        />
        <StatCard
          label="Resolved At"
          value={incident.resolvedAt ? formatTimestamp(incident.resolvedAt) : 'Ongoing'}
          subtitle={
            incident.recoveryStatusCode
              ? `Recovered: HTTP ${incident.recoveryStatusCode} (${incident.recoveryResponseTime ?? 0} ms)`
              : `${incident.totalSuccessfulChecks} recovery check(s)`
          }
          icon={CheckCircle2}
          tone={incident.resolvedAt ? 'success' : 'neutral'}
        />
      </section>

      <section className="glass-card rounded-2xl p-5">
        <div className="mb-4 border-b border-line pb-3">
          <h2 className="text-sm font-semibold text-ink-primary">Incident Timeline</h2>
          <p className="text-xs text-ink-muted">
            Lifecycle events from initial detection through automated recovery
          </p>
        </div>
        <IncidentTimeline events={timeline} />
      </section>

      <CheckHistoryTable checks={checks} loading={false} pagination={null} onPageChange={() => {}} />
    </div>
  );
}
