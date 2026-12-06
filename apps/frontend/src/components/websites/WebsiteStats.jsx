import { AlertTriangle, CheckCircle2, Globe, PauseCircle } from 'lucide-react';
import { StatCard } from '../StatCard.jsx';

export function WebsiteStats({ stats, loading }) {
  if (loading && !stats) {
    return (
      <section aria-label="Website statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="glass-card h-28 animate-pulse rounded-2xl p-5">
            <div className="h-3 w-24 rounded bg-slate-400/20" />
            <div className="mt-4 h-7 w-14 rounded bg-slate-400/25" />
            <div className="mt-3 h-2.5 w-28 rounded bg-slate-400/15" />
          </div>
        ))}
      </section>
    );
  }

  return (
    <section aria-label="Website statistics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Total Websites"
        value={String(stats?.total ?? 0)}
        subtitle="Configured monitors"
        icon={Globe}
        tone="brand"
      />
      <StatCard
        label="Active Websites"
        value={String(stats?.active ?? 0)}
        subtitle="Enabled for checks"
        icon={CheckCircle2}
        tone="success"
      />
      <StatCard
        label="Paused Websites"
        value={String(stats?.paused ?? 0)}
        subtitle="Temporarily paused"
        icon={PauseCircle}
        tone="neutral"
      />
      <StatCard
        label="Websites Down"
        value={String(stats?.down ?? 0)}
        subtitle={`${stats?.unknown ?? 0} awaiting first check`}
        icon={AlertTriangle}
        tone="warning"
      />
    </section>
  );
}
