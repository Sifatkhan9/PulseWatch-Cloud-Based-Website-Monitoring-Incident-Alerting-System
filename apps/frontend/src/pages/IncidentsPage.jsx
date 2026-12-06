import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { IncidentStats } from '../components/incidents/IncidentStats.jsx';
import { IncidentStatusBadge } from '../components/incidents/IncidentStatusBadge.jsx';
import { IncidentSeverityBadge } from '../components/incidents/IncidentSeverityBadge.jsx';
import {
  fetchIncidents,
  fetchIncidentStats,
  formatDurationSeconds,
} from '../services/incidentService.js';
import { extractApiError } from '../services/authService.js';

const PAGE_SIZE = 10;

const STATUS_FILTERS = [
  { id: 'all', label: 'All Incidents' },
  { id: 'OPEN', label: 'Open' },
  { id: 'RESOLVED', label: 'Resolved' },
];

const SEVERITY_OPTIONS = [
  { value: 'all', label: 'All Severities' },
  { value: 'CRITICAL', label: 'Critical' },
  { value: 'HIGH', label: 'High' },
  { value: 'MEDIUM', label: 'Medium' },
  { value: 'LOW', label: 'Low' },
];

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

export function IncidentsPage() {
  const [incidents, setIncidents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [stats, setStats] = useState(null);

  const [statusFilter, setStatusFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingStats, setLoadingStats] = useState(true);
  const [error, setError] = useState('');

  const loadStats = useCallback(async () => {
    setLoadingStats(true);
    try {
      const data = await fetchIncidentStats();
      setStats(data);
    } catch {
      // List error banner covers API errors
    } finally {
      setLoadingStats(false);
    }
  }, []);

  const loadIncidents = useCallback(async () => {
    setLoadingList(true);
    setError('');
    try {
      const data = await fetchIncidents({
        page,
        limit: PAGE_SIZE,
        status: statusFilter,
        severity: severityFilter,
        sort,
      });
      setIncidents(data.items || []);
      setPagination(data.pagination || null);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load incidents.'));
    } finally {
      setLoadingList(false);
    }
  }, [page, statusFilter, severityFilter, sort]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  useEffect(() => {
    loadIncidents();
  }, [loadIncidents]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadStats(), loadIncidents()]);
  }, [loadStats, loadIncidents]);

  const hasFilters = statusFilter !== 'all' || severityFilter !== 'all';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Incidents"
        description="Track automatically detected downtime events, severity levels, and service recoveries."
        actions={
          <button
            type="button"
            onClick={refreshAll}
            disabled={loadingList}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingList ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        }
      />

      {error && (
        <div
          role="alert"
          className="glass-card flex items-center gap-2.5 rounded-2xl border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <IncidentStats stats={stats} loading={loadingStats} />

      <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map((opt) => {
            const selected = statusFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setStatusFilter(opt.id);
                  setPage(1);
                }}
                aria-pressed={selected}
                className={[
                  'rounded-full px-3 py-1 text-xs font-medium transition-all',
                  selected
                    ? 'bg-brand-500 text-white shadow-sm shadow-brand-500/25'
                    : 'glass-pill text-ink-secondary hover:text-ink-primary',
                ].join(' ')}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by severity"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value);
              setPage(1);
            }}
            className="glass-subtle rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary focus:border-brand-500 focus:outline-none"
          >
            {SEVERITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort incidents"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value);
              setPage(1);
            }}
            className="glass-subtle rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary focus:border-brand-500 focus:outline-none"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>

      <section className="glass-card overflow-hidden rounded-2xl">
        {loadingList && incidents.length === 0 ? (
          <div className="divide-y divide-line">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center justify-between px-5 py-4 animate-pulse">
                <div className="space-y-2">
                  <div className="h-3.5 w-48 rounded bg-slate-400/25" />
                  <div className="h-2.5 w-32 rounded bg-slate-400/15" />
                </div>
                <div className="h-5 w-16 rounded-full bg-slate-400/20" />
              </div>
            ))}
          </div>
        ) : incidents.length === 0 ? (
          <EmptyState
            icon={AlertTriangle}
            title={hasFilters ? 'No matching incidents' : 'No incidents recorded'}
            description={
              hasFilters
                ? 'No incidents match your current status or severity filters.'
                : 'No outages have been detected yet. Incidents open automatically after consecutive failed health checks.'
            }
            action={
              hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSeverityFilter('all');
                    setPage(1);
                  }}
                  className="glass-pill rounded-xl px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover"
                >
                  Clear filters
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th scope="col" className="px-5 py-3.5">
                      Incident
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Website
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Severity
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Started
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Duration
                    </th>
                    <th scope="col" className="px-4 py-3.5">
                      Resolved
                    </th>
                    <th scope="col" className="px-5 py-3.5 text-right">
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {incidents.map((incident) => (
                    <tr key={incident.id} className="transition-colors hover:bg-surface-hover/50">
                      <td className="px-5 py-3.5">
                        <Link
                          to={`/incidents/${incident.id}`}
                          className="block max-w-[230px] truncate font-semibold text-ink-primary hover:text-brand-600"
                        >
                          {incident.title}
                        </Link>
                        {incident.failureType && (
                          <span className="mt-0.5 inline-block font-mono text-[11px] text-ink-muted">
                            {incident.failureType}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink-secondary">
                        {incident.website ? (
                          <Link
                            to={`/websites/${incident.website.id}`}
                            className="font-medium hover:text-brand-600"
                          >
                            {incident.website.name}
                          </Link>
                        ) : (
                          <span className="text-ink-muted">Deleted website</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <IncidentStatusBadge status={incident.status} />
                      </td>
                      <td className="px-4 py-3.5">
                        <IncidentSeverityBadge severity={incident.severity} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink-secondary">
                        {formatDateTime(incident.startedAt)}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-xs text-ink-primary">
                        {formatDurationSeconds(
                          incident.durationSeconds,
                          incident.startedAt,
                          incident.status
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-ink-muted">
                        {incident.resolvedAt ? formatDateTime(incident.resolvedAt) : 'Ongoing'}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Link
                          to={`/incidents/${incident.id}`}
                          className="glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-brand-600 hover:bg-brand-500/10"
                        >
                          Inspect
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination && pagination.total > 0 && (
              <div className="flex flex-col gap-3 border-t border-line px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-ink-muted">
                  Page <span className="font-semibold text-ink-primary">{pagination.page}</span> of{' '}
                  <span className="font-semibold text-ink-primary">{pagination.totalPages}</span> (
                  {pagination.total} total)
                </p>
                <div className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => p - 1)}
                    disabled={!pagination.hasPrevPage || loadingList}
                    className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-surface-hover disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage((p) => p + 1)}
                    disabled={!pagination.hasNextPage || loadingList}
                    className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-surface-hover disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
