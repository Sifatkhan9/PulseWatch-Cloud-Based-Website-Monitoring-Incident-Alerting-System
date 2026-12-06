import { useEffect, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

const INTERVAL_OPTIONS = [
  { value: 30, label: '30 seconds' },
  { value: 60, label: '60 seconds (1 min)' },
  { value: 120, label: '120 seconds (2 min)' },
  { value: 300, label: '300 seconds (5 min)' },
  { value: 600, label: '600 seconds (10 min)' },
];

const TIMEOUT_OPTIONS = [
  { value: 5000, label: '5 seconds' },
  { value: 10000, label: '10 seconds' },
  { value: 15000, label: '15 seconds' },
  { value: 30000, label: '30 seconds' },
];

const CHECK_TYPE_OPTIONS = [
  { value: 'HTTP', label: 'HTTP Website' },
  { value: 'API', label: 'REST API' },
  { value: 'SSL', label: 'SSL Certificate' },
  { value: 'KEYWORD', label: 'Keyword Check' },
];

function parseStatusCodes(input) {
  const parts = String(input || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) return null;

  const numbers = parts.map((part) => Number(part));
  if (numbers.some((num) => !Number.isInteger(num) || num < 100 || num > 599)) {
    return null;
  }

  return [...new Set(numbers)];
}

function validateClientUrl(raw) {
  const trimmed = raw.trim();
  if (!trimmed) return 'Website URL is required.';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'URL must start with http:// or https://.';
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return 'Enter a public domain or IP address.';
    }
    return '';
  } catch {
    return 'Enter a valid URL (for example, https://example.com).';
  }
}

export function WebsiteForm({
  initialValues,
  mode = 'create',
  submitting = false,
  serverError = '',
  onSubmit,
  onCancel,
}) {
  const [name, setName] = useState(initialValues?.name || '');
  const [url, setUrl] = useState(initialValues?.url || '');
  const [monitoringInterval, setMonitoringInterval] = useState(
    initialValues?.monitoringInterval || 60
  );
  const [timeout, setTimeoutValue] = useState(initialValues?.timeout || 10000);
  const [checkType, setCheckType] = useState(initialValues?.checkType || 'HTTP');
  const [statusCodesInput, setStatusCodesInput] = useState(
    Array.isArray(initialValues?.expectedStatusCodes)
      ? initialValues.expectedStatusCodes.join(', ')
      : '200'
  );
  const [touched, setTouched] = useState({});

  useEffect(() => {
    setName(initialValues?.name || '');
    setUrl(initialValues?.url || '');
    setMonitoringInterval(initialValues?.monitoringInterval || 60);
    setTimeoutValue(initialValues?.timeout || 10000);
    setCheckType(initialValues?.checkType || 'HTTP');
    setStatusCodesInput(
      Array.isArray(initialValues?.expectedStatusCodes)
        ? initialValues.expectedStatusCodes.join(', ')
        : '200'
    );
    setTouched({});
  }, [initialValues]);

  const nameError =
    name.trim().length < 2
      ? 'Website name must be at least 2 characters.'
      : name.trim().length > 100
        ? 'Website name must be 100 characters or fewer.'
        : '';

  const urlError = validateClientUrl(url);
  const parsedCodes = parseStatusCodes(statusCodesInput);
  const statusCodesError =
    mode === 'edit' && !parsedCodes
      ? 'Enter comma-separated HTTP status codes between 100 and 599 (e.g. 200, 204).'
      : '';

  const isFormValid = !nameError && !urlError && !statusCodesError;

  function handleSubmit(event) {
    event.preventDefault();
    setTouched({ name: true, url: true, statusCodes: true });

    if (!isFormValid) return;

    const payload = {
      name: name.trim(),
      url: url.trim(),
      monitoringInterval: Number(monitoringInterval),
      timeout: Number(timeout),
      checkType,
      ...(mode === 'edit' && parsedCodes ? { expectedStatusCodes: parsedCodes } : {}),
    };

    onSubmit(payload);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={`website-name-${mode}`} className="block text-xs font-semibold text-ink-primary">
          Website Name
        </label>
        <input
          id={`website-name-${mode}`}
          type="text"
          autoFocus
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
          placeholder="My Online Store"
          className="glass-subtle w-full rounded-xl px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
        />
        {touched.name && nameError ? (
          <p className="text-[11px] text-rose-600">{nameError}</p>
        ) : (
          <p className="text-[11px] text-ink-muted">A friendly label to identify this endpoint.</p>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`website-url-${mode}`} className="block text-xs font-semibold text-ink-primary">
          Website URL
        </label>
        <input
          id={`website-url-${mode}`}
          type="url"
          spellCheck={false}
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onBlur={() => setTouched((prev) => ({ ...prev, url: true }))}
          placeholder="https://example.com"
          className="glass-subtle w-full rounded-xl px-3.5 py-2.5 font-mono text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
        />
        {touched.url && urlError ? (
          <p className="text-[11px] text-rose-600">{urlError}</p>
        ) : (
          <p className="text-[11px] text-ink-muted">
            Public http:// or https:// URL. Private and localhost addresses are blocked.
          </p>
        )}
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label
            htmlFor={`website-interval-${mode}`}
            className="block text-xs font-semibold text-ink-primary"
          >
            Monitoring Interval
          </label>
          <select
            id={`website-interval-${mode}`}
            value={monitoringInterval}
            onChange={(e) => setMonitoringInterval(Number(e.target.value))}
            className="glass-subtle w-full rounded-xl px-3 py-2.5 text-sm text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          >
            {INTERVAL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={`website-timeout-${mode}`}
            className="block text-xs font-semibold text-ink-primary"
          >
            Request Timeout
          </label>
          <select
            id={`website-timeout-${mode}`}
            value={timeout}
            onChange={(e) => setTimeoutValue(Number(e.target.value))}
            className="glass-subtle w-full rounded-xl px-3 py-2.5 text-sm text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          >
            {TIMEOUT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`website-type-${mode}`}
          className="block text-xs font-semibold text-ink-primary"
        >
          Monitoring Type
        </label>
        <select
          id={`website-type-${mode}`}
          value={checkType}
          onChange={(e) => setCheckType(e.target.value)}
          className="glass-subtle w-full rounded-xl px-3 py-2.5 text-sm text-ink-primary focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
        >
          {CHECK_TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {mode === 'edit' && (
        <div className="space-y-1.5">
          <label
            htmlFor="website-status-codes-edit"
            className="block text-xs font-semibold text-ink-primary"
          >
            Expected HTTP Status Codes
          </label>
          <input
            id="website-status-codes-edit"
            type="text"
            value={statusCodesInput}
            onChange={(e) => setStatusCodesInput(e.target.value)}
            onBlur={() => setTouched((prev) => ({ ...prev, statusCodes: true }))}
            placeholder="200, 204"
            className="glass-subtle w-full rounded-xl px-3.5 py-2.5 font-mono text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
          />
          {touched.statusCodes && statusCodesError ? (
            <p className="text-[11px] text-rose-600">{statusCodesError}</p>
          ) : (
            <p className="text-[11px] text-ink-muted">
              Comma-separated status codes treated as healthy (default: 200).
            </p>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={submitting}
          className="glass-pill rounded-xl px-4 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover disabled:opacity-50 transition-colors"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting || !isFormValid}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 disabled:opacity-50 transition-all"
        >
          {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
          {mode === 'create'
            ? submitting
              ? 'Adding website...'
              : 'Add Website'
            : submitting
              ? 'Saving changes...'
              : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
