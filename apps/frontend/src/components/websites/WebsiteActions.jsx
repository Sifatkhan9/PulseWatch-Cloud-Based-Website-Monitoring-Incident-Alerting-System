import { Activity, History, Loader2, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';

export function WebsiteActions({
  website,
  busyId,
  checkingId,
  onCheckNow,
  onEdit,
  onToggleActive,
  onDelete,
}) {
  const isBusy = busyId === website.id;
  const isChecking = checkingId === website.id;

  return (
    <div className="inline-flex items-center justify-end gap-1.5">
      <button
        type="button"
        onClick={() => onCheckNow(website)}
        disabled={isBusy || isChecking || !website.isActive}
        title={website.isActive ? 'Check Now' : 'Resume monitoring to run a check'}
        aria-label={`Check ${website.name} now`}
        className="glass-pill inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-semibold text-brand-600 hover:bg-brand-500/10 disabled:opacity-40 transition-colors"
      >
        {isChecking ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Activity className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span className="hidden xl:inline">{isChecking ? 'Checking...' : 'Check'}</span>
      </button>

      <Link
        to={`/websites/${website.id}`}
        title="View monitoring history"
        aria-label={`View history for ${website.name}`}
        className="glass-pill inline-flex items-center justify-center rounded-lg p-1.5 text-ink-secondary hover:text-brand-600 transition-colors"
      >
        <History className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>

      <button
        type="button"
        onClick={() => onEdit(website)}
        disabled={isBusy || isChecking}
        title="Edit website"
        aria-label={`Edit ${website.name}`}
        className="glass-pill inline-flex items-center justify-center rounded-lg p-1.5 text-ink-secondary hover:text-brand-600 disabled:opacity-50 transition-colors"
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      <button
        type="button"
        onClick={() => onToggleActive(website)}
        disabled={isBusy || isChecking}
        title={website.isActive ? 'Pause monitoring' : 'Resume monitoring'}
        aria-label={website.isActive ? `Pause ${website.name}` : `Resume ${website.name}`}
        className={`glass-pill inline-flex items-center justify-center rounded-lg p-1.5 disabled:opacity-50 transition-colors ${
          website.isActive
            ? 'text-ink-secondary hover:text-amber-600'
            : 'text-emerald-600 hover:text-emerald-700'
        }`}
      >
        {isBusy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : website.isActive ? (
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={() => onDelete(website)}
        disabled={isBusy || isChecking}
        title="Delete website"
        aria-label={`Delete ${website.name}`}
        className="glass-pill inline-flex items-center justify-center rounded-lg p-1.5 text-ink-secondary hover:text-rose-600 disabled:opacity-50 transition-colors"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
