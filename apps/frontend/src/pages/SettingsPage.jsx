import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  AlertCircle,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Server,
  Shield,
  Sun,
  User,
} from 'lucide-react';
import { PageHeader } from '../components/PageHeader.jsx';
import { LoadingState } from '../components/LoadingState.jsx';
import { NotificationSettingsPanel } from '../components/notifications/NotificationSettingsPanel.jsx';
import { useColorScheme } from '../hooks/useColorScheme.js';
import { useAuth } from '../hooks/useAuth.js';
import { extractApiError } from '../services/authService.js';

function DependencyBadge({ status }) {
  const connected = status === 'connected';
  const badgeClass = connected
    ? 'bg-emerald-500/15 text-emerald-600 border-emerald-500/25'
    : 'bg-rose-500/15 text-rose-600 border-rose-500/25';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize backdrop-blur-sm ${badgeClass}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-rose-500'}`}
      />
      {status || 'unknown'}
    </span>
  );
}

const THEME_OPTIONS = [
  { value: 'light', label: 'Light', description: 'Luminous frosted light glass', icon: Sun },
  { value: 'dark', label: 'Dark', description: 'Deep obsidian frosted glass', icon: Moon },
  {
    value: 'light dark',
    label: 'System',
    description: 'Match OS color scheme',
    icon: Monitor,
  },
];

export function SettingsPage() {
  const { health, healthLoading, refreshHealth } = useOutletContext();
  const { scheme, setScheme } = useColorScheme();
  const { user, changePassword, logoutAll } = useAuth();
  const navigate = useNavigate();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [changingPassword, setChangingPassword] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);

  async function handleChangePassword(event) {
    event.preventDefault();
    setPasswordError('');

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError('Please fill in all password fields.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    setChangingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword });
      navigate('/login', {
        replace: true,
        state: { notice: 'Password updated and all sessions revoked. Please sign in again.' },
      });
    } catch (error) {
      setPasswordError(extractApiError(error, 'Unable to update password.'));
    } finally {
      setChangingPassword(false);
    }
  }

  async function handleLogoutAll() {
    setRevokingAll(true);
    try {
      await logoutAll();
      navigate('/login', {
        replace: true,
        state: { notice: 'All active sessions have been signed out.' },
      });
    } finally {
      setRevokingAll(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage account security, inspect live platform connectivity, and configure workspace preferences."
      />

      {user && (
        <section className="glass-card rounded-2xl">
          <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink-primary">Account &amp; Security</h2>
              <p className="text-xs text-ink-muted">
                Signed in profile details, password updates, and active session revocation
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogoutAll}
              disabled={revokingAll}
              className="glass-pill inline-flex w-fit items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-500/10 disabled:opacity-50 transition-colors"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              {revokingAll ? 'Revoking sessions...' : 'Sign out all devices'}
            </button>
          </div>

          <div className="grid gap-6 p-5 lg:grid-cols-5">
            <div className="space-y-3 lg:col-span-2">
              <div className="glass-subtle rounded-xl p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                  <User className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  Profile
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink-primary">{user.name}</p>
                  <p className="text-xs text-ink-muted">{user.email}</p>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand-600">
                    <Shield className="h-3 w-3" aria-hidden="true" />
                    {user.role}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600">
                    Active
                  </span>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-ink-muted">
                Updating your password immediately revokes every active refresh session across all
                devices and requires signing in again.
              </p>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5 lg:col-span-3" noValidate>
              <div className="flex items-center gap-2 text-xs font-semibold text-ink-primary">
                <KeyRound className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                Change Password
              </div>

              {passwordError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{passwordError}</span>
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="settings-current-password"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Current password
                </label>
                <div className="relative">
                  <input
                    id="settings-current-password"
                    name="current-password"
                    type={showCurrent ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="glass-subtle w-full rounded-xl py-2 pl-3.5 pr-10 text-sm text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent((prev) => !prev)}
                    aria-label={showCurrent ? 'Hide current password' : 'Show current password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                  >
                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="settings-new-password"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    New password
                  </label>
                  <div className="relative">
                    <input
                      id="settings-new-password"
                      name="new-password"
                      type={showNew ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="glass-subtle w-full rounded-xl py-2 pl-3.5 pr-10 text-sm text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew((prev) => !prev)}
                      aria-label={showNew ? 'Hide new password' : 'Show new password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary"
                    >
                      {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="settings-confirm-password"
                    className="block text-xs font-medium text-ink-secondary"
                  >
                    Confirm new password
                  </label>
                  <input
                    id="settings-confirm-password"
                    name="confirm-new-password"
                    type={showNew ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="glass-subtle w-full rounded-xl py-2 px-3.5 text-sm text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={changingPassword}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 disabled:opacity-60 transition-all"
              >
                {changingPassword && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {changingPassword ? 'Updating password...' : 'Update Password'}
              </button>
            </form>
          </div>
        </section>
      )}

      {user && <NotificationSettingsPanel />}

      <section className="glass-card rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">
              System Health &amp; Connectivity
            </h2>
            <p className="text-xs text-ink-muted">
              Live status reported by <code className="font-mono">GET /api/v1/health</code>
            </p>
          </div>
          <button
            type="button"
            onClick={refreshHealth}
            disabled={healthLoading}
            className="glass-pill inline-flex w-fit items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-medium text-ink-primary hover:bg-surface-hover disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${healthLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh Status
          </button>
        </div>

        <div className="p-5">
          {healthLoading && !health ? (
            <LoadingState message="Checking backend, MongoDB, and Redis connectivity..." />
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="glass-subtle rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary">
                    <Server className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    API Server
                  </span>
                  <DependencyBadge status={health?.reachable ? 'connected' : 'disconnected'} />
                </div>
                <p className="mt-2.5 text-xs text-ink-muted">
                  {health?.reachable
                    ? `Uptime: ${health?.data?.uptime ?? 0}s`
                    : 'Backend API is not reachable.'}
                </p>
              </div>

              <div className="glass-subtle rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary">
                    <Database className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    MongoDB
                  </span>
                  <DependencyBadge status={health?.data?.database} />
                </div>
                <p className="mt-2.5 text-xs text-ink-muted">
                  Primary document database (Mongoose)
                </p>
              </div>

              <div className="glass-subtle rounded-xl p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink-primary">
                    <Database className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                    Redis
                  </span>
                  <DependencyBadge status={health?.data?.redis} />
                </div>
                <p className="mt-2.5 text-xs text-ink-muted">
                  Queue &amp; caching layer (ioredis / BullMQ)
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="glass-card rounded-2xl">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-sm font-semibold text-ink-primary">Appearance</h2>
          <p className="text-xs text-ink-muted">
            Choose how PulseWatch renders across your workspace
          </p>
        </div>

        <div className="p-5">
          <div role="radiogroup" aria-label="Color scheme" className="grid gap-3 sm:grid-cols-3">
            {THEME_OPTIONS.map(({ value, label, description, icon: Icon }) => {
              const selected = scheme === value;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setScheme(value)}
                  className={[
                    'flex items-start gap-3 rounded-xl border p-4 text-left backdrop-blur-md transition-all',
                    selected
                      ? 'border-brand-500/50 bg-brand-500/10 shadow-sm ring-1 ring-inset ring-brand-500/20'
                      : 'glass-subtle hover:bg-surface-hover',
                  ].join(' ')}
                >
                  <span
                    className={[
                      'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                      selected
                        ? 'bg-gradient-to-br from-brand-500 to-sky-500 text-white shadow-sm'
                        : 'bg-slate-500/10 text-ink-secondary',
                    ].join(' ')}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <span className="block text-sm font-semibold text-ink-primary">{label}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{description}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
