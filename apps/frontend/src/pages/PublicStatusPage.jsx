import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  HelpCircle,
  RefreshCw,
  Wrench,
} from 'lucide-react';
import { fetchPublicStatus, fetchPublicUptime } from '../services/statusPageService.js';
import { formatDurationSeconds } from '../services/incidentService.js';

const STATUS_META = {
  OPERATIONAL: {
    label: 'All Systems Operational',
    short: 'Operational',
    banner: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-700',
    badge: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700',
    dot: 'bg-emerald-500',
    icon: CheckCircle2,
  },
  DEGRADED: {
    label: 'Degraded Performance',
    short: 'Degraded',
    banner: 'border-amber-500/35 bg-amber-500/15 text-amber-700',
    badge: 'border-amber-500/30 bg-amber-500/15 text-amber-700',
    dot: 'bg-amber-500',
    icon: AlertTriangle,
  },
  PARTIAL_OUTAGE: {
    label: 'Partial System Outage',
    short: 'Partial Outage',
    banner: 'border-orange-500/35 bg-orange-500/15 text-orange-700',
    badge: 'border-orange-500/30 bg-orange-500/15 text-orange-700',
    dot: 'bg-orange-500',
    icon: AlertTriangle,
  },
  MAJOR_OUTAGE: {
    label: 'Major System Outage',
    short: 'Major Outage',
    banner: 'border-rose-500/35 bg-rose-500/15 text-rose-700',
    badge: 'border-rose-500/30 bg-rose-500/15 text-rose-700',
    dot: 'bg-rose-500',
    icon: AlertTriangle,
  },
  UNDER_MAINTENANCE: {
    label: 'Scheduled Maintenance In Progress',
    short: 'Maintenance',
    banner: 'border-sky-500/35 bg-sky-500/15 text-sky-700',
    badge: 'border-sky-500/30 bg-sky-500/15 text-sky-700',
    dot: 'bg-sky-500',
    icon: Wrench,
  },
  UNKNOWN: {
    label: 'Status Unknown',
    short: 'Unknown',
    banner: 'border-slate-500/30 bg-slate-500/10 text-ink-secondary',
    badge: 'border-slate-500/30 bg-slate-500/10 text-ink-secondary',
    dot: 'bg-slate-400',
    icon: HelpCircle,
  },
};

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

export function PublicStatusPage() {
  const { slug } = useParams();
  const [data, setData] = useState(null);
  const [uptimeSeries, setUptimeSeries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    setNotFound(false);
    try {
      const [statusData, uptimeData] = await Promise.all([
        fetchPublicStatus(slug),
        fetchPublicUptime(slug).catch(() => ({ series: [] })),
      ]);
      setData(statusData);
      setUptimeSeries(uptimeData?.series || []);
      if (statusData?.page?.name) {
        document.title = `${statusData.page.name} — Service Status`;
      }
    } catch (err) {
      if (err?.response?.status === 404) {
        setNotFound(true);
      } else {
        setError('Unable to load status page right now. Please try again shortly.');
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="glass-card rounded-2xl px-8 py-6 text-center">
          <span className="mx-auto block h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-brand-500" />
          <p className="mt-3 text-xs font-medium text-ink-muted">Loading live service status...</p>
        </div>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="glass-card max-w-md rounded-2xl p-8 text-center">
          <HelpCircle className="mx-auto h-8 w-8 text-ink-muted" aria-hidden="true" />
          <h1 className="mt-4 text-lg font-semibold text-ink-primary">Status Page Not Found</h1>
          <p className="mt-2 text-xs leading-relaxed text-ink-muted">
            This status page does not exist or has not been published yet.
          </p>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="glass-card max-w-md rounded-2xl p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-500" aria-hidden="true" />
          <h1 className="mt-4 text-lg font-semibold text-ink-primary">Status Unavailable</h1>
          <p className="mt-2 text-xs text-ink-muted">{error}</p>
          <button
            type="button"
            onClick={loadStatus}
            className="mt-5 rounded-xl bg-brand-500 px-4 py-2 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const { page, overallStatus, services, activeIncidents, resolvedIncidents, maintenances, lastUpdatedAt } =
    data;
  const overallMeta = STATUS_META[overallStatus] || STATUS_META.UNKNOWN;
  const OverallIcon = overallMeta.icon;

  return (
    <div className="min-h-screen px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {page.logoUrl ? (
              <img
                src={page.logoUrl}
                alt={`${page.name} logo`}
                className="h-10 w-10 rounded-xl object-contain bg-white/80 p-1 shadow-sm"
              />
            ) : (
              <span
                className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md"
                style={{ backgroundColor: page.accentColor || '#4f46e5' }}
              >
                <Activity className="h-5 w-5" aria-hidden="true" />
              </span>
            )}
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-ink-primary sm:text-2xl">
                {page.name}
              </h1>
              {page.description && <p className="text-xs text-ink-secondary">{page.description}</p>}
            </div>
          </div>

          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="glass-pill inline-flex w-fit items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-ink-secondary hover:text-ink-primary"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Updated {formatDateTime(lastUpdatedAt)}
          </button>
        </header>

        <section
          aria-live="polite"
          className={`glass-card flex items-center gap-3 rounded-2xl border px-5 py-4 ${overallMeta.banner}`}
        >
          <OverallIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="text-sm font-semibold">{overallMeta.label}</span>
        </section>

        {maintenances.length > 0 && (
          <section className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Wrench className="h-4 w-4 text-sky-600" aria-hidden="true" />
              Scheduled Maintenance
            </h2>
            <div className="space-y-2.5">
              {maintenances.map((m) => (
                <div key={m.id} className="glass-subtle rounded-xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-ink-primary">{m.title}</span>
                    <span className="rounded-full border border-sky-500/30 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase text-sky-700">
                      {m.status.replace('_', ' ')}
                    </span>
                  </div>
                  {m.description && (
                    <p className="mt-1.5 text-xs text-ink-secondary">{m.description}</p>
                  )}
                  <p className="mt-2 text-[11px] text-ink-muted">
                    Window: {formatDateTime(m.scheduledStartAt)} — {formatDateTime(m.scheduledEndAt)}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="glass-card overflow-hidden rounded-2xl">
          <div className="border-b border-line px-5 py-4">
            <h2 className="text-sm font-semibold text-ink-primary">Services</h2>
          </div>

          {services.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-ink-muted">
              No public services are currently listed on this status page.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {services.map((svc) => {
                const meta = STATUS_META[svc.status] || STATUS_META.UNKNOWN;
                return (
                  <li
                    key={svc.name}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink-primary">{svc.name}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        {page.showUptime && (
                          <span>
                            30d Uptime:{' '}
                            <strong className="font-mono text-ink-secondary">
                              {svc.uptime30d?.uptimePercentage != null
                                ? `${svc.uptime30d.uptimePercentage}%`
                                : 'Insufficient data'}
                            </strong>
                          </span>
                        )}
                        {page.showResponseTime && svc.lastResponseTimeMs != null && (
                          <span>· {svc.lastResponseTimeMs} ms</span>
                        )}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${meta.badge}`}
                    >
                      <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                      {meta.short}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {page.showUptime && uptimeSeries.length > 0 && (
          <section className="glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink-primary">30-Day Uptime History</h2>
              <span className="text-[11px] text-ink-muted">Daily availability (UTC)</span>
            </div>
            <div className="mt-4 flex items-end gap-1 h-12" role="img" aria-label="30-day uptime bars">
              {uptimeSeries.slice(-30).map((day) => {
                const colorClass = !day.hasData
                  ? 'bg-slate-400/25'
                  : day.uptimePercentage >= 99.5
                    ? 'bg-emerald-500'
                    : day.uptimePercentage >= 95
                      ? 'bg-amber-500'
                      : 'bg-rose-500';
                return (
                  <div
                    key={day.date}
                    title={`${day.date.slice(0, 10)}: ${
                      day.hasData ? `${day.uptimePercentage}%` : 'No data'
                    }`}
                    className={`flex-1 rounded-sm h-full transition-opacity hover:opacity-80 ${colorClass}`}
                  />
                );
              })}
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-ink-muted">
              <span>30 days ago</span>
              <span>Today</span>
            </div>
          </section>
        )}

        {activeIncidents.length > 0 && (
          <section className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-rose-700">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Active Incidents
            </h2>
            {activeIncidents.map((inc) => (
              <div key={inc.id} className="glass-subtle rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-ink-primary">{inc.title}</span>
                  <span className="rounded-full border border-rose-500/30 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-rose-700">
                    OPEN
                  </span>
                </div>
                <p className="text-xs text-ink-secondary">{inc.description}</p>
                <p className="text-[11px] text-ink-muted">Started {formatDateTime(inc.startedAt)}</p>
              </div>
            ))}
          </section>
        )}

        {page.showIncidentHistory && (
          <section className="glass-card rounded-2xl p-5 space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Clock className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Past Incidents
            </h2>
            {resolvedIncidents.length === 0 ? (
              <p className="text-xs text-ink-muted">No past incidents recorded.</p>
            ) : (
              <div className="space-y-2.5">
                {resolvedIncidents.map((inc) => (
                  <div key={inc.id} className="glass-subtle rounded-xl p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink-primary">{inc.title}</span>
                      <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                        RESOLVED · {formatDurationSeconds(inc.durationSeconds)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-ink-secondary">{inc.description}</p>
                    <p className="mt-1.5 text-[11px] text-ink-muted">
                      {formatDateTime(inc.startedAt)} — {formatDateTime(inc.resolvedAt)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="pt-4 text-center text-xs text-ink-muted">
          Powered by <span className="font-semibold text-ink-secondary">PulseWatch</span>
        </footer>
      </div>
    </div>
  );
}
