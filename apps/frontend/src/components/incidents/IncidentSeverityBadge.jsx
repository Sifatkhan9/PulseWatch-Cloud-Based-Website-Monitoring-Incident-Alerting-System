const SEVERITY_STYLES = {
  CRITICAL: 'border-rose-500/35 bg-rose-500/15 text-rose-700',
  HIGH: 'border-orange-500/35 bg-orange-500/15 text-orange-700',
  MEDIUM: 'border-amber-500/35 bg-amber-500/15 text-amber-700',
  LOW: 'border-sky-500/35 bg-sky-500/15 text-sky-700',
};

export function IncidentSeverityBadge({ severity = 'MEDIUM' }) {
  const style = SEVERITY_STYLES[severity] || SEVERITY_STYLES.MEDIUM;

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide backdrop-blur-sm ${style}`}
    >
      {severity}
    </span>
  );
}
