const PRESETS = [
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: 'custom', label: 'Custom' },
];

export function DateRangeSelector({
  range,
  from,
  to,
  onRangeChange,
  onFromChange,
  onToChange,
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex items-center gap-1" role="group" aria-label="Analytics date range">
        {PRESETS.map((preset) => {
          const active = range === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onRangeChange(preset.id)}
              aria-pressed={active}
              className={[
                'rounded-full px-3 py-1.5 text-xs font-semibold transition-all',
                active
                  ? 'bg-brand-500 text-white shadow-sm shadow-brand-500/25'
                  : 'glass-pill text-ink-secondary hover:text-ink-primary',
              ].join(' ')}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {range === 'custom' && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Start date"
            value={from}
            onChange={(e) => onFromChange(e.target.value)}
            className="glass-subtle rounded-xl px-2.5 py-1.5 text-xs text-ink-primary"
          />
          <span className="text-xs text-ink-muted">to</span>
          <input
            type="date"
            aria-label="End date"
            value={to}
            onChange={(e) => onToChange(e.target.value)}
            className="glass-subtle rounded-xl px-2.5 py-1.5 text-xs text-ink-primary"
          />
        </div>
      )}
    </div>
  );
}
