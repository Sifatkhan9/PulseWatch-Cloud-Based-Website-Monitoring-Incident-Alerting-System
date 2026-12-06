import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, Loader2, RefreshCw } from 'lucide-react';
import { PageHeader } from '../components/PageHeader.jsx';
import { DateRangeSelector } from '../components/analytics/DateRangeSelector.jsx';
import { AnalyticsOverviewCards } from '../components/analytics/AnalyticsOverviewCards.jsx';
import { UptimeTrendChart } from '../components/analytics/UptimeTrendChart.jsx';
import { ResponseTimeTrendChart } from '../components/analytics/ResponseTimeTrendChart.jsx';
import { DowntimeIncidentChart } from '../components/analytics/DowntimeIncidentChart.jsx';
import { WebsiteComparisonTable } from '../components/analytics/WebsiteComparisonTable.jsx';
import {
  downloadAnalyticsCsv,
  fetchAnalyticsOverview,
  fetchWebsiteAnalytics,
  fetchWebsiteComparison,
} from '../services/analyticsService.js';
import { fetchWebsites } from '../services/websiteService.js';
import { extractApiError } from '../services/authService.js';

function defaultCustomDates() {
  const to = new Date();
  const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

export function AnalyticsPage() {
  const defaults = useMemo(defaultCustomDates, []);

  const [range, setRange] = useState('24h');
  const [customFrom, setCustomFrom] = useState(defaults.from);
  const [customTo, setCustomTo] = useState(defaults.to);
  const [selectedWebsiteId, setSelectedWebsiteId] = useState('all');

  const [websites, setWebsites] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [comparison, setComparison] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  const queryParams = useMemo(() => {
    if (range === 'custom') {
      return {
        range: 'custom',
        from: `${customFrom}T00:00:00.000Z`,
        to: `${customTo}T23:59:59.999Z`,
      };
    }
    return { range };
  }, [range, customFrom, customTo]);

  useEffect(() => {
    fetchWebsites({ page: 1, limit: 50, sort: 'newest' })
      .then((res) => setWebsites(res.items || []))
      .catch(() => {});
  }, []);

  const loadAnalytics = useCallback(async () => {
    if (range === 'custom' && (!customFrom || !customTo || customFrom > customTo)) {
      setError('Please select a valid custom date range where start date is before end date.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const [mainData, compareData] = await Promise.all([
        selectedWebsiteId === 'all'
          ? fetchAnalyticsOverview(queryParams)
          : fetchWebsiteAnalytics(selectedWebsiteId, queryParams),
        fetchWebsiteComparison(queryParams),
      ]);
      setAnalytics(mainData);
      setComparison(compareData);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load analytics data.'));
    } finally {
      setLoading(false);
    }
  }, [range, customFrom, customTo, selectedWebsiteId, queryParams]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleExportCsv() {
    setExporting(true);
    setError('');
    try {
      await downloadAnalyticsCsv(queryParams);
    } catch (err) {
      setError(extractApiError(err, 'Failed to export CSV report.'));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        description="Time-based uptime, response-time trends, incident frequency, and website comparisons from real check history."
        actions={
          <>
            <button
              type="button"
              onClick={loadAnalytics}
              disabled={loading}
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-ink-primary hover:bg-surface-hover disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-brand-500/25 hover:from-brand-600 hover:to-brand-700 disabled:opacity-60 transition-all"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
          </>
        }
      />

      <div className="glass-card flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <DateRangeSelector
          range={range}
          from={customFrom}
          to={customTo}
          onRangeChange={setRange}
          onFromChange={setCustomFrom}
          onToChange={setCustomTo}
        />

        <div className="flex items-center gap-2">
          <label htmlFor="analytics-website-filter" className="text-xs font-medium text-ink-muted">
            Scope:
          </label>
          <select
            id="analytics-website-filter"
            value={selectedWebsiteId}
            onChange={(e) => setSelectedWebsiteId(e.target.value)}
            className="glass-subtle rounded-xl px-3 py-1.5 text-xs font-medium text-ink-primary focus:border-brand-500 focus:outline-none"
          >
            <option value="all">All Websites</option>
            {websites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="glass-card flex items-center gap-2.5 rounded-2xl border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <AnalyticsOverviewCards
        availability={analytics?.availability}
        responseTime={analytics?.responseTime}
        incidents={analytics?.incidents}
        loading={loading}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <UptimeTrendChart
          timeSeries={analytics?.timeSeries || []}
          bucketUnit={analytics?.window?.bucketUnit || 'hour'}
        />
        <ResponseTimeTrendChart
          timeSeries={analytics?.timeSeries || []}
          responseTime={analytics?.responseTime}
          bucketUnit={analytics?.window?.bucketUnit || 'hour'}
        />
      </div>

      <DowntimeIncidentChart
        timeSeries={analytics?.timeSeries || []}
        bucketUnit={analytics?.window?.bucketUnit || 'hour'}
      />

      <WebsiteComparisonTable comparison={comparison} loading={loading} />
    </div>
  );
}
