export function IncidentStatusBadge({ status }) {
  const isOpen = status === 'OPEN';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
        isOpen
          ? 'border-rose-500/30 bg-rose-500/15 text-rose-700'
          : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isOpen ? 'bg-rose-500 animate-pulse' : 'bg-emerald-500'
        }`}
      />
      {isOpen ? 'OPEN' : 'RESOLVED'}
    </span>
  );
}
