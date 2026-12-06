export function WebsiteStatusBadge({ status = 'UNKNOWN', isActive = true }) {
  const statusStyles = {
    UP: {
      container: 'bg-emerald-500/15 text-emerald-700 border-emerald-500/25',
      dot: 'bg-emerald-500',
      label: 'UP',
    },
    DOWN: {
      container: 'bg-rose-500/15 text-rose-700 border-rose-500/25',
      dot: 'bg-rose-500',
      label: 'DOWN',
    },
    UNKNOWN: {
      container: 'bg-slate-500/15 text-ink-secondary border-slate-500/25',
      dot: 'bg-slate-400',
      label: 'UNKNOWN',
    },
  };

  const style = statusStyles[status] || statusStyles.UNKNOWN;

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${style.container}`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
        {style.label}
      </span>
      {!isActive && (
        <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
          Paused
        </span>
      )}
    </div>
  );
}
