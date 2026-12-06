import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { StatCard } from '../components/StatCard.jsx';
import { LoadingState } from '../components/LoadingState.jsx';
import { WebsiteStatusBadge } from '../components/websites/WebsiteStatusBadge.jsx';
import { CheckHistoryChart } from '../components/websites/CheckHistoryChart.jsx';
import { CheckHistoryTable } from '../components/websites/CheckHistoryTable.jsx';
import { IncidentStatusBadge } from '../components/incidents/IncidentStatusBadge.jsx';
import { IncidentSeverityBadge } from '../components/incidents/IncidentSeverityBadge.jsx';
import {
  fetchWebsiteById,
  fetchWebsiteChecks,
  pauseWebsite,
  resumeWebsite,
  runWebsiteHealthCheck,
} from '../services/websiteService.js';
import { fetchWebsiteIncidents, formatDurationSeconds } from '../services/incidentService.js';
import { extractApiError } from '../services/authService.js';

const HISTORY_PAGE_SIZE = 15;

function formatTimestamp(iso) {
  if (!iso) return 'Not checked yet';
  try {
    return new Intl.DateTimeFormat(undefined, {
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

export function WebsiteDetailsPage() {
  const { id } = useParams();

  const [website, setWebsite] = useState(null);
  const [checks, setChecks] = useState([]);
  const [websiteIncidents, setWebsiteIncidents] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);

  const [loadingWebsite, setLoadingWebsite] = useState(true);
  const [loadingChecks, setLoadingChecks] = useState(true);
  const [checking, setChecking] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadWebsite = useCallback(async () => {
    setLoadingWebsite(true);
    try {
      const data = await fetchWebsiteById(id);
      setWebsite(data);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load website details.'));
    } finally {
      setLoadingWebsite(false);
    }
  }, [id]);

  const loadChecks = useCallback(async () => {
    setLoadingChecks(true);
    try {
      const data = await fetchWebsiteChecks(id, { page, limit: HISTORY_PAGE_SIZE });
      setChecks(data.items || []);
      setPagination(data.pagination || null);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load monitoring history.'));
    } finally {
      setLoadingChecks(false);
    }
  }, [id, page]);

  const loadWebsiteIncidents = useCallback(async () => {
    try {
      const data = await fetchWebsiteIncidents(id, { page: 1, limit: 5 });
      setWebsiteIncidents(data.items || []);
    } catch {
      // Non-blocking
    }
  }, [id]);

  useEffect(() => {
    loadWebsite();
    loadWebsiteIncidents();
  }, [loadWebsite, loadWebsiteIncidents]);

  useEffect(() => {
    loadChecks();
  }, [loadChecks]);

  async function handleCheckNow() {
    if (!website) return;
    setChecking(true);
    setError('');
    setNotice('');
    try {
      const result = await runWebsiteHealthCheck(website.id);
      setPage(1);
      await Promise.all([loadWebsite(), loadChecks(), loadWebsiteIncidents()]);

      if (result.status === 'UP') {
        setNotice(`Check succeeded: UP (HTTP ${result.statusCode}, ${result.responseTime} ms).`);
      } else {
        setError(
          `Check reported DOWN (${result.statusCode ? `HTTP ${result.statusCode}, ` : ''}${result.responseTime} ms) — ${result.errorMessage || result.errorType || 'Failure'}`
        );
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to execute health check.'));
    } finally {
      setChecking(false);
    }
  }

  async function handleToggleActive() {
    if (!website) return;
    setToggling(true);
    setError('');
    try {
      const updated = website.isActive
        ? await pauseWebsite(website.id)
        : await resumeWebsite(website.id);
      setWebsite(updated);
      setNotice(
        updated.isActive ? 'Monitoring resumed for this website.' : 'Monitoring paused for this website.'
      );
    } catch (err) {
      setError(extractApiError(err, 'Failed to update monitoring state.'));
    } finally {
      setToggling(false);
    }
  }

  if (loadingWebsite && !website) {
    return <LoadingState message="Loading website monitoring details..." />;
  }

  if (!website) {
    return (
      <div className="space-y-4">
        <Link
          to="/websites"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Websites
        </Link>
        <div className="glass-card rounded-2xl p-6 text-sm text-rose-700">
          {error || 'Website not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          to="/websites"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 hover:text-brand-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Websites
        </Link>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-semibold tracking-tight text-ink-primary sm:text-2xl">
                {website.name}
              </h1>
              <WebsiteStatusBadge status={website.currentStatus} isActive={website.isActive} />
            </div>
            <a
              href={website.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1.5 font-mono text-xs text-ink-secondary hover:text-brand-600"
            >
              {website.url}
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleToggleActive}
              disabled={toggling || checking}
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover disabled:opacity-50 transition-colors"
            >
              {website.isActive ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Resume
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleCheckNow}
              disabled={checking || !website.isActive}
              title={website.isActive ? 'Run a live HTTP health check' : 'Resume monitoring to check'}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 disabled:opacity-50 transition-all"
            >
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Activity className="h-4 w-4" aria-hidden="true" />
              )}
              {checking ? 'Checking...' : 'Check Now'}
            </button>
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="glass-card flex items-center justify-between gap-3 rounded-2xl border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-700"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss notification"
            className="rounded-md p-1 hover:bg-emerald-500/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="glass-card flex items-center justify-between gap-3 rounded-2xl border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700"
        >
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
            className="rounded-md p-1 hover:bg-rose-500/10"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <section aria-label="Latest check metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Current Status"
          value={website.currentStatus}
          subtitle={website.isActive ? `${website.checkType} monitor active` : 'Monitoring paused'}
          icon={ShieldCheck}
          tone={
            website.currentStatus === 'UP'
              ? 'success'
              : website.currentStatus === 'DOWN'
                ? 'warning'
                : 'neutral'
          }
        />
        <StatCard
          label="Last Response Time"
          value={website.lastResponseTime != null ? `${website.lastResponseTime} ms` : '—'}
          subtitle={`Timeout limit: ${Math.round(website.timeout / 1000)}s`}
          icon={Clock}
          tone="brand"
        />
        <StatCard
          label="Last HTTP Status"
          value={website.lastStatusCode != null ? String(website.lastStatusCode) : '—'}
          subtitle={`Expected: ${(website.expectedStatusCodes || [200]).join(', ')}`}
          icon={Globe}
          tone="neutral"
        />
        <StatCard
          label="Last Checked"
          value={website.lastCheckedAt ? formatTimestamp(website.lastCheckedAt) : 'Never'}
          subtitle={
            website.isActive && website.monitoringEnabled !== false
              ? website.nextCheckAt
                ? `Auto ON · Next: ${formatTimestamp(website.nextCheckAt)}`
                : `Auto ON · Every ${website.monitoringInterval}s`
              : 'Auto monitoring disabled'
          }
          icon={Activity}
          tone="neutral"
        />
      </section>

      <CheckHistoryChart checks={checks} />

      <section className="glass-card rounded-2xl">
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">Website Incidents</h2>
            <p className="text-xs text-ink-muted">Recent outages detected for this endpoint</p>
          </div>
          <Link
            to="/incidents"
            className="text-xs font-medium text-brand-600 hover:text-brand-700"
          >
            All incidents
          </Link>
        </div>

        {websiteIncidents.length === 0 ? (
          <p className="px-5 py-6 text-center text-xs text-ink-muted">
            No incidents have been recorded for this website.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {websiteIncidents.map((inc) => (
              <li
                key={inc.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-hover/50"
              >
                <div className="min-w-0">
                  <Link
                    to={`/incidents/${inc.id}`}
                    className="block truncate text-xs font-semibold text-ink-primary hover:text-brand-600"
                  >
                    {inc.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Started {formatTimestamp(inc.startedAt)} · Duration{' '}
                    {formatDurationSeconds(inc.durationSeconds, inc.startedAt, inc.status)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <IncidentSeverityBadge severity={inc.severity} />
                  <IncidentStatusBadge status={inc.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <CheckHistoryTable
        checks={checks}
        loading={loadingChecks}
        pagination={pagination}
        onPageChange={setPage}
      />
    </div>
  );
}
