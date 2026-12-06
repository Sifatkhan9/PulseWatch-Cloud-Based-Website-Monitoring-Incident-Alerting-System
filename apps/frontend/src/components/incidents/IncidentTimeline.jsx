import { AlertTriangle, CheckCircle2, Flame, RefreshCw } from 'lucide-react';

const EVENT_CONFIG = {
  INCIDENT_OPENED: {
    label: 'Incident Opened',
    icon: Flame,
    badge: 'bg-rose-500/15 text-rose-600 ring-rose-500/25',
  },
  FAILURE_DETECTED: {
    label: 'Failure Detected',
    icon: AlertTriangle,
    badge: 'bg-amber-500/15 text-amber-600 ring-amber-500/25',
  },
  FAILURE_CONTINUED: {
    label: 'Failure Continued',
    icon: AlertTriangle,
    badge: 'bg-orange-500/15 text-orange-600 ring-orange-500/25',
  },
  RECOVERY_DETECTED: {
    label: 'Recovery Detected',
    icon: RefreshCw,
    badge: 'bg-sky-500/15 text-sky-600 ring-sky-500/25',
  },
  INCIDENT_RESOLVED: {
    label: 'Incident Resolved',
    icon: CheckCircle2,
    badge: 'bg-emerald-500/15 text-emerald-600 ring-emerald-500/25',
  },
};

function formatTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

export function IncidentTimeline({ events = [] }) {
  if (events.length === 0) {
    return (
      <p className="text-xs text-ink-muted py-4 text-center">
        No timeline events recorded for this incident.
      </p>
    );
  }

  return (
    <ol className="relative space-y-4 before:absolute before:left-4 before:top-2 before:bottom-2 before:w-px before:bg-line">
      {events.map((event) => {
        const config = EVENT_CONFIG[event.eventType] || EVENT_CONFIG.FAILURE_DETECTED;
        const Icon = config.icon;

        return (
          <li key={event.id} className="relative flex items-start gap-3.5 pl-1">
            <span
              className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ring-1 ring-inset backdrop-blur-md ${config.badge}`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            </span>

            <div className="glass-subtle flex-1 rounded-xl px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink-primary">{config.label}</span>
                <time className="text-[11px] text-ink-muted">{formatTime(event.createdAt)}</time>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-secondary">{event.message}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
