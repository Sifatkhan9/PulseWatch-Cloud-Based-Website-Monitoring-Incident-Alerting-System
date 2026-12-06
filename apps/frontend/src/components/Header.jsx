import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Menu, RefreshCw, Settings, Shield } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';

function StatusPill({ health, loading }) {
  if (loading) {
    return (
      <span className="glass-pill inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-ink-secondary">
        <span className="h-2 w-2 rounded-full bg-slate-400 animate-pulse" />
        Checking API...
      </span>
    );
  }

  const isHealthy = Boolean(health?.success);
  const label = !health?.reachable
    ? 'API Offline'
    : isHealthy
      ? 'System Healthy'
      : 'Dependencies Degraded';

  const dotClass = !health?.reachable
    ? 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.65)]'
    : isHealthy
      ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.65)]'
      : 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.65)]';

  return (
    <Link
      to="/settings"
      title="View live infrastructure health in Settings"
      className="glass-pill hidden sm:inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium text-ink-secondary hover:text-ink-primary transition-colors"
    >
      <span className={`h-2 w-2 rounded-full ${dotClass}`} />
      <span>{label}</span>
    </Link>
  );
}

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Header({ onOpenSidebar, sidebarOpen, health, healthLoading, onRefreshHealth }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;

    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  async function handleLogout() {
    setLoggingOut(true);
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="glass-header sticky top-0 z-20 flex h-16 items-center justify-between px-4 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenSidebar}
          aria-label="Open navigation menu"
          aria-expanded={sidebarOpen}
          className="glass-pill inline-flex items-center justify-center rounded-xl p-2 text-ink-secondary hover:text-ink-primary lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="hidden sm:block">
          <span className="text-xs font-medium text-ink-muted">Workspace</span>
          <span className="mx-2 text-ink-muted">/</span>
          <span className="text-xs font-semibold text-ink-primary">Default Organization</span>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <StatusPill health={health} loading={healthLoading} />
        <button
          type="button"
          onClick={onRefreshHealth}
          disabled={healthLoading}
          aria-label="Refresh API health status"
          title="Refresh API health status"
          className="glass-pill hidden sm:inline-flex items-center justify-center rounded-xl p-1.5 text-ink-secondary hover:text-ink-primary disabled:opacity-50 transition-colors"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
        </button>

        {user && (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className="glass-pill inline-flex items-center gap-2.5 rounded-xl py-1 pl-1.5 pr-2.5 text-left hover:bg-surface-hover transition-colors"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-sky-500 text-xs font-semibold text-white shadow-sm">
                {getInitials(user.name)}
              </span>
              <span className="hidden md:block leading-tight">
                <span className="block max-w-[130px] truncate text-xs font-semibold text-ink-primary">
                  {user.name}
                </span>
                <span className="block max-w-[130px] truncate text-[11px] text-ink-muted">
                  {user.email}
                </span>
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="User profile menu"
                className="glass-card absolute right-0 mt-2 w-64 origin-top-right rounded-2xl p-2 shadow-xl"
              >
                <div className="border-b border-line px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-ink-primary">{user.name}</p>
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-brand-600">
                      <Shield className="h-2.5 w-2.5" aria-hidden="true" />
                      {user.role}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-muted">{user.email}</p>
                </div>

                <div className="py-1">
                  <Link
                    to="/settings"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink-primary transition-colors"
                  >
                    <Settings className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    Account &amp; Security Settings
                  </Link>
                </div>

                <div className="border-t border-line pt-1">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    disabled={loggingOut}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    {loggingOut ? 'Signing out...' : 'Sign out'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
