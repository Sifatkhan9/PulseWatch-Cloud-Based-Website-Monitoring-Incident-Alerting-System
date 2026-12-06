import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { EmptyState } from '../EmptyState.jsx';
import { WebsiteStatusBadge } from './WebsiteStatusBadge.jsx';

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

export function CheckHistoryTable({ checks, loading, pagination, onPageChange }) {
  if (loading && checks.length === 0) {
    return (
      <section className="glass-card overflow-hidden rounded-2xl">
        <div className="divide-y divide-line">
          {[1, 2, 3, 4].map((row) => (
            <div key={row} className="flex items-center justify-between gap-4 px-5 py-4 animate-pulse">
              <div className="h-3.5 w-44 rounded bg-slate-400/20" />
              <div className="h-5 w-16 rounded-full bg-slate-400/20" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!loading && checks.length === 0) {
    return (
      <section className="glass-card overflow-hidden rounded-2xl">
        <EmptyState
          icon={History}
          title="No health checks recorded yet"
          description="Click Check Now above to run your first live HTTP health check and start recording latency and availability history."
        />
      </section>
    );
  }

  return (
    <section className="glass-card overflow-hidden rounded-2xl">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-sm font-semibold text-ink-primary">Monitoring History</h2>
        <p className="text-xs text-ink-muted">
          Chronological record of every health check executed for this endpoint
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              <th scope="col" className="px-5 py-3.5">
                Checked At
              </th>
              <th scope="col" className="px-4 py-3.5">
                Status
              </th>
              <th scope="col" className="px-4 py-3.5">
                HTTP Status Code
              </th>
              <th scope="col" className="px-4 py-3.5">
                Response Time
              </th>
              <th scope="col" className="px-5 py-3.5">
                Error
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {checks.map((check) => (
              <tr key={check.id} className="transition-colors hover:bg-surface-hover/50">
                <td className="px-5 py-3.5 text-xs font-medium text-ink-primary">
                  {formatTimestamp(check.checkedAt)}
                </td>
                <td className="px-4 py-3.5">
                  <WebsiteStatusBadge status={check.status} isActive />
                </td>
                <td className="px-4 py-3.5 font-mono text-xs text-ink-secondary">
                  {check.statusCode != null ? check.statusCode : '—'}
                </td>
                <td className="px-4 py-3.5 font-mono text-xs text-ink-secondary">
                  {check.responseTime} ms
                </td>
                <td className="px-5 py-3.5 text-xs">
                  {check.errorType ? (
                    <div className="max-w-xs">
                      <span className="inline-block rounded-md bg-rose-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-700">
                        {check.errorType}
                      </span>
                      {check.errorMessage && (
                        <p className="mt-1 truncate text-ink-muted" title={check.errorMessage}>
                          {check.errorMessage}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="text-ink-muted">—</span>
                  )}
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
            {pagination.total} total {pagination.total === 1 ? 'record' : 'records'})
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
