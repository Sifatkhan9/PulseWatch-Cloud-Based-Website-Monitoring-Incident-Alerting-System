import { Link } from 'react-router-dom';
import { Award, Globe } from 'lucide-react';
import { EmptyState } from '../EmptyState.jsx';
import { formatDurationSeconds } from '../../services/incidentService.js';

export function WebsiteComparisonTable({ comparison, loading }) {
  const items = comparison?.items || [];
  const rankings = comparison?.rankings;

  return (
    <section className="glass-card overflow-hidden rounded-2xl">
      <div className="flex flex-col gap-2 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-ink-primary">Website Performance Comparison</h2>
          <p className="text-xs text-ink-muted">
            Side-by-side availability, latency, and incident metrics across identical reporting windows
          </p>
        </div>

        {rankings && (
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="glass-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-emerald-700">
              <Award className="h-3 w-3" aria-hidden="true" />
              Best: {rankings.bestAvailability.name}
            </span>
          </div>
        )}
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-3 p-5 animate-pulse">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-10 rounded-xl bg-slate-400/15" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          compact
          icon={Globe}
          title="No websites to compare"
          description="Add websites and allow health checks to run to compare availability and response times."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                <th scope="col" className="px-5 py-3.5">
                  Website
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Uptime %
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Avg Latency
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Incidents
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Total Downtime
                </th>
                <th scope="col" className="px-5 py-3.5">
                  Avg Incident Duration
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((row) => (
                <tr key={row.website.id} className="hover:bg-surface-hover/50">
                  <td className="px-5 py-3.5">
                    <Link
                      to={`/websites/${row.website.id}`}
                      className="block font-semibold text-ink-primary hover:text-brand-600"
                    >
                      {row.website.name}
                    </Link>
                    <span className="block max-w-[220px] truncate font-mono text-[11px] text-ink-muted">
                      {row.website.url}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 font-mono font-semibold text-ink-primary">
                    {row.uptimePercentage != null ? (
                      `${row.uptimePercentage}%`
                    ) : (
                      <span className="font-sans font-normal text-ink-muted">Insufficient data</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-ink-secondary">
                    {row.avgResponseTimeMs != null ? `${row.avgResponseTimeMs} ms` : '—'}
                  </td>
                  <td className="px-4 py-3.5 font-mono text-ink-secondary">{row.incidentCount}</td>
                  <td className="px-4 py-3.5 font-mono text-ink-secondary">
                    {formatDurationSeconds(row.totalDowntimeSeconds)}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-ink-secondary">
                    {row.averageIncidentDurationSeconds != null
                      ? formatDurationSeconds(row.averageIncidentDurationSeconds)
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
