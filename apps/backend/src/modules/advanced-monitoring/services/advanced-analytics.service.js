import mongoose from 'mongoose';
import {
  AdvancedMonitor,
  ADVANCED_MONITOR_STATUSES,
  ADVANCED_MONITOR_TYPES,
} from '../models/advanced-monitor.model.js';
import { AdvancedMonitoringCheck } from '../models/advanced-check.model.js';

function resolveRangeStart(range = '7d') {
  const now = new Date();
  const map = {
    '24h': 24 * 60 * 60 * 1000,
    '7d': 7 * 24 * 60 * 60 * 1000,
    '30d': 30 * 24 * 60 * 60 * 1000,
    '90d': 90 * 24 * 60 * 60 * 1000,
  };
  const ms = map[range] || map['7d'];
  return { start: new Date(now.getTime() - ms), end: now, range: map[range] ? range : '7d' };
}

/**
 * Returns separated, type-specific analytics for SSL, Keyword, and API monitors
 * without mixing incompatible metrics into HTTP website uptime.
 */
export async function getAdvancedMonitoringAnalytics(userId, query = {}) {
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const { start, end, range } = resolveRangeStart(query.range);

  const [sslMonitors, typeStats, apiTrend] = await Promise.all([
    AdvancedMonitor.find({
      userId: userObjectId,
      monitoringType: ADVANCED_MONITOR_TYPES.SSL,
    })
      .select('name targetUrl currentStatus lastCheckedAt lastResultSummary isActive')
      .sort({ createdAt: -1 })
      .lean(),

    AdvancedMonitoringCheck.aggregate([
      {
        $match: {
          userId: userObjectId,
          checkedAt: { $gte: start, $lte: end },
        },
      },
      {
        $group: {
          _id: '$monitoringType',
          totalChecks: { $sum: 1 },
          healthyChecks: {
            $sum: { $cond: [{ $eq: ['$status', ADVANCED_MONITOR_STATUSES.HEALTHY] }, 1, 0] },
          },
          warningChecks: {
            $sum: { $cond: [{ $eq: ['$status', ADVANCED_MONITOR_STATUSES.WARNING] }, 1, 0] },
          },
          failedChecks: {
            $sum: { $cond: [{ $eq: ['$status', ADVANCED_MONITOR_STATUSES.FAILED] }, 1, 0] },
          },
          avgResponseTimeMs: { $avg: '$responseTime' },
        },
      },
    ]),

    AdvancedMonitoringCheck.aggregate([
      {
        $match: {
          userId: userObjectId,
          monitoringType: ADVANCED_MONITOR_TYPES.API,
          checkedAt: { $gte: start, $lte: end },
        },
      },
      {
        $group: {
          _id: {
            $dateTrunc: {
              date: '$checkedAt',
              unit: range === '24h' ? 'hour' : 'day',
              timezone: 'UTC',
            },
          },
          totalChecks: { $sum: 1 },
          healthyChecks: {
            $sum: { $cond: [{ $eq: ['$status', ADVANCED_MONITOR_STATUSES.HEALTHY] }, 1, 0] },
          },
          avgResponseTimeMs: { $avg: '$responseTime' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const byType = {};
  for (const row of typeStats) {
    byType[row._id] = {
      totalChecks: row.totalChecks,
      healthyChecks: row.healthyChecks,
      warningChecks: row.warningChecks,
      failedChecks: row.failedChecks,
      successRate:
        row.totalChecks > 0
          ? Number(((row.healthyChecks / row.totalChecks) * 100).toFixed(2))
          : null,
      averageResponseTimeMs:
        row.avgResponseTimeMs != null ? Math.round(row.avgResponseTimeMs) : null,
    };
  }

  const sslCertificates = sslMonitors.map((m) => ({
    id: m._id.toString(),
    name: m.name,
    targetUrl: m.targetUrl,
    status: m.currentStatus,
    isActive: m.isActive,
    issuer: m.lastResultSummary?.issuer || null,
    validTo: m.lastResultSummary?.validTo || null,
    daysRemaining: m.lastResultSummary?.daysRemaining ?? null,
    lastCheckedAt: m.lastCheckedAt || null,
  }));

  const sslSummary = {
    totalMonitors: sslCertificates.length,
    healthyCount: sslCertificates.filter((c) => c.status === ADVANCED_MONITOR_STATUSES.HEALTHY).length,
    expiringSoonCount: sslCertificates.filter((c) => c.status === ADVANCED_MONITOR_STATUSES.WARNING).length,
    failedOrExpiredCount: sslCertificates.filter((c) => c.status === ADVANCED_MONITOR_STATUSES.FAILED).length,
    certificates: sslCertificates,
  };

  const apiStats = byType[ADVANCED_MONITOR_TYPES.API] || {
    totalChecks: 0,
    healthyChecks: 0,
    warningChecks: 0,
    failedChecks: 0,
    successRate: null,
    averageResponseTimeMs: null,
  };

  const keywordStats = byType[ADVANCED_MONITOR_TYPES.KEYWORD] || {
    totalChecks: 0,
    healthyChecks: 0,
    warningChecks: 0,
    failedChecks: 0,
    successRate: null,
    averageResponseTimeMs: null,
  };

  const sslCheckStats = byType[ADVANCED_MONITOR_TYPES.SSL] || {
    totalChecks: 0,
    healthyChecks: 0,
    warningChecks: 0,
    failedChecks: 0,
    successRate: null,
    averageResponseTimeMs: null,
  };

  return {
    range,
    window: {
      start: start.toISOString(),
      end: end.toISOString(),
    },
    sslOverview: sslSummary,
    apiAnalytics: {
      ...apiStats,
      responseTimeTrend: apiTrend.map((pt) => ({
        timestamp: pt._id.toISOString(),
        totalChecks: pt.totalChecks,
        successRate:
          pt.totalChecks > 0 ? Number(((pt.healthyChecks / pt.totalChecks) * 100).toFixed(2)) : null,
        averageResponseTimeMs:
          pt.avgResponseTimeMs != null ? Math.round(pt.avgResponseTimeMs) : null,
      })),
    },
    keywordAnalytics: {
      availabilityPercentage: keywordStats.successRate,
      ...keywordStats,
    },
    failuresByType: {
      SSL: sslCheckStats.failedChecks,
      KEYWORD: keywordStats.failedChecks,
      API: apiStats.failedChecks,
    },
  };
}
