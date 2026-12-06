import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  Globe,
  Plus,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.jsx';
import { StatCard } from '../components/StatCard.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { WebsiteStatusBadge } from '../components/websites/WebsiteStatusBadge.jsx';
import { AddWebsiteModal } from '../components/websites/AddWebsiteModal.jsx';
import { IncidentStatusBadge } from '../components/incidents/IncidentStatusBadge.jsx';
import { IncidentSeverityBadge } from '../components/incidents/IncidentSeverityBadge.jsx';
import { fetchMonitoringStatus, fetchWebsites } from '../services/websiteService.js';
import {
  fetchActiveIncidents,
  fetchIncidents,
  fetchIncidentStats,
  formatDurationSeconds,
} from '../services/incidentService.js';

function formatTime(iso) {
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

export function DashboardPage() {
  const [monitoringStatus, setMonitoringStatus] = useState(null);
  const [incidentStats, setIncidentStats] = useState(null);
  const [activeIncidents, setActiveIncidents] = useState([]);
  const [recentIncidents, setRecentIncidents] = useState([]);
  const [recentWebsites, setRecentWebsites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [addModalOpen, setAddModalOpen] = useState(false);

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [statusData, listData, incStats, activeInc, recentInc] = await Promise.all([
        fetchMonitoringStatus(),
        fetchWebsites({ page: 1, limit: 6, sort: 'newest' }),
        fetchIncidentStats(),
        fetchActiveIncidents(),
        fetchIncidents({ page: 1, limit: 5, sort: 'newest' }),
      ]);
      setMonitoringStatus(statusData);
      setRecentWebsites(listData.items || []);
      setIncidentStats(incStats);
      setActiveIncidents(activeInc || []);
      setRecentIncidents(recentInc.items || []);
    } catch {
      setError('Unable to load live monitoring and incident status. Please try refreshing.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description="Live overview of your automatically monitored websites, scheduled checks, and active incidents."
        actions={
          <>
            <button
              type="button"
              onClick={loadDashboardData}
              disabled={loading}
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-sm font-medium text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 transition-all"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add Website
            </button>
          </>
        }
      />

      {error && (
        <div
          role="alert"
          className="glass-card rounded-2xl border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700"
        >
          {error}
        </div>
      )}

      {activeIncidents.length > 0 && (
        <section
          aria-label="Active outages"
          className="glass-card rounded-2xl border-rose-500/30 bg-rose-500/10 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-rose-700">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {activeIncidents.length}{' '}
                {activeIncidents.length === 1
                  ? 'website is currently experiencing downtime'
                  : 'websites are currently experiencing downtime'}
              </span>
            </div>
            <Link
              to="/incidents"
              className="text-xs font-semibold text-rose-700 underline hover:text-rose-800"
            >
              View active incidents
            </Link>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {activeIncidents.map((inc) => (
              <Link
                key={inc.id}
                to={`/incidents/${inc.id}`}
                className="glass-pill inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-ink-primary hover:bg-surface-hover"
              >
                <span className="h-2 w-2 rounded-full bg-rose-500 animate-pulse" />
                <span>{inc.website?.name || inc.title}</span>
                <span className="font-mono text-[11px] text-ink-muted">
                  {formatDurationSeconds(inc.durationSeconds, inc.startedAt, inc.status)}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-label="Overview metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total Monitored Websites"
          value={loading && !monitoringStatus ? '...' : String(monitoringStatus?.totalWebsites ?? 0)}
          subtitle={
            monitoringStatus?.totalWebsites
              ? `${monitoringStatus.monitoringEnabledCount} auto-enabled · ${monitoringStatus.pausedCount} paused`
              : 'No endpoints configured'
          }
          icon={Globe}
          tone="brand"
        />
        <StatCard
          label="Websites UP / DOWN"
          value={
            loading && !monitoringStatus
              ? '...'
              : `${monitoringStatus?.upCount ?? 0} / ${monitoringStatus?.downCount ?? 0}`
          }
          subtitle={
            monitoringStatus?.nextScheduledCheckAt
              ? `Next check: ${formatTime(monitoringStatus.nextScheduledCheckAt)}`
              : `${monitoringStatus?.unknownCount ?? 0} unknown or paused`
          }
          icon={Radio}
          tone={monitoringStatus?.downCount > 0 ? 'warning' : 'success'}
        />
        <StatCard
          label="Active Incidents"
          value={loading && !incidentStats ? '...' : String(incidentStats?.open ?? 0)}
          subtitle={
            incidentStats?.open > 0
              ? 'Requires attention'
              : 'No open outages'
          }
          icon={AlertTriangle}
          tone={incidentStats?.open > 0 ? 'warning' : 'success'}
        />
        <StatCard
          label="Total / Resolved Incidents"
          value={
            loading && !incidentStats
              ? '...'
              : `${incidentStats?.total ?? 0} / ${incidentStats?.resolved ?? 0}`
          }
          subtitle={
            incidentStats?.averageDurationSeconds != null
              ? `Avg recovery: ${formatDurationSeconds(incidentStats.averageDurationSeconds)}`
              : 'No resolved incidents yet'
          }
          icon={CheckCircle2}
          tone="neutral"
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="glass-card rounded-2xl">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-ink-primary">Monitored Websites</h2>
              <p className="text-xs text-ink-muted">
                Live status, response time, and next scheduled background check
              </p>
            </div>
            <Link
              to="/websites"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              Manage all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {loading && recentWebsites.length === 0 ? (
            <div className="space-y-3 p-5 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded-xl bg-slate-400/15" />
              ))}
            </div>
          ) : recentWebsites.length === 0 ? (
            <EmptyState
              compact
              icon={Globe}
              title="No websites added yet."
              description="Add your first website or API endpoint to start automatic background health checks."
              action={
                <button
                  type="button"
                  onClick={() => setAddModalOpen(true)}
                  className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-ink-primary hover:bg-surface-hover transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Your First Website
                </button>
              }
            />
          ) : (
            <ul className="divide-y divide-line">
              {recentWebsites.map((site) => (
                <li
                  key={site.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-hover/50 transition-colors"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/websites/${site.id}`}
                      className="block truncate text-sm font-semibold text-ink-primary hover:text-brand-600"
                    >
                      {site.name}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                      <a
                        href={site.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-[200px] items-center gap-1 hover:text-brand-600"
                      >
                        <span className="truncate font-mono">{site.url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                      </a>
                      <span>·</span>
                      <span>
                        {site.lastResponseTime != null ? `${site.lastResponseTime} ms` : 'No checks yet'}
                      </span>
                    </div>
                  </div>
                  <WebsiteStatusBadge status={site.currentStatus} isActive={site.isActive} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass-card rounded-2xl">
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-ink-primary">Recent Incidents</h2>
              <p className="text-xs text-ink-muted">Downtime events and automated recoveries</p>
            </div>
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700"
            >
              View all
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {loading && recentIncidents.length === 0 ? (
            <div className="space-y-3 p-5 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-12 rounded-xl bg-slate-400/15" />
              ))}
            </div>
          ) : recentIncidents.length === 0 ? (
            <EmptyState
              compact
              icon={AlertTriangle}
              title="No incidents recorded"
              description="Incidents are opened automatically after consecutive failed checks and resolved when services recover."
            />
          ) : (
            <ul className="divide-y divide-line">
              {recentIncidents.map((inc) => (
                <li
                  key={inc.id}
                  className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-hover/50 transition-colors"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/incidents/${inc.id}`}
                      className="block truncate text-sm font-semibold text-ink-primary hover:text-brand-600"
                    >
                      {inc.title}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-ink-muted">
                      Started {formatTime(inc.startedAt)} · Duration{' '}
                      {formatDurationSeconds(inc.durationSeconds, inc.startedAt, inc.status)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <IncidentSeverityBadge severity={inc.severity} />
                    <IncidentStatusBadge status={inc.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <AddWebsiteModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onCreated={loadDashboardData}
      />
    </div>
  );
}
