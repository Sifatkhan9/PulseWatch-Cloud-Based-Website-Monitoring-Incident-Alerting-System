export function StatCard({ label, value, subtitle, icon: Icon, tone = 'neutral' }) {
  const toneClasses = {
    neutral: 'bg-slate-500/10 text-ink-secondary ring-slate-500/15',
    brand: 'bg-brand-500/15 text-brand-600 ring-brand-500/20',
    success: 'bg-emerald-500/15 text-emerald-600 ring-emerald-500/20',
    warning: 'bg-amber-500/15 text-amber-600 ring-amber-500/20',
  };

  return (
    <div className="glass-card rounded-2xl p-5 transition-transform duration-200 hover:-translate-y-0.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-medium text-ink-muted">{label}</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-ink-primary">{value}</p>
          {subtitle && <p className="mt-1.5 text-xs text-ink-muted">{subtitle}</p>}
        </div>
        {Icon && (
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset backdrop-blur-md ${
              toneClasses[tone] || toneClasses.neutral
            }`}
          >
            <Icon className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  );
}
