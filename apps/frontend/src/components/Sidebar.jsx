import { NavLink } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Globe,
  LayoutDashboard,
  Radio,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/websites', label: 'Websites', icon: Globe },
  { to: '/advanced-monitoring', label: 'Advanced Monitors', icon: ShieldCheck },
  { to: '/incidents', label: 'Incidents', icon: AlertTriangle },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/status-pages', label: 'Status Pages', icon: Radio },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function SidebarContent({ onNavigate, onClose, isMobile }) {
  return (
    <div className="glass-sidebar flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5 border-b border-line">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-sky-500 text-white shadow-md shadow-brand-500/25">
            <Activity className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight text-ink-primary">
              PulseWatch
            </span>
            <span className="block text-[11px] font-medium text-ink-muted">
              Uptime Platform
            </span>
          </div>
        </div>

        {isMobile && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-ink-secondary hover:bg-surface-hover hover:text-ink-primary transition-colors"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav aria-label="Main navigation" className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
          Workspace
        </p>
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              [
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                isActive
                  ? 'bg-brand-500/15 text-brand-600 shadow-sm ring-1 ring-inset ring-brand-500/25 backdrop-blur-md'
                  : 'text-ink-secondary hover:bg-surface-hover hover:text-ink-primary',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={[
                    'h-4 w-4 shrink-0 transition-colors',
                    isActive ? 'text-brand-600' : 'text-ink-muted group-hover:text-ink-primary',
                  ].join(' ')}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-line p-4">
        <div className="glass-subtle rounded-xl px-3.5 py-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-primary">PulseWatch SaaS</span>
            <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-semibold text-brand-600 ring-1 ring-inset ring-brand-500/20">
              Phase 10
            </span>
          </div>
          <p className="mt-1.5 text-xs text-ink-muted leading-relaxed">
            SSL, keyword, API assertions, analytics &amp; alerts active.
          </p>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onClose }) {
  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col">
        <SidebarContent isMobile={false} />
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/40 backdrop-blur-sm transition-opacity"
            onClick={onClose}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 flex w-72 max-w-[82vw] flex-col shadow-2xl">
            <SidebarContent isMobile onNavigate={onClose} onClose={onClose} />
          </div>
        </div>
      )}
    </>
  );
}
