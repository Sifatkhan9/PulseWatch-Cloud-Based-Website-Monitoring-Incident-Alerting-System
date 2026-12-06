export function LoadingState({ message = 'Loading...' }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="glass-subtle flex flex-col items-center justify-center gap-3 rounded-2xl px-6 py-12 text-center"
    >
      <span
        className="h-6 w-6 animate-spin rounded-full border-2 border-line-strong border-t-brand-500"
        aria-hidden="true"
      />
      <p className="text-xs font-medium text-ink-muted">{message}</p>
    </div>
  );
}
