import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mail,
  RefreshCw,
  Send,
} from 'lucide-react';
import { EmptyState } from '../EmptyState.jsx';
import { NotificationStatusBadge } from './NotificationStatusBadge.jsx';
import {
  fetchNotificationPreferences,
  fetchNotifications,
  saveNotificationPreferences,
  sendTestEmail,
} from '../../services/notificationService.js';
import { extractApiError } from '../../services/authService.js';

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

function formatTypeLabel(type) {
  if (type === 'INCIDENT_OPENED') return 'Incident Opened';
  if (type === 'INCIDENT_RESOLVED') return 'Incident Resolved';
  if (type === 'TEST_EMAIL') return 'Test Email';
  return type;
}

function PreferenceToggle({ id, label, description, checked, disabled, onChange }) {
  return (
    <label
      htmlFor={id}
      className={`glass-subtle flex items-start justify-between gap-4 rounded-xl p-4 transition-opacity ${
        disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer hover:bg-surface-hover/50'
      }`}
    >
      <div>
        <span className="block text-xs font-semibold text-ink-primary">{label}</span>
        <span className="mt-0.5 block text-xs text-ink-muted">{description}</span>
      </div>
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-line text-brand-600 focus:ring-brand-500"
      />
    </label>
  );
}

export function NotificationSettingsPanel() {
  const [prefs, setPrefs] = useState(null);
  const [loadingPrefs, setLoadingPrefs] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [sendingTest, setSendingTest] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [history, setHistory] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);

  const loadPreferences = useCallback(async () => {
    setLoadingPrefs(true);
    try {
      const data = await fetchNotificationPreferences();
      setPrefs(data);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load notification preferences.'));
    } finally {
      setLoadingPrefs(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const data = await fetchNotifications({
        page,
        limit: 8,
        type: typeFilter,
        status: statusFilter,
      });
      setHistory(data.items || []);
      setPagination(data.pagination || null);
    } catch {
      // Non-blocking
    } finally {
      setLoadingHistory(false);
    }
  }, [page, typeFilter, statusFilter]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  async function handleToggle(field, value) {
    if (!prefs) return;
    setSavingPrefs(true);
    setError('');
    setNotice('');
    try {
      const updated = await saveNotificationPreferences({ [field]: value });
      setPrefs(updated);
      setNotice('Notification preferences saved.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save notification preferences.'));
    } finally {
      setSavingPrefs(false);
    }
  }

  async function handleSendTestEmail() {
    setSendingTest(true);
    setError('');
    setNotice('');
    try {
      const response = await sendTestEmail();
      setNotice(response.message || 'Test email queued for delivery.');
      setPage(1);
      await loadHistory();
    } catch (err) {
      setError(extractApiError(err, 'Failed to queue test email.'));
    } finally {
      setSendingTest(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="glass-card rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Bell className="h-4 w-4 text-brand-600" aria-hidden="true" />
              Email Alert Preferences
            </h2>
            <p className="text-xs text-ink-muted">
              Control which incident lifecycle events send asynchronous email alerts
            </p>
          </div>
          <button
            type="button"
            onClick={handleSendTestEmail}
            disabled={sendingTest}
            className="inline-flex w-fit items-center gap-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 disabled:opacity-60 transition-all"
          >
            {sendingTest ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {sendingTest ? 'Sending test...' : 'Send Test Email'}
          </button>
        </div>

        <div className="space-y-3 p-5">
          {notice && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loadingPrefs && !prefs ? (
            <div className="space-y-2.5 animate-pulse">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-16 rounded-xl bg-slate-400/15" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-3">
              <PreferenceToggle
                id="pref-email-enabled"
                label="All Email Notifications"
                description="Master switch for all PulseWatch email alerts."
                checked={Boolean(prefs?.emailEnabled)}
                disabled={savingPrefs}
                onChange={(val) => handleToggle('emailEnabled', val)}
              />
              <PreferenceToggle
                id="pref-incident-opened"
                label="Incident Opened Alerts"
                description="Notify when consecutive failed checks open an incident."
                checked={Boolean(prefs?.incidentOpenedEmail)}
                disabled={savingPrefs || !prefs?.emailEnabled}
                onChange={(val) => handleToggle('incidentOpenedEmail', val)}
              />
              <PreferenceToggle
                id="pref-incident-resolved"
                label="Incident Resolved Alerts"
                description="Notify when an open incident automatically recovers."
                checked={Boolean(prefs?.incidentResolvedEmail)}
                disabled={savingPrefs || !prefs?.emailEnabled}
                onChange={(val) => handleToggle('incidentResolvedEmail', val)}
              />
            </div>
          )}
        </div>
      </section>

      <section className="glass-card overflow-hidden rounded-2xl">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
              <Mail className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Notification Delivery History
            </h2>
            <p className="text-xs text-ink-muted">
              Real delivery status tracked through the email-notifications queue
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter notification type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className="glass-subtle rounded-xl px-2.5 py-1.5 text-xs text-ink-primary"
            >
              <option value="all">All Types</option>
              <option value="INCIDENT_OPENED">Incident Opened</option>
              <option value="INCIDENT_RESOLVED">Incident Resolved</option>
              <option value="TEST_EMAIL">Test Email</option>
            </select>

            <select
              aria-label="Filter delivery status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="glass-subtle rounded-xl px-2.5 py-1.5 text-xs text-ink-primary"
            >
              <option value="all">All Statuses</option>
              <option value="SENT">Sent</option>
              <option value="QUEUED">Queued</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
            </select>

            <button
              type="button"
              onClick={loadHistory}
              disabled={loadingHistory}
              aria-label="Refresh notification history"
              className="glass-pill rounded-xl p-1.5 text-ink-secondary hover:text-ink-primary"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingHistory ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {loadingHistory && history.length === 0 ? (
          <div className="space-y-3 p-5 animate-pulse">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-10 rounded-xl bg-slate-400/15" />
            ))}
          </div>
        ) : history.length === 0 ? (
          <EmptyState
            compact
            icon={Mail}
            title="No notifications sent yet"
            description="Email alerts for opened and resolved incidents (and test emails) will appear here with real provider delivery statuses."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th scope="col" className="px-5 py-3">
                      Type
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Website
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Subject
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3">
                      Date
                    </th>
                    <th scope="col" className="px-5 py-3">
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {history.map((item) => (
                    <tr key={item.id} className="hover:bg-surface-hover/50">
                      <td className="px-5 py-3 font-medium text-ink-primary">
                        {formatTypeLabel(item.type)}
                      </td>
                      <td className="px-4 py-3 text-ink-secondary">
                        {item.website?.name || '—'}
                      </td>
                      <td className="px-4 py-3 max-w-[220px] truncate text-ink-primary" title={item.subject}>
                        {item.subject}
                      </td>
                      <td className="px-4 py-3">
                        <NotificationStatusBadge status={item.status} />
                      </td>
                      <td className="px-4 py-3 text-ink-muted">
                        {formatDateTime(item.sentAt || item.failedAt || item.createdAt)}
                      </td>
                      <td className="px-5 py-3 max-w-[200px] truncate">
                        {item.lastError ? (
                          <span className="text-rose-600" title={item.lastError}>
                            {item.lastError}
                          </span>
                        ) : (
                          <span className="text-ink-muted">{item.provider || '—'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination && pagination.total > 0 && (
              <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-ink-muted">
                <span>
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                </span>
                <div className="inline-flex gap-2">
                  <button
                    type="button"
                    disabled={!pagination.hasPrevPage || loadingHistory}
                    onClick={() => setPage((p) => p - 1)}
                    className="glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-ink-primary disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={!pagination.hasNextPage || loadingHistory}
                    onClick={() => setPage((p) => p + 1)}
                    className="glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-ink-primary disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
