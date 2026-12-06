import { Search, X } from 'lucide-react';

const FILTER_OPTIONS = [
  { id: 'all', label: 'All', active: 'all', status: 'all' },
  { id: 'active', label: 'Active', active: 'active', status: 'all' },
  { id: 'paused', label: 'Paused', active: 'paused', status: 'all' },
  { id: 'UP', label: 'UP', active: 'all', status: 'UP' },
  { id: 'DOWN', label: 'DOWN', active: 'all', status: 'DOWN' },
  { id: 'UNKNOWN', label: 'UNKNOWN', active: 'all', status: 'UNKNOWN' },
];

export function WebsiteFilters({
  search,
  onSearchChange,
  activeFilter,
  statusFilter,
  onFilterSelect,
  sort,
  onSortChange,
}) {
  function isSelected(option) {
    return option.active === activeFilter && option.status === statusFilter;
  }

  return (
    <div className="glass-card rounded-2xl p-4 space-y-3.5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search by website name or URL..."
            aria-label="Search websites by name or URL"
            className="glass-subtle w-full rounded-xl py-2 pl-10 pr-9 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-muted hover:text-ink-primary"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="website-sort" className="text-xs font-medium text-ink-muted">
            Sort:
          </label>
          <select
            id="website-sort"
            value={sort}
            onChange={(e) => onSortChange(e.target.value)}
            className="glass-subtle rounded-xl px-3 py-2 text-xs font-medium text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter websites">
        {FILTER_OPTIONS.map((option) => {
          const selected = isSelected(option);
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onFilterSelect(option.active, option.status)}
              aria-pressed={selected}
              className={[
                'rounded-full px-3 py-1 text-xs font-medium transition-all',
                selected
                  ? 'bg-brand-500 text-white shadow-sm shadow-brand-500/25'
                  : 'glass-pill text-ink-secondary hover:text-ink-primary',
              ].join(' ')}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
