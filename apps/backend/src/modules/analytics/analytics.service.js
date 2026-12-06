import { AppError } from '../../middleware/errorHandler.js';
import { Website } from '../websites/website.model.js';
import { MonitoringCheck } from '../monitoring/monitoring.model.js';
import { resolveDateWindow } from './analytics.validation.js';
import {
  aggregateIncidentMetrics,
  aggregateResponseTimeStats,
  buildTimeSeries,
  calculateAvailabilityFromChecks,
} from './analytics.aggregation.js';

const FORMULA_TRIGGER_REGEX = /^[\s]*[=+\-@\t\r]/;

export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);

  // Defend against CSV/spreadsheet formula injection (DDE/Excel/Sheets)
  if (FORMULA_TRIGGER_REGEX.test(str)) {
    str = `'${str}`;
  }

  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function serializeWindow(window) {
  return {
    range: window.range,
    start: window.start.toISOString(),
    end: window.end.toISOString(),
    effectiveEnd: window.effectiveEnd.toISOString(),
    isIncompletePeriod: window.isIncompletePeriod,
    bucketUnit: window.bucketUnit,
    timezone: window.timezone,
  };
}

async function getOwnedWebsiteOrThrow(userId, websiteId) {
  const website = await Website.findOne({ _id: websiteId, userId }).lean();
  if (!website) {
    throw new AppError('Website not found', 404);
  }
  return website;
}

async function computeWebsiteAvailability(userId, website, window) {
  const checks = await MonitoringCheck.find(
    {
      websiteId: website._id,
      userId,
      checkedAt: { $gte: window.start, $lte: window.effectiveEnd },
    },
    { status: 1, checkedAt: 1, _id: 0 }
  )
    .sort({ checkedAt: 1 })
    .lean();

  return calculateAvailabilityFromChecks(checks, { window, website });
}

async function computeAggregateAvailability(userId, websites, window) {
  if (websites.length === 0) {
    return {
      upSeconds: 0,
      downSeconds: 0,
      observedSeconds: 0,
      unknownSeconds: 0,
      totalWindowSeconds: 0,
      uptimePercentage: null,
      dataStatus: 'INSUFFICIENT_DATA',
      sampleCount: 0,
    };
  }

  const perSite = await Promise.all(
    websites.map((site) => computeWebsiteAvailability(userId, site, window))
  );

  let upSeconds = 0;
  let downSeconds = 0;
  let observedSeconds = 0;
  let unknownSeconds = 0;
  let totalWindowSeconds = 0;
  let sampleCount = 0;

  for (const item of perSite) {
    upSeconds += item.upSeconds;
    downSeconds += item.downSeconds;
    observedSeconds += item.observedSeconds;
    unknownSeconds += item.unknownSeconds;
    totalWindowSeconds += item.totalWindowSeconds;
    sampleCount += item.sampleCount;
  }

  if (observedSeconds === 0) {
    return {
      upSeconds: 0,
      downSeconds: 0,
      observedSeconds: 0,
      unknownSeconds,
      totalWindowSeconds,
      uptimePercentage: null,
      dataStatus: 'INSUFFICIENT_DATA',
      sampleCount,
    };
  }

  const uptimePercentage = Number(((upSeconds / observedSeconds) * 100).toFixed(2));
  const coverageRatio = totalWindowSeconds > 0 ? observedSeconds / totalWindowSeconds : 0;

  return {
    upSeconds,
    downSeconds,
    observedSeconds,
    unknownSeconds,
    totalWindowSeconds,
    uptimePercentage,
    coveragePercentage: Number((Math.min(1, coverageRatio) * 100).toFixed(2)),
    dataStatus: coverageRatio >= 0.5 ? 'COMPLETE' : 'PARTIAL',
    sampleCount,
  };
}

export async function getAnalyticsOverview(userId, query) {
  const window = resolveDateWindow(query);
  const websites = await Website.find({ userId }).sort({ createdAt: -1 }).lean();
  const websiteIds = websites.map((w) => w._id.toString());
  const websitesById = new Map(websites.map((w) => [w._id.toString(), w]));

  const [availability, responseTime, incidents, timeSeries] = await Promise.all([
    computeAggregateAvailability(userId, websites, window),
    aggregateResponseTimeStats({
      userId,
      websiteIds,
      start: window.start,
      effectiveEnd: window.effectiveEnd,
    }),
    aggregateIncidentMetrics({
      userId,
      websiteIds,
      start: window.start,
      effectiveEnd: window.effectiveEnd,
    }),
    buildTimeSeries({ userId, websiteIds, window, websitesById }),
  ]);

  return {
    window: serializeWindow(window),
    websiteCount: websites.length,
    availability,
    responseTime,
    incidents,
    timeSeries,
  };
}

export async function getWebsiteAnalytics(userId, websiteId, query) {
  const website = await getOwnedWebsiteOrThrow(userId, websiteId);
  const window = resolveDateWindow(query);
  const websitesById = new Map([[website._id.toString(), website]]);

  const [availability, responseTime, incidents, timeSeries] = await Promise.all([
    computeWebsiteAvailability(userId, website, window),
    aggregateResponseTimeStats({
      userId,
      websiteIds: [websiteId],
      start: window.start,
      effectiveEnd: window.effectiveEnd,
    }),
    aggregateIncidentMetrics({
      userId,
      websiteIds: [websiteId],
      start: window.start,
      effectiveEnd: window.effectiveEnd,
    }),
    buildTimeSeries({ userId, websiteIds: [websiteId], window, websitesById }),
  ]);

  return {
    website: {
      id: website._id.toString(),
      name: website.name,
      url: website.url,
      monitoringInterval: website.monitoringInterval,
      currentStatus: website.currentStatus,
      isActive: website.isActive,
    },
    window: serializeWindow(window),
    availability,
    responseTime,
    incidents,
    timeSeries,
  };
}

export async function getWebsiteUptimeAnalytics(userId, websiteId, query) {
  const website = await getOwnedWebsiteOrThrow(userId, websiteId);
  const window = resolveDateWindow(query);
  const websitesById = new Map([[website._id.toString(), website]]);

  const [availability, timeSeries] = await Promise.all([
    computeWebsiteAvailability(userId, website, window),
    buildTimeSeries({ userId, websiteIds: [websiteId], window, websitesById }),
  ]);

  return {
    websiteId,
    window: serializeWindow(window),
    availability,
    series: timeSeries.map((pt) => ({
      bucketStart: pt.bucketStart,
      uptimePercentage: pt.uptimePercentage,
      downSeconds: pt.downSeconds,
      unknownSeconds: pt.unknownSeconds,
      sampleCount: pt.sampleCount,
      hasData: pt.hasData,
    })),
  };
}

export async function getWebsiteResponseTimeAnalytics(userId, websiteId, query) {
  const website = await getOwnedWebsiteOrThrow(userId, websiteId);
  const window = resolveDateWindow(query);
  const websitesById = new Map([[website._id.toString(), website]]);

  const [responseTime, timeSeries] = await Promise.all([
    aggregateResponseTimeStats({
      userId,
      websiteIds: [websiteId],
      start: window.start,
      effectiveEnd: window.effectiveEnd,
    }),
    buildTimeSeries({ userId, websiteIds: [websiteId], window, websitesById }),
  ]);

  return {
    websiteId,
    window: serializeWindow(window),
    responseTime,
    series: timeSeries.map((pt) => ({
      bucketStart: pt.bucketStart,
      avgResponseTimeMs: pt.avgResponseTimeMs,
      sampleCount: pt.sampleCount,
      hasData: pt.hasData,
    })),
  };
}

export async function getWebsiteIncidentAnalytics(userId, websiteId, query) {
  const website = await getOwnedWebsiteOrThrow(userId, websiteId);
  const window = resolveDateWindow(query);
  const websitesById = new Map([[website._id.toString(), website]]);

  const [incidents, timeSeries] = await Promise.all([
    aggregateIncidentMetrics({
      userId,
      websiteIds: [websiteId],
      start: window.start,
      effectiveEnd: window.effectiveEnd,
    }),
    buildTimeSeries({ userId, websiteIds: [websiteId], window, websitesById }),
  ]);

  return {
    websiteId,
    window: serializeWindow(window),
    incidents,
    series: timeSeries.map((pt) => ({
      bucketStart: pt.bucketStart,
      incidentCount: pt.incidentCount,
      downSeconds: pt.downSeconds,
    })),
  };
}

export async function compareWebsitesAnalytics(userId, query) {
  const window = resolveDateWindow(query);
  const filter = { userId };
  if (Array.isArray(query.websiteIds) && query.websiteIds.length > 0) {
    filter._id = { $in: query.websiteIds };
  }

  const websites = await Website.find(filter).sort({ createdAt: -1 }).limit(20).lean();

  const items = await Promise.all(
    websites.map(async (site) => {
      const id = site._id.toString();
      const [availability, responseTime, incidents] = await Promise.all([
        computeWebsiteAvailability(userId, site, window),
        aggregateResponseTimeStats({
          userId,
          websiteIds: [id],
          start: window.start,
          effectiveEnd: window.effectiveEnd,
        }),
        aggregateIncidentMetrics({
          userId,
          websiteIds: [id],
          start: window.start,
          effectiveEnd: window.effectiveEnd,
        }),
      ]);

      const comparable = availability.uptimePercentage !== null && availability.sampleCount > 0;

      return {
        website: {
          id,
          name: site.name,
          url: site.url,
          currentStatus: site.currentStatus,
          isActive: site.isActive,
        },
        comparable,
        uptimePercentage: availability.uptimePercentage,
        dataStatus: availability.dataStatus,
        sampleCount: availability.sampleCount,
        avgResponseTimeMs: responseTime.averageMs,
        incidentCount: incidents.total,
        totalDowntimeSeconds: incidents.totalDowntimeSeconds,
        averageIncidentDurationSeconds: incidents.averageDurationSeconds,
      };
    })
  );

  // Only rank websites with actual comparable data
  const comparableSites = items.filter((item) => item.comparable);
  comparableSites.sort((a, b) => (b.uptimePercentage ?? -1) - (a.uptimePercentage ?? -1));

  return {
    window: serializeWindow(window),
    items,
    rankings:
      comparableSites.length >= 2
        ? {
            bestAvailability: comparableSites[0].website,
            worstAvailability: comparableSites[comparableSites.length - 1].website,
          }
        : null,
  };
}

export async function streamAnalyticsCsvReport(userId, query, res) {
  const window = resolveDateWindow(query);
  const comparison = await compareWebsitesAnalytics(userId, query);
  const periodLabel = `${window.start.toISOString()} to ${window.effectiveEnd.toISOString()}`;

  const filename = `pulsewatch-analytics-${window.range}-${new Date().toISOString().slice(0, 10)}.csv`;
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  const headers = [
    'Website Name',
    'Website URL',
    'Reporting Period (UTC)',
    'Uptime (%)',
    'Data Status',
    'Total Downtime (s)',
    'Average Response Time (ms)',
    'Incident Count',
    'Average Incident Duration (s)',
  ];

  res.write(`${headers.map(escapeCsvCell).join(',')}\n`);

  for (const row of comparison.items) {
    const line = [
      row.website.name,
      row.website.url,
      periodLabel,
      row.uptimePercentage != null ? row.uptimePercentage : 'INSUFFICIENT_DATA',
      row.dataStatus,
      row.totalDowntimeSeconds,
      row.avgResponseTimeMs != null ? row.avgResponseTimeMs : 'N/A',
      row.incidentCount,
      row.averageIncidentDurationSeconds != null ? row.averageIncidentDurationSeconds : 'N/A',
    ]
      .map(escapeCsvCell)
      .join(',');

    res.write(`${line}\n`);
  }

  res.end();
}
