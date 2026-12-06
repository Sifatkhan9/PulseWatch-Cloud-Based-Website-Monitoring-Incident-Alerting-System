import mongoose from 'mongoose';
import { MonitoringCheck } from '../monitoring/monitoring.model.js';
import { Incident, INCIDENT_STATUSES } from '../incidents/incident.model.js';
import { WEBSITE_STATUSES } from '../websites/website.model.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Computes interval-based availability (UP, DOWN, UNKNOWN seconds and Uptime %)
 * from ordered discrete MonitoringCheck observations.
 *
 * Methodology:
 * - Clamps the monitored period to [max(window.start, website.createdAt), window.effectiveEnd].
 * - Each check covers an observation span up to min(nextCheckAt, checkedAt + maxSpan, effectiveEnd),
 *   where maxSpan = max(monitoringInterval * 2.5, 180) seconds.
 * - Gaps longer than maxSpan (paused monitoring, missing checks) are classified as UNKNOWN
 *   rather than assumed UP or DOWN.
 * - Returns uptimePercentage: null and dataStatus: 'INSUFFICIENT_DATA' when observedSeconds === 0.
 */
export function calculateAvailabilityFromChecks(checks, { window, website }) {
  const createdAt = website?.createdAt ? new Date(website.createdAt) : window.start;
  const effectiveStart = createdAt > window.start ? createdAt : window.start;
  const effectiveEnd = window.effectiveEnd;

  const totalWindowSeconds = Math.max(
    0,
    Math.round((effectiveEnd.getTime() - effectiveStart.getTime()) / 1000)
  );

  if (!Array.isArray(checks) || checks.length === 0 || totalWindowSeconds === 0) {
    return {
      upSeconds: 0,
      downSeconds: 0,
      observedSeconds: 0,
      unknownSeconds: totalWindowSeconds,
      totalWindowSeconds,
      uptimePercentage: null,
      dataStatus: 'INSUFFICIENT_DATA',
      sampleCount: 0,
    };
  }

  const intervalSec = Math.max(30, Number(website?.monitoringInterval) || 60);
  const maxObservationSpanMs = Math.max(intervalSec * 2.5, 180) * 1000;

  let upMs = 0;
  let downMs = 0;

  for (let i = 0; i < checks.length; i += 1) {
    const current = checks[i];
    const checkStartMs = Math.max(new Date(current.checkedAt).getTime(), effectiveStart.getTime());
    if (checkStartMs >= effectiveEnd.getTime()) continue;

    const nextCheckMs =
      i + 1 < checks.length
        ? new Date(checks[i + 1].checkedAt).getTime()
        : effectiveEnd.getTime();

    const spanEndMs = Math.min(
      nextCheckMs,
      checkStartMs + maxObservationSpanMs,
      effectiveEnd.getTime()
    );

    const durationMs = Math.max(0, spanEndMs - checkStartMs);

    if (current.status === WEBSITE_STATUSES.UP) {
      upMs += durationMs;
    } else if (current.status === WEBSITE_STATUSES.DOWN) {
      downMs += durationMs;
    }
  }

  const upSeconds = Math.round(upMs / 1000);
  const downSeconds = Math.round(downMs / 1000);
  const observedSeconds = upSeconds + downSeconds;
  const unknownSeconds = Math.max(0, totalWindowSeconds - observedSeconds);

  if (observedSeconds === 0) {
    return {
      upSeconds: 0,
      downSeconds: 0,
      observedSeconds: 0,
      unknownSeconds: totalWindowSeconds,
      totalWindowSeconds,
      uptimePercentage: null,
      dataStatus: 'INSUFFICIENT_DATA',
      sampleCount: checks.length,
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
    sampleCount: checks.length,
  };
}

/**
 * MongoDB aggregation pipeline for response-time metrics (avg, min, max, median,
 * and latency distribution) computed over UP checks plus overall sample counts.
 */
export async function aggregateResponseTimeStats({ userId, websiteIds, start, effectiveEnd }) {
  const match = {
    userId: new mongoose.Types.ObjectId(userId),
    checkedAt: { $gte: start, $lte: effectiveEnd },
  };

  if (Array.isArray(websiteIds) && websiteIds.length > 0) {
    match.websiteId = {
      $in: websiteIds.map((id) => new mongoose.Types.ObjectId(id)),
    };
  }

  const [result] = await MonitoringCheck.aggregate([
    { $match: match },
    {
      $facet: {
        successful: [
          { $match: { status: WEBSITE_STATUSES.UP } },
          { $sort: { responseTime: 1 } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              avg: { $avg: '$responseTime' },
              min: { $min: '$responseTime' },
              max: { $max: '$responseTime' },
              values: { $push: '$responseTime' },
              under200: { $sum: { $cond: [{ $lt: ['$responseTime', 200] }, 1, 0] } },
              between200And500: {
                $sum: {
                  $cond: [
                    { $and: [{ $gte: ['$responseTime', 200] }, { $lt: ['$responseTime', 500] }] },
                    1,
                    0,
                  ],
                },
              },
              between500And1000: {
                $sum: {
                  $cond: [
                    { $and: [{ $gte: ['$responseTime', 500] }, { $lt: ['$responseTime', 1000] }] },
                    1,
                    0,
                  ],
                },
              },
              over1000: { $sum: { $cond: [{ $gte: ['$responseTime', 1000] }, 1, 0] } },
            },
          },
        ],
        overall: [
          {
            $group: {
              _id: null,
              totalCount: { $sum: 1 },
              failedCount: {
                $sum: { $cond: [{ $eq: ['$status', WEBSITE_STATUSES.DOWN] }, 1, 0] },
              },
              overallAvg: { $avg: '$responseTime' },
            },
          },
        ],
      },
    },
  ]);

  const ok = result?.successful?.[0];
  const all = result?.overall?.[0];

  let median = null;
  if (ok?.values && ok.values.length > 0) {
    const mid = Math.floor(ok.values.length / 2);
    median =
      ok.values.length % 2 === 1
        ? ok.values[mid]
        : Math.round((ok.values[mid - 1] + ok.values[mid]) / 2);
  }

  return {
    averageMs: ok?.avg != null ? Math.round(ok.avg) : null,
    minMs: ok?.min != null ? Math.round(ok.min) : null,
    maxMs: ok?.max != null ? Math.round(ok.max) : null,
    medianMs: median,
    overallAverageMs: all?.overallAvg != null ? Math.round(all.overallAvg) : null,
    successfulSampleCount: ok?.count || 0,
    failedSampleCount: all?.failedCount || 0,
    totalSampleCount: all?.totalCount || 0,
    methodology: 'Primary latency metrics reflect successful (UP) checks only; failed checks are counted separately.',
    distribution: {
      under200ms: ok?.under200 || 0,
      between200And500ms: ok?.between200And500 || 0,
      between500And1000ms: ok?.between500And1000 || 0,
      over1000ms: ok?.over1000 || 0,
    },
  };
}

/**
 * MongoDB aggregation for incidents overlapping [start, effectiveEnd], clamping
 * each incident's downtime strictly to the requested window to prevent over-counting.
 */
export async function aggregateIncidentMetrics({ userId, websiteIds, start, effectiveEnd }) {
  const match = {
    userId: new mongoose.Types.ObjectId(userId),
    startedAt: { $lte: effectiveEnd },
    $or: [{ resolvedAt: null }, { resolvedAt: { $gte: start } }],
  };

  if (Array.isArray(websiteIds) && websiteIds.length > 0) {
    match.websiteId = {
      $in: websiteIds.map((id) => new mongoose.Types.ObjectId(id)),
    };
  }

  const [agg] = await Incident.aggregate([
    { $match: match },
    {
      $addFields: {
        clampedStart: {
          $cond: [{ $gt: ['$startedAt', start] }, '$startedAt', start],
        },
        clampedEnd: {
          $cond: [
            { $and: [{ $ne: ['$resolvedAt', null] }, { $lt: ['$resolvedAt', effectiveEnd] }] },
            '$resolvedAt',
            effectiveEnd,
          ],
        },
      },
    },
    {
      $addFields: {
        overlapSeconds: {
          $max: [
            0,
            {
              $round: [
                { $divide: [{ $subtract: ['$clampedEnd', '$clampedStart'] }, 1000] },
                0,
              ],
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        open: { $sum: { $cond: [{ $eq: ['$status', INCIDENT_STATUSES.OPEN] }, 1, 0] } },
        resolved: { $sum: { $cond: [{ $eq: ['$status', INCIDENT_STATUSES.RESOLVED] }, 1, 0] } },
        totalDowntimeSeconds: { $sum: '$overlapSeconds' },
        averageDurationSeconds: { $avg: '$overlapSeconds' },
        longestIncidentSeconds: { $max: '$overlapSeconds' },
      },
    },
  ]);

  const spanDays = Math.max(1 / 24, (effectiveEnd.getTime() - start.getTime()) / DAY_MS);
  const total = agg?.total || 0;

  return {
    total,
    open: agg?.open || 0,
    resolved: agg?.resolved || 0,
    totalDowntimeSeconds: agg?.totalDowntimeSeconds || 0,
    averageDurationSeconds:
      agg?.averageDurationSeconds != null ? Math.round(agg.averageDurationSeconds) : null,
    longestIncidentSeconds: agg?.longestIncidentSeconds || 0,
    incidentsPerDay: Number((total / spanDays).toFixed(2)),
  };
}

function alignBucketStart(date, bucketUnit) {
  const d = new Date(date.getTime());
  if (bucketUnit === 'hour') {
    d.setUTCMinutes(0, 0, 0);
  } else {
    d.setUTCHours(0, 0, 0, 0);
  }
  return d;
}

/**
 * Generates UTC time-series buckets for uptime, response time, downtime, and
 * incident frequency without fabricating missing observations.
 */
export async function buildTimeSeries({ userId, websiteIds, window, websitesById }) {
  const { start, effectiveEnd, bucketUnit } = window;
  const stepMs = bucketUnit === 'hour' ? HOUR_MS : DAY_MS;

  const bucketStarts = [];
  let cursor = alignBucketStart(start, bucketUnit);
  while (cursor.getTime() <= effectiveEnd.getTime() && bucketStarts.length < 180) {
    bucketStarts.push(new Date(cursor.getTime()));
    cursor = new Date(cursor.getTime() + stepMs);
  }

  const checkMatch = {
    userId: new mongoose.Types.ObjectId(userId),
    checkedAt: { $gte: start, $lte: effectiveEnd },
  };
  const incidentMatch = {
    userId: new mongoose.Types.ObjectId(userId),
    startedAt: { $gte: start, $lte: effectiveEnd },
  };

  if (Array.isArray(websiteIds) && websiteIds.length > 0) {
    const objectIds = websiteIds.map((id) => new mongoose.Types.ObjectId(id));
    checkMatch.websiteId = { $in: objectIds };
    incidentMatch.websiteId = { $in: objectIds };
  }

  const [checkBuckets, incidentBuckets] = await Promise.all([
    MonitoringCheck.aggregate([
      { $match: checkMatch },
      {
        $group: {
          _id: {
            bucket: { $dateTrunc: { date: '$checkedAt', unit: bucketUnit, timezone: 'UTC' } },
            websiteId: '$websiteId',
          },
          upCount: { $sum: { $cond: [{ $eq: ['$status', WEBSITE_STATUSES.UP] }, 1, 0] } },
          downCount: { $sum: { $cond: [{ $eq: ['$status', WEBSITE_STATUSES.DOWN] }, 1, 0] } },
          sampleCount: { $sum: 1 },
          upResponseTimeSum: {
            $sum: { $cond: [{ $eq: ['$status', WEBSITE_STATUSES.UP] }, '$responseTime', 0] },
          },
        },
      },
    ]),
    Incident.aggregate([
      { $match: incidentMatch },
      {
        $group: {
          _id: { $dateTrunc: { date: '$startedAt', unit: bucketUnit, timezone: 'UTC' } },
          incidentCount: { $sum: 1 },
        },
      },
    ]),
  ]);

  const incidentMap = new Map(
    incidentBuckets.map((b) => [new Date(b._id).getTime(), b.incidentCount])
  );

  // Aggregate per-bucket interval-weighted UP/DOWN seconds across websites
  const bucketStats = new Map();
  for (const row of checkBuckets) {
    const key = new Date(row._id.bucket).getTime();
    const site = websitesById.get(row._id.websiteId.toString());
    const intervalSec = Math.max(30, Number(site?.monitoringInterval) || 60);

    const existing = bucketStats.get(key) || {
      upSeconds: 0,
      downSeconds: 0,
      sampleCount: 0,
      upCount: 0,
      upResponseTimeSum: 0,
    };

    existing.upSeconds += row.upCount * intervalSec;
    existing.downSeconds += row.downCount * intervalSec;
    existing.sampleCount += row.sampleCount;
    existing.upCount += row.upCount;
    existing.upResponseTimeSum += row.upResponseTimeSum;
    bucketStats.set(key, existing);
  }

  const bucketDurationSec = Math.round(stepMs / 1000);

  return bucketStarts.map((bStart) => {
    const key = bStart.getTime();
    const stat = bucketStats.get(key);
    const incidentCount = incidentMap.get(key) || 0;

    if (!stat || stat.sampleCount === 0) {
      return {
        bucketStart: bStart.toISOString(),
        uptimePercentage: null,
        avgResponseTimeMs: null,
        downSeconds: 0,
        unknownSeconds: bucketDurationSec,
        incidentCount,
        sampleCount: 0,
        hasData: false,
      };
    }

    const observed = stat.upSeconds + stat.downSeconds;
    const uptimePercentage =
      observed > 0 ? Number(((stat.upSeconds / observed) * 100).toFixed(2)) : null;
    const avgResponseTimeMs =
      stat.upCount > 0 ? Math.round(stat.upResponseTimeSum / stat.upCount) : null;

    return {
      bucketStart: bStart.toISOString(),
      uptimePercentage,
      avgResponseTimeMs,
      downSeconds: stat.downSeconds,
      unknownSeconds: Math.max(0, bucketDurationSec - observed),
      incidentCount,
      sampleCount: stat.sampleCount,
      hasData: true,
    };
  });
}
