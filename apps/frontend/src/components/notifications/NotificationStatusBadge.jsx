const STATUS_STYLES = {
  SENT: 'border-emerald-500/30 bg-emerald-500/15 text-emerald-700',
  QUEUED: 'border-sky-500/30 bg-sky-500/15 text-sky-700',
  PENDING: 'border-amber-500/30 bg-amber-500/15 text-amber-700',
  FAILED: 'border-rose-500/30 bg-rose-500/15 text-rose-700',
};

export function NotificationStatusBadge({ status = 'PENDING' }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.PENDING;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide backdrop-blur-sm ${style}`}
    >
      {status}
    </span>
  );
}
