import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Code2,
  FileSearch,
  History,
  Lock,
  Play,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { advancedMonitorService } from '../services/advancedMonitorService.js';

const TABS = [
  { id: 'SSL', label: 'SSL Certificates', icon: ShieldCheck },
  { id: 'KEYWORD', label: 'Keyword Monitors', icon: FileSearch },
  { id: 'API', label: 'API Endpoints', icon: Code2 },
];

const OPERATORS = ['equals', 'notEquals', 'exists', 'notExists', 'contains', 'greaterThan', 'lessThan'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

function statusBadgeClass(status) {
  if (status === 'HEALTHY') return 'bg-emerald-500/15 text-emerald-600 ring-emerald-500/30';
  if (status === 'WARNING') return 'bg-amber-500/15 text-amber-600 ring-amber-500/30';
  if (status === 'FAILED') return 'bg-rose-500/15 text-rose-600 ring-rose-500/30';
  return 'bg-slate-500/15 text-ink-muted ring-slate-500/25';
}

function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return String(iso);
  }
}

export function AdvancedMonitoringPage() {
  const [activeTab, setActiveTab] = useState('SSL');
  const [monitors, setMonitors] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [runningId, setRunningId] = useState(null);
  const [selectedMonitor, setSelectedMonitor] = useState(null);
  const [historyItems, setHistoryItems] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Common form state
  const [name, setName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [intervalSec, setIntervalSec] = useState(300);
  const [timeoutMs, setTimeoutMs] = useState(10000);

  // SSL form state
  const [thresholdsInput, setThresholdsInput] = useState('30, 14, 7');
  const [alertOnWarning, setAlertOnWarning] = useState(true);

  // Keyword form state
  const [keyword, setKeyword] = useState('');
  const [condition, setCondition] = useState('KEYWORD_EXISTS');
  const [matchMode, setMatchMode] = useState('TEXT');
  const [caseSensitive, setCaseSensitive] = useState(false);

  // API form state
  const [method, setMethod] = useState('GET');
  const [expectedCodesInput, setExpectedCodesInput] = useState('200');
  const [expectedContentType, setExpectedContentType] = useState('application/json');
  const [responseTimeThresholdMs, setResponseTimeThresholdMs] = useState('');
  const [requestBody, setRequestBody] = useState('');
  const [headers, setHeaders] = useState([]);
  const [assertions, setAssertions] = useState([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [items, analyticsData] = await Promise.all([
        advancedMonitorService.list(activeTab),
        advancedMonitorService.getAnalytics('7d'),
      ]);
      setMonitors(items);
      setAnalytics(analyticsData);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load monitors');
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    setSelectedMonitor(null);
    setHistoryItems([]);
    setShowForm(false);
    loadData();
  }, [loadData]);

  function resetForm() {
    setName('');
    setTargetUrl('');
    setIntervalSec(300);
    setTimeoutMs(10000);
    setThresholdsInput('30, 14, 7');
    setAlertOnWarning(true);
    setKeyword('');
    setCondition('KEYWORD_EXISTS');
    setMatchMode('TEXT');
    setCaseSensitive(false);
    setMethod('GET');
    setExpectedCodesInput('200');
    setExpectedContentType('application/json');
    setResponseTimeThresholdMs('');
    setRequestBody('');
    setHeaders([]);
    setAssertions([]);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      let payload = {
        name: name.trim(),
        targetUrl: targetUrl.trim(),
        monitoringInterval: Number(intervalSec) || 300,
        timeout: Number(timeoutMs) || 10000,
      };

      if (activeTab === 'SSL') {
        const thresholds = thresholdsInput
          .split(',')
          .map((v) => Number(v.trim()))
          .filter((n) => Number.isFinite(n) && n > 0);
        payload = {
          ...payload,
          warningThresholdsDays: thresholds.length > 0 ? thresholds : [30, 14, 7],
          alertOnWarning,
        };
      } else if (activeTab === 'KEYWORD') {
        payload = {
          ...payload,
          keyword: keyword.trim(),
          condition,
          matchMode,
          caseSensitive,
        };
      } else if (activeTab === 'API') {
        const codes = expectedCodesInput
          .split(',')
          .map((v) => Number(v.trim()))
          .filter((n) => Number.isInteger(n) && n >= 100 && n <= 599);
        payload = {
          ...payload,
          method,
          expectedStatusCodes: codes.length > 0 ? codes : [200],
          expectedContentType: expectedContentType.trim() || null,
          responseTimeThresholdMs: responseTimeThresholdMs ? Number(responseTimeThresholdMs) : null,
          requestBody: requestBody.trim() ? requestBody : null,
          headers: headers
            .filter((h) => h.name.trim())
            .map((h) => ({ name: h.name.trim(), value: h.value, isSecret: Boolean(h.isSecret) })),
          assertions: assertions
            .filter((a) => a.path.trim())
            .map((a) => ({
              path: a.path.trim(),
              operator: a.operator,
              expectedValue:
                a.operator === 'exists' || a.operator === 'notExists'
                  ? null
                  : a.expectedValue === 'true'
                    ? true
                    : a.expectedValue === 'false'
                      ? false
                      : a.expectedValue !== '' && !Number.isNaN(Number(a.expectedValue))
                        ? Number(a.expectedValue)
                        : a.expectedValue,
            })),
        };
      }

      await advancedMonitorService.create(activeTab, payload);
      resetForm();
      setShowForm(false);
      await loadData();
    } catch (err) {
      setError(
        err.response?.data?.details?.[0]?.message ||
          err.response?.data?.message ||
          'Failed to create monitor'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckNow(monitor) {
    setRunningId(monitor.id);
    setError('');
    try {
      await advancedMonitorService.checkNow(activeTab, monitor.id);
      await loadData();
      if (selectedMonitor?.id === monitor.id) {
        await openHistory(monitor);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Manual check failed');
    } finally {
      setRunningId(null);
    }
  }

  async function handleDelete(monitor) {
    if (!window.confirm(`Delete ${activeTab} monitor "${monitor.name}" and its check history?`)) {
      return;
    }
    setError('');
    try {
      await advancedMonitorService.remove(activeTab, monitor.id);
      if (selectedMonitor?.id === monitor.id) {
        setSelectedMonitor(null);
        setHistoryItems([]);
      }
      await loadData();
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete monitor');
    }
  }

  async function openHistory(monitor) {
    setSelectedMonitor(monitor);
    setHistoryLoading(true);
    try {
      const data = await advancedMonitorService.history(activeTab, monitor.id);
      setHistoryItems(data.items || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load check history');
    } finally {
      setHistoryLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary">
            Advanced Monitoring
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Automated SSL certificate expiry tracking, keyword verification, and JSON API assertions.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            className="glass-button inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium text-ink-primary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-brand-500/25 hover:bg-brand-500 transition-colors"
          >
            <Plus className="h-4 w-4" />
            New {activeTab} Monitor
          </button>
        </div>
      </div>

      {/* Summary KPI strip */}
      {analytics && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-card rounded-2xl p-4">
            <p className="text-xs font-medium text-ink-muted">SSL Certificates</p>
            <p className="mt-1.5 text-2xl font-bold text-ink-primary">
              {analytics.sslOverview?.totalMonitors ?? 0}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {analytics.sslOverview?.expiringSoonCount ?? 0} expiring soon ·{' '}
              {analytics.sslOverview?.failedOrExpiredCount ?? 0} failed
            </p>
          </div>
          <div className="glass-card rounded-2xl p-4">
            <p className="text-xs font-medium text-ink-muted">Keyword Availability (7d)</p>
            <p className="mt-1.5 text-2xl font-bold text-ink-primary">
              {analytics.keywordAnalytics?.availabilityPercentage != null
                ? `${analytics.keywordAnalytics.availabilityPercentage}%`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              {analytics.keywordAnalytics?.totalChecks ?? 0} checks ·{' '}
              {analytics.failuresByType?.KEYWORD ?? 0} failures
            </p>
          </div>
          <div className="glass-card rounded-2xl p-4">
            <p className="text-xs font-medium text-ink-muted">API Success Rate (7d)</p>
            <p className="mt-1.5 text-2xl font-bold text-ink-primary">
              {analytics.apiAnalytics?.successRate != null
                ? `${analytics.apiAnalytics.successRate}%`
                : '—'}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Avg latency:{' '}
              {analytics.apiAnalytics?.averageResponseTimeMs != null
                ? `${analytics.apiAnalytics.averageResponseTimeMs}ms`
                : '—'}
            </p>
          </div>
          <div className="glass-card rounded-2xl p-4">
            <p className="text-xs font-medium text-ink-muted">Total Advanced Failures (7d)</p>
            <p className="mt-1.5 text-2xl font-bold text-ink-primary">
              {(analytics.failuresByType?.SSL ?? 0) +
                (analytics.failuresByType?.KEYWORD ?? 0) +
                (analytics.failuresByType?.API ?? 0)}
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              SSL {analytics.failuresByType?.SSL ?? 0} · KW {analytics.failuresByType?.KEYWORD ?? 0} · API{' '}
              {analytics.failuresByType?.API ?? 0}
            </p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="glass-subtle inline-flex rounded-2xl p-1.5 gap-1">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={[
              'inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition-all',
              activeTab === id
                ? 'bg-brand-500/15 text-brand-600 shadow-sm ring-1 ring-inset ring-brand-500/25'
                : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-hover',
            ].join(' ')}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600">
          {error}
        </div>
      )}

      {/* Create form */}
      {showForm && (
        <form onSubmit={handleCreate} className="glass-card rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-ink-primary">Create {activeTab} Monitor</h2>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-xs font-medium text-ink-muted hover:text-ink-primary"
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">Monitor Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={activeTab === 'SSL' ? 'Production TLS Cert' : activeTab === 'KEYWORD' ? 'Homepage Health Text' : 'Orders API Health'}
                className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                {activeTab === 'SSL' ? 'Target HTTPS URL' : 'Target URL'}
              </label>
              <input
                type="url"
                required
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://api.example.com/health"
                className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">Interval (seconds)</label>
              <input
                type="number"
                min={30}
                max={86400}
                value={intervalSec}
                onChange={(e) => setIntervalSec(e.target.value)}
                className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1.5">Timeout (ms)</label>
              <input
                type="number"
                min={1000}
                max={30000}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(e.target.value)}
                className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
              />
            </div>
          </div>

          {activeTab === 'SSL' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Warning Thresholds (days, comma-separated)
                </label>
                <input
                  type="text"
                  value={thresholdsInput}
                  onChange={(e) => setThresholdsInput(e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2.5 self-end pb-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  checked={alertOnWarning}
                  onChange={(e) => setAlertOnWarning(e.target.checked)}
                />
                Create warning incident when approaching expiration
              </label>
            </div>
          )}

          {activeTab === 'KEYWORD' && (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">Keyword</label>
                <input
                  type="text"
                  required
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="All systems operational"
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">Expected Condition</label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                >
                  <option value="KEYWORD_EXISTS">Keyword Must Exist</option>
                  <option value="KEYWORD_MISSING">Keyword Must Be Missing</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">Match Mode</label>
                <select
                  value={matchMode}
                  onChange={(e) => setMatchMode(e.target.value)}
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                >
                  <option value="TEXT">Extracted HTML Text</option>
                  <option value="RAW">Raw Response Body</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm text-ink-secondary">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                />
                Case-sensitive match
              </label>
            </div>
          )}

          {activeTab === 'API' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">HTTP Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value)}
                    className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                  >
                    {METHODS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">Expected Status Codes</label>
                  <input
                    type="text"
                    value={expectedCodesInput}
                    onChange={(e) => setExpectedCodesInput(e.target.value)}
                    placeholder="200, 201"
                    className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">Expected Content-Type</label>
                  <input
                    type="text"
                    value={expectedContentType}
                    onChange={(e) => setExpectedContentType(e.target.value)}
                    placeholder="application/json"
                    className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">Latency Threshold (ms)</label>
                  <input
                    type="number"
                    min={50}
                    max={60000}
                    value={responseTimeThresholdMs}
                    onChange={(e) => setResponseTimeThresholdMs(e.target.value)}
                    placeholder="e.g. 800"
                    className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                  />
                </div>
              </div>

              {['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && (
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Request Body (encrypted at rest, never shown again after saving)
                  </label>
                  <textarea
                    rows={3}
                    value={requestBody}
                    onChange={(e) => setRequestBody(e.target.value)}
                    placeholder='{"ping": true}'
                    className="glass-input w-full rounded-xl px-3.5 py-2 font-mono text-xs"
                  />
                </div>
              )}

              {/* Headers builder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Custom Headers (secret values are encrypted at rest and never displayed again)
                  </span>
                  <button
                    type="button"
                    onClick={() => setHeaders((prev) => [...prev, { name: '', value: '', isSecret: true }])}
                    className="text-xs font-semibold text-brand-600 hover:underline"
                  >
                    + Add Header
                  </button>
                </div>
                {headers.map((h, idx) => (
                  <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                    <input
                      type="text"
                      placeholder="Header name (e.g. Authorization)"
                      value={h.name}
                      onChange={(e) =>
                        setHeaders((prev) => prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))
                      }
                      className="glass-input sm:col-span-4 rounded-xl px-3 py-1.5 text-xs"
                    />
                    <input
                      type={h.isSecret ? 'password' : 'text'}
                      autoComplete="off"
                      placeholder="Header value"
                      value={h.value}
                      onChange={(e) =>
                        setHeaders((prev) => prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item)))
                      }
                      className="glass-input sm:col-span-5 rounded-xl px-3 py-1.5 text-xs"
                    />
                    <label className="sm:col-span-2 flex items-center gap-1.5 text-xs text-ink-secondary">
                      <input
                        type="checkbox"
                        checked={h.isSecret}
                        onChange={(e) =>
                          setHeaders((prev) => prev.map((item, i) => (i === idx ? { ...item, isSecret: e.target.checked } : item)))
                        }
                      />
                      <Lock className="h-3 w-3" /> Secret
                    </label>
                    <button
                      type="button"
                      onClick={() => setHeaders((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 text-xs text-rose-500 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>

              {/* JSON Assertions builder */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-ink-secondary">JSON Assertions</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAssertions((prev) => [...prev, { path: 'status', operator: 'equals', expectedValue: 'ok' }])
                    }
                    className="text-xs font-semibold text-brand-600 hover:underline"
                  >
                    + Add Assertion
                  </button>
                </div>
                {assertions.map((a, idx) => (
                  <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12 items-center">
                    <input
                      type="text"
                      placeholder="JSON path (e.g. data.status)"
                      value={a.path}
                      onChange={(e) =>
                        setAssertions((prev) => prev.map((item, i) => (i === idx ? { ...item, path: e.target.value } : item)))
                      }
                      className="glass-input sm:col-span-4 rounded-xl px-3 py-1.5 text-xs font-mono"
                    />
                    <select
                      value={a.operator}
                      onChange={(e) =>
                        setAssertions((prev) => prev.map((item, i) => (i === idx ? { ...item, operator: e.target.value } : item)))
                      }
                      className="glass-input sm:col-span-3 rounded-xl px-3 py-1.5 text-xs"
                    >
                      {OPERATORS.map((op) => (
                        <option key={op} value={op}>{op}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      disabled={a.operator === 'exists' || a.operator === 'notExists'}
                      placeholder="Expected value"
                      value={a.expectedValue ?? ''}
                      onChange={(e) =>
                        setAssertions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, expectedValue: e.target.value } : item))
                        )
                      }
                      className="glass-input sm:col-span-4 rounded-xl px-3 py-1.5 text-xs disabled:opacity-50"
                    />
                    <button
                      type="button"
                      onClick={() => setAssertions((prev) => prev.filter((_, i) => i !== idx))}
                      className="sm:col-span-1 text-xs text-rose-500 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
            >
              {submitting ? 'Creating...' : `Create ${activeTab} Monitor`}
            </button>
          </div>
        </form>
      )}

      {/* Monitor List */}
      {loading ? (
        <div className="glass-card rounded-2xl p-8 text-center text-sm text-ink-muted">
          Loading {activeTab} monitors...
        </div>
      ) : monitors.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <ShieldAlert className="mx-auto h-10 w-10 text-ink-muted" />
          <h3 className="mt-3 text-base font-semibold text-ink-primary">
            No {activeTab} monitors configured yet
          </h3>
          <p className="mt-1 text-sm text-ink-secondary">
            Click &ldquo;New {activeTab} Monitor&rdquo; above to start automated background checks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {monitors.map((m) => (
            <div key={m.id} className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold text-ink-primary">{m.name}</h3>
                    <p className="truncate text-xs text-ink-muted">{m.targetUrl}</p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${statusBadgeClass(m.currentStatus)}`}
                  >
                    {m.currentStatus}
                  </span>
                </div>

                {/* Type-specific details */}
                {activeTab === 'SSL' && (
                  <div className="glass-subtle rounded-xl p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Issuer</span>
                      <span className="font-medium text-ink-primary truncate max-w-[65%]">
                        {m.lastResultSummary?.issuer || 'Not checked yet'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Expires</span>
                      <span className="font-medium text-ink-primary">
                        {formatDateTime(m.lastResultSummary?.validTo)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Days Remaining</span>
                      <span className="font-semibold text-ink-primary">
                        {m.lastResultSummary?.daysRemaining != null
                          ? `${m.lastResultSummary.daysRemaining} days`
                          : '—'}
                      </span>
                    </div>
                  </div>
                )}

                {activeTab === 'KEYWORD' && (
                  <div className="glass-subtle rounded-xl p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Keyword</span>
                      <span className="font-mono font-medium text-ink-primary">
                        &ldquo;{m.keywordConfig?.keyword}&rdquo;
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Condition</span>
                      <span className="font-medium text-ink-primary">
                        {m.keywordConfig?.condition} ({m.keywordConfig?.caseSensitive ? 'Case-sensitive' : 'Case-insensitive'})
                      </span>
                    </div>
                  </div>
                )}

                {activeTab === 'API' && (
                  <div className="glass-subtle rounded-xl p-3 text-xs space-y-1">
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Method &amp; Expected</span>
                      <span className="font-mono font-medium text-ink-primary">
                        {m.apiConfig?.method} · [{(m.apiConfig?.expectedStatusCodes || []).join(', ')}]
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-muted">Assertions / Headers</span>
                      <span className="font-medium text-ink-primary">
                        {m.apiConfig?.assertions?.length || 0} assertions · {m.apiConfig?.headers?.length || 0} headers
                      </span>
                    </div>
                  </div>
                )}

                {m.lastError && (
                  <p className="text-xs text-rose-500 break-words">{m.lastError}</p>
                )}

                <div className="flex items-center gap-4 text-[11px] text-ink-muted pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    Last check: {formatDateTime(m.lastCheckedAt)}
                  </span>
                  {m.lastResponseTime != null && <span>{m.lastResponseTime}ms</span>}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
                <button
                  type="button"
                  onClick={() => openHistory(m)}
                  className="glass-button inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-ink-primary"
                >
                  <History className="h-3.5 w-3.5" />
                  History
                </button>
                <button
                  type="button"
                  disabled={runningId === m.id}
                  onClick={() => handleCheckNow(m)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {runningId === m.id ? 'Checking...' : 'Check Now'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(m)}
                  aria-label={`Delete ${m.name}`}
                  className="rounded-lg p-1.5 text-ink-muted hover:bg-rose-500/10 hover:text-rose-500 transition-colors"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* History panel */}
      {selectedMonitor && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-ink-primary">
                Check History — {selectedMonitor.name}
              </h2>
              <p className="text-xs text-ink-muted">{selectedMonitor.targetUrl}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMonitor(null)}
              className="text-xs font-medium text-ink-muted hover:text-ink-primary"
            >
              Close
            </button>
          </div>

          {historyLoading ? (
            <p className="text-sm text-ink-muted">Loading check history...</p>
          ) : historyItems.length === 0 ? (
            <p className="text-sm text-ink-muted">No check results recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-ink-muted">
                    <th className="py-2 pr-4">Checked At</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Latency</th>
                    <th className="py-2">Details / Validation Results</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {historyItems.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-ink-secondary">
                        {formatDateTime(item.checkedAt)}
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ring-1 ring-inset ${statusBadgeClass(item.status)}`}
                        >
                          {item.status === 'HEALTHY' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <XCircle className="h-3 w-3" />
                          )}
                          {item.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-ink-secondary">
                        {item.responseTime}ms
                      </td>
                      <td className="py-2.5 text-ink-primary">
                        {item.errorMessage && (
                          <div className="text-rose-500 font-medium">{item.errorMessage}</div>
                        )}
                        {activeTab === 'SSL' && item.resultData?.daysRemaining != null && (
                          <div>
                            Issuer: {item.resultData.issuer || 'Unknown'} · {item.resultData.daysRemaining} days left
                          </div>
                        )}
                        {activeTab === 'KEYWORD' && (
                          <div>
                            HTTP {item.resultData?.statusCode ?? '—'} · Keyword found:{' '}
                            {item.resultData?.keywordFound ? 'Yes' : 'No'}
                          </div>
                        )}
                        {activeTab === 'API' && Array.isArray(item.resultData?.validationResults) && (
                          <ul className="space-y-0.5">
                            {item.resultData.validationResults.map((vr, i) => (
                              <li key={i} className={vr.passed ? 'text-emerald-600' : 'text-rose-500'}>
                                {vr.passed ? '✓' : '✕'} {vr.message}
                              </li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
