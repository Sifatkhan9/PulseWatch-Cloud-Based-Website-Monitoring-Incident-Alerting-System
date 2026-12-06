import { ChevronLeft, ChevronRight, ExternalLink, Globe, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { EmptyState } from '../EmptyState.jsx';
import { WebsiteStatusBadge } from './WebsiteStatusBadge.jsx';
import { WebsiteActions } from './WebsiteActions.jsx';

function formatInterval(seconds) {
  if (seconds < 60) return `${seconds}s`;
  const mins = seconds / 60;
  return `${mins} min`;
}

function formatDateTime(isoDate) {
  if (!isoDate) return 'Never';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(isoDate));
  } catch {
    return '—';
  }
}

export function WebsiteTable({
  websites,
  loading,
  pagination,
  hasActiveFilters,
  busyId,
  checkingId,
  onPageChange,
  onAddClick,
  onClearFilters,
  onCheckNow,
  onEdit,
  onToggleActive,
  onDelete,
}) {
  if (loading && websites.length === 0) {
    return (
      <section className="glass-card overflow-hidden rounded-2xl">
        <div className="divide-y divide-line">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse">
              <div className="space-y-2">
                <div className="h-3.5 w-40 rounded bg-slate-400/25" />
                <div className="h-2.5 w-56 rounded bg-slate-400/15" />
              </div>
              <div className="h-6 w-20 rounded-full bg-slate-400/20" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!loading && websites.length === 0) {
    return (
      <section className="glass-card overflow-hidden rounded-2xl">
        {hasActiveFilters ? (
          <EmptyState
            icon={Globe}
            title="No matching websites"
            description="No websites match your current search or filter criteria."
            action={
              <button
                type="button"
                onClick={onClearFilters}
                className="glass-pill rounded-xl px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover transition-colors"
              >
                Clear filters
              </button>
            }
          />
        ) : (
          <EmptyState
            icon={Globe}
            title="No websites added yet."
            description="Register your first website or API endpoint to configure monitoring intervals, timeouts, and status checks."
            action={
              <button
                type="button"
                onClick={onAddClick}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 transition-all"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Your First Website
              </button>
            }
          />
        )}
      </section>
    );
  }

  return (
    <section className="glass-card overflow-hidden rounded-2xl">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <th scope="col" className="px-5 py-3.5">
                Website
              </th>
              <th scope="col" className="px-4 py-3.5">
                Status
              </th>
              <th scope="col" className="px-4 py-3.5">
                HTTP / Latency
              </th>
              <th scope="col" className="px-4 py-3.5">
                Last / Next Check
              </th>
              <th scope="col" className="px-4 py-3.5">
                Auto Schedule
              </th>
              <th scope="col" className="px-5 py-3.5 text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {websites.map((website) => (
              <tr key={website.id} className="transition-colors hover:bg-surface-hover/60">
                <td className="px-5 py-3.5">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-brand-500/10 text-brand-600">
                      <Globe className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <Link
                        to={`/websites/${website.id}`}
                        className="block truncate font-semibold text-ink-primary hover:text-brand-600 transition-colors"
                      >
                        {website.name}
                      </Link>
                      <a
                        href={website.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-[240px] items-center gap-1 text-xs text-ink-muted hover:text-brand-600 transition-colors"
                        title={website.url}
                      >
                        <span className="truncate font-mono">{website.url}</span>
                        <ExternalLink className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
                      </a>
                      {website.lastError && (
                        <p
                          className="mt-1 max-w-[260px] truncate text-[11px] text-rose-600"
                          title={website.lastError}
                        >
                          {website.lastError}
                        </p>
                      )}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3.5">
                  <WebsiteStatusBadge status={website.currentStatus} isActive={website.isActive} />
                </td>
                <td className="px-4 py-3.5 text-xs">
                  <div className="font-mono text-ink-primary">
                    {website.lastStatusCode != null ? `HTTP ${website.lastStatusCode}` : '—'}
                  </div>
                  <div className="mt-0.5 text-ink-muted">
                    {website.lastResponseTime != null ? `${website.lastResponseTime} ms` : '—'}
                  </div>
                </td>
                <td className="px-4 py-3.5 text-xs">
                  <div className="text-ink-primary">{formatDateTime(website.lastCheckedAt)}</div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    {website.isActive && website.monitoringEnabled !== false && website.nextCheckAt
                      ? `Next: ${formatDateTime(website.nextCheckAt)}`
                      : 'Paused'}
                  </div>
                </td>
                <td className="px-4 py-3.5 text-xs">
                  <div className="font-medium text-ink-secondary">
                    Every {formatInterval(website.monitoringInterval)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    {website.isActive && website.monitoringEnabled !== false
                      ? 'Auto: Enabled'
                      : 'Auto: Disabled'}
                  </div>
                </td>
                <td className="px-5 py-3.5 text-right">
                  <WebsiteActions
                    website={website}
                    busyId={busyId}
                    checkingId={checkingId}
                    onCheckNow={onCheckNow}
                    onEdit={onEdit}
                    onToggleActive={onToggleActive}
                    onDelete={onDelete}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination && pagination.total > 0 && (
        <div className="flex flex-col gap-3 border-t border-line px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-ink-muted">
            Showing page <span className="font-semibold text-ink-primary">{pagination.page}</span> of{' '}
            <span className="font-semibold text-ink-primary">{pagination.totalPages}</span> (
            {pagination.total} total {pagination.total === 1 ? 'website' : 'websites'})
          </p>

          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={() => onPageChange(pagination.page - 1)}
              disabled={!pagination.hasPrevPage || loading}
              className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-surface-hover disabled:opacity-40 transition-colors"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              onClick={() => onPageChange(pagination.page + 1)}
              disabled={!pagination.hasNextPage || loading}
              className="glass-pill inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary hover:bg-surface-hover disabled:opacity-40 transition-colors"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
