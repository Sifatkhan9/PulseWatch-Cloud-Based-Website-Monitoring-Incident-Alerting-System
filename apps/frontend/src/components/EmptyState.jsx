export function EmptyState({ icon: Icon, title, description, action, compact = false }) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center ${
        compact ? 'px-4 py-8' : 'px-6 py-12'
      }`}
    >
      {Icon && (
        <div className="glass-subtle flex h-12 w-12 items-center justify-center rounded-2xl text-ink-muted">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
      )}
      <h3 className="mt-3.5 text-sm font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-muted">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
