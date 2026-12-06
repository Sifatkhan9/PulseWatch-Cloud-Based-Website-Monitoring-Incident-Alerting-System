import { AppError } from '../../middleware/errorHandler.js';
import { getRedisClient } from '../../config/redis.js';
import { Website, WEBSITE_STATUSES } from '../websites/website.model.js';
import { MonitoringCheck } from '../monitoring/monitoring.model.js';
import { Incident, INCIDENT_SEVERITIES, INCIDENT_STATUSES } from '../incidents/incident.model.js';
import { IncidentEvent } from '../incidents/incident-event.model.js';
import { calculateAvailabilityFromChecks, buildTimeSeries } from '../analytics/analytics.aggregation.js';
import { resolveDateWindow } from '../analytics/analytics.validation.js';
import { StatusPage } from './status-page.model.js';
import { Maintenance, MAINTENANCE_STATUSES } from './maintenance.model.js';

export const PUBLIC_STATUSES = Object.freeze({
  OPERATIONAL: 'OPERATIONAL',
  DEGRADED: 'DEGRADED',
  PARTIAL_OUTAGE: 'PARTIAL_OUTAGE',
  MAJOR_OUTAGE: 'MAJOR_OUTAGE',
  UNKNOWN: 'UNKNOWN',
  UNDER_MAINTENANCE: 'UNDER_MAINTENANCE',
});

const PUBLIC_CACHE_PREFIX = 'pulsewatch:public-status:';
const PUBLIC_CACHE_TTL_SECONDS = 30;

const PUBLIC_EVENT_LABELS = Object.freeze({
  INCIDENT_OPENED: 'Service disruption identified',
  FAILURE_DETECTED: 'Monitoring detected an issue',
  FAILURE_CONTINUED: 'Investigating ongoing disruption',
  RECOVERY_DETECTED: 'Service showing signs of recovery',
  INCIDENT_RESOLVED: 'Service restored and operating normally',
});

export function computePublicServiceStatus({
  website,
  openIncident = null,
  inProgressMaintenance = false,
  now = new Date(),
}) {
  if (inProgressMaintenance) {
    return PUBLIC_STATUSES.UNDER_MAINTENANCE;
  }

  if (!website || !website.isActive || !website.lastCheckedAt) {
    return PUBLIC_STATUSES.UNKNOWN;
  }

  const intervalSec = Math.max(30, Number(website.monitoringInterval) || 60);
  const freshnessLimitMs = Math.max(intervalSec * 3, 300) * 1000;
  const ageMs = now.getTime() - new Date(website.lastCheckedAt).getTime();

  // Stale monitoring data must never be misrepresented as OPERATIONAL
  if (ageMs > freshnessLimitMs) {
    return PUBLIC_STATUSES.UNKNOWN;
  }

  if (openIncident) {
    if (
      openIncident.severity === INCIDENT_SEVERITIES.CRITICAL ||
      openIncident.severity === INCIDENT_SEVERITIES.HIGH
    ) {
      return PUBLIC_STATUSES.MAJOR_OUTAGE;
    }
    return PUBLIC_STATUSES.DEGRADED;
  }

  if (website.currentStatus === WEBSITE_STATUSES.DOWN) {
    return PUBLIC_STATUSES.MAJOR_OUTAGE;
  }

  if (website.currentStatus === WEBSITE_STATUSES.UP) {
    return PUBLIC_STATUSES.OPERATIONAL;
  }

  return PUBLIC_STATUSES.UNKNOWN;
}

export function computeOverallPublicStatus(serviceStatuses) {
  if (!Array.isArray(serviceStatuses) || serviceStatuses.length === 0) {
    return PUBLIC_STATUSES.UNKNOWN;
  }

  const total = serviceStatuses.length;
  const counts = {
    OPERATIONAL: 0,
    DEGRADED: 0,
    MAJOR_OUTAGE: 0,
    UNKNOWN: 0,
    UNDER_MAINTENANCE: 0,
  };

  for (const status of serviceStatuses) {
    if (counts[status] !== undefined) counts[status] += 1;
  }

  if (counts.UNDER_MAINTENANCE === total) return PUBLIC_STATUSES.UNDER_MAINTENANCE;
  if (counts.UNKNOWN === total) return PUBLIC_STATUSES.UNKNOWN;
  if (counts.MAJOR_OUTAGE === total) return PUBLIC_STATUSES.MAJOR_OUTAGE;
  if (counts.MAJOR_OUTAGE > 0) return PUBLIC_STATUSES.PARTIAL_OUTAGE;
  if (counts.DEGRADED > 0 || counts.UNDER_MAINTENANCE > 0) return PUBLIC_STATUSES.DEGRADED;
  if (counts.OPERATIONAL > 0) return PUBLIC_STATUSES.OPERATIONAL;

  return PUBLIC_STATUSES.UNKNOWN;
}

async function getCachedPayload(cacheKey) {
  try {
    const client = getRedisClient();
    if (!client || client.status !== 'ready') return null;
    const raw = await client.get(cacheKey);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function setCachedPayload(cacheKey, payload) {
  try {
    const client = getRedisClient();
    if (!client || client.status !== 'ready') return;
    await client.set(cacheKey, JSON.stringify(payload), 'EX', PUBLIC_CACHE_TTL_SECONDS);
  } catch {
    // Non-fatal: serve uncached response if Redis is unavailable
  }
}

export async function invalidatePublicStatusCacheBySlug(slug) {
  if (!slug) return;
  try {
    const client = getRedisClient();
    if (!client || client.status !== 'ready') return;
    await client.del(
      `${PUBLIC_CACHE_PREFIX}${slug}`,
      `${PUBLIC_CACHE_PREFIX}${slug}:incidents`,
      `${PUBLIC_CACHE_PREFIX}${slug}:uptime`
    );
  } catch {
    // Ignore cache invalidation errors
  }
}

export async function invalidatePublicStatusCacheForWebsite(websiteId) {
  if (!websiteId) return;
  try {
    const pages = await StatusPage.find({ 'services.websiteId': websiteId }, { slug: 1 }).lean();
    await Promise.all(pages.map((p) => invalidatePublicStatusCacheBySlug(p.slug)));
  } catch {
    // Non-blocking
  }
}

function sanitizePublicIncident(incident, serviceNameByWebsiteId, eventsByIncidentId) {
  const siteId = incident.websiteId.toString();
  const serviceName = serviceNameByWebsiteId.get(siteId) || 'Monitored Service';
  const rawEvents = eventsByIncidentId.get(incident._id.toString()) || [];

  return {
    id: incident._id.toString(),
    title: `${serviceName} — ${incident.status === INCIDENT_STATUSES.OPEN ? 'Service Disruption' : 'Resolved Outage'}`,
    description:
      incident.status === INCIDENT_STATUSES.OPEN
        ? `We are currently tracking a service disruption affecting ${serviceName}.`
        : `A disruption affecting ${serviceName} has been resolved.`,
    status: incident.status,
    severity: incident.severity,
    affectedService: serviceName,
    startedAt: incident.startedAt,
    resolvedAt: incident.resolvedAt,
    durationSeconds: incident.durationSeconds,
    updates: rawEvents.map((ev) => ({
      type: ev.eventType,
      message: PUBLIC_EVENT_LABELS[ev.eventType] || 'Status update recorded',
      createdAt: ev.createdAt,
    })),
  };
}

function sanitizePublicMaintenance(maintenance, serviceNameByWebsiteId) {
  return {
    id: maintenance._id.toString(),
    title: maintenance.title,
    description: maintenance.description,
    status: maintenance.status,
    scheduledStartAt: maintenance.scheduledStartAt,
    scheduledEndAt: maintenance.scheduledEndAt,
    affectedServices: (maintenance.affectedWebsiteIds || [])
      .map((id) => serviceNameByWebsiteId.get(id.toString()))
      .filter(Boolean),
  };
}

async function loadPublishedPageOrThrow(slug) {
  const normalized = String(slug || '').trim().toLowerCase();
  const page = await StatusPage.findOne({ slug: normalized, isPublished: true }).lean();
  if (!page) {
    throw new AppError('Status page not found', 404);
  }
  return page;
}

export async function getPublicStatusPageBySlug(slug, options = {}) {
  const normalized = String(slug || '').trim().toLowerCase();
  const cacheKey = `${PUBLIC_CACHE_PREFIX}${normalized}`;

  if (!options.bypassCache) {
    const cached = await getCachedPayload(cacheKey);
    if (cached) return cached;
  }

  const page = await loadPublishedPageOrThrow(normalized);
  const now = options.now instanceof Date ? options.now : new Date();

  const enabledServices = (page.services || [])
    .filter((s) => s.isEnabled !== false)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));

  const websiteIds = enabledServices.map((s) => s.websiteId);
  const serviceNameByWebsiteId = new Map(
    enabledServices.map((s) => [s.websiteId.toString(), s.displayName])
  );

  const window30d = resolveDateWindow({ range: '30d' }, now);

  const [websites, incidents, maintenances] = await Promise.all([
    websiteIds.length > 0
      ? Website.find({ _id: { $in: websiteIds }, userId: page.userId }).lean()
      : [],
    websiteIds.length > 0 && page.showIncidentHistory
      ? Incident.find({ websiteId: { $in: websiteIds }, userId: page.userId })
          .sort({ startedAt: -1 })
          .limit(15)
          .lean()
      : websiteIds.length > 0
        ? Incident.find({
            websiteId: { $in: websiteIds },
            userId: page.userId,
            status: INCIDENT_STATUSES.OPEN,
          })
            .sort({ startedAt: -1 })
            .lean()
        : [],
    Maintenance.find({
      statusPageId: page._id,
      status: { $in: [MAINTENANCE_STATUSES.SCHEDULED, MAINTENANCE_STATUSES.IN_PROGRESS] },
    })
      .sort({ scheduledStartAt: 1 })
      .limit(10)
      .lean(),
  ]);

  const websiteMap = new Map(websites.map((w) => [w._id.toString(), w]));
  const openIncidentByWebsiteId = new Map();
  for (const inc of incidents) {
    if (inc.status === INCIDENT_STATUSES.OPEN) {
      openIncidentByWebsiteId.set(inc.websiteId.toString(), inc);
    }
  }

  const inProgressWebsiteIds = new Set();
  for (const m of maintenances) {
    if (m.status === MAINTENANCE_STATUSES.IN_PROGRESS) {
      if (!m.affectedWebsiteIds || m.affectedWebsiteIds.length === 0) {
        websiteIds.forEach((id) => inProgressWebsiteIds.add(id.toString()));
      } else {
        m.affectedWebsiteIds.forEach((id) => inProgressWebsiteIds.add(id.toString()));
      }
    }
  }

  const incidentIds = incidents.map((i) => i._id);
  const rawEvents =
    incidentIds.length > 0
      ? await IncidentEvent.find({ incidentId: { $in: incidentIds } })
          .sort({ createdAt: 1 })
          .lean()
      : [];
  const eventsByIncidentId = new Map();
  for (const ev of rawEvents) {
    const key = ev.incidentId.toString();
    if (!eventsByIncidentId.has(key)) eventsByIncidentId.set(key, []);
    eventsByIncidentId.get(key).push(ev);
  }

  const servicesPayload = await Promise.all(
    enabledServices.map(async (svc) => {
      const siteId = svc.websiteId.toString();
      const website = websiteMap.get(siteId) || null;
      const publicStatus = computePublicServiceStatus({
        website,
        openIncident: openIncidentByWebsiteId.get(siteId) || null,
        inProgressMaintenance: inProgressWebsiteIds.has(siteId),
        now,
      });

      let uptime30d = null;
      if (page.showUptime && website) {
        const checks = await MonitoringCheck.find(
          {
            websiteId: website._id,
            userId: page.userId,
            checkedAt: { $gte: window30d.start, $lte: window30d.effectiveEnd },
          },
          { status: 1, checkedAt: 1, _id: 0 }
        )
          .sort({ checkedAt: 1 })
          .lean();
        const availability = calculateAvailabilityFromChecks(checks, {
          window: window30d,
          website,
        });
        uptime30d = {
          uptimePercentage: availability.uptimePercentage,
          dataStatus: availability.dataStatus,
        };
      }

      return {
        name: svc.displayName,
        status: publicStatus,
        ...(page.showUptime ? { uptime30d } : {}),
        ...(page.showResponseTime
          ? { lastResponseTimeMs: website?.lastResponseTime ?? null }
          : {}),
        lastCheckedAt: website?.lastCheckedAt || null,
      };
    })
  );

  const overallStatus = computeOverallPublicStatus(servicesPayload.map((s) => s.status));

  const publicIncidents = incidents.map((inc) =>
    sanitizePublicIncident(inc, serviceNameByWebsiteId, eventsByIncidentId)
  );

  const payload = {
    page: {
      name: page.name,
      slug: page.slug,
      description: page.description,
      logoUrl: page.logoUrl,
      theme: page.theme,
      accentColor: page.accentColor,
      showUptime: page.showUptime,
      showIncidentHistory: page.showIncidentHistory,
      showResponseTime: page.showResponseTime,
    },
    overallStatus,
    services: servicesPayload,
    activeIncidents: publicIncidents.filter((i) => i.status === INCIDENT_STATUSES.OPEN),
    resolvedIncidents: page.showIncidentHistory
      ? publicIncidents.filter((i) => i.status === INCIDENT_STATUSES.RESOLVED)
      : [],
    maintenances: maintenances.map((m) =>
      sanitizePublicMaintenance(m, serviceNameByWebsiteId)
    ),
    lastUpdatedAt: now.toISOString(),
  };

  await setCachedPayload(cacheKey, payload);
  return payload;
}

export async function getPublicStatusIncidents(slug) {
  const data = await getPublicStatusPageBySlug(slug);
  return {
    slug: data.page.slug,
    activeIncidents: data.activeIncidents,
    resolvedIncidents: data.resolvedIncidents,
    lastUpdatedAt: data.lastUpdatedAt,
  };
}

export async function getPublicStatusUptime(slug, now = new Date()) {
  const normalized = String(slug || '').trim().toLowerCase();
  const cacheKey = `${PUBLIC_CACHE_PREFIX}${normalized}:uptime`;

  const cached = await getCachedPayload(cacheKey);
  if (cached) return cached;

  const page = await loadPublishedPageOrThrow(normalized);
  if (!page.showUptime) {
    return {
      slug: page.slug,
      showUptime: false,
      series: [],
      lastUpdatedAt: now.toISOString(),
    };
  }

  const enabledServices = (page.services || []).filter((s) => s.isEnabled !== false);
  const websiteIds = enabledServices.map((s) => s.websiteId.toString());
  const websites =
    websiteIds.length > 0
      ? await Website.find({ _id: { $in: websiteIds }, userId: page.userId }).lean()
      : [];
  const websitesById = new Map(websites.map((w) => [w._id.toString(), w]));
  const window30d = resolveDateWindow({ range: '30d' }, now);

  const timeSeries =
    websiteIds.length > 0
      ? await buildTimeSeries({
          userId: page.userId.toString(),
          websiteIds,
          window: window30d,
          websitesById,
        })
      : [];

  const payload = {
    slug: page.slug,
    showUptime: true,
    range: '30d',
    series: timeSeries.map((pt) => ({
      date: pt.bucketStart,
      uptimePercentage: pt.uptimePercentage,
      hasData: pt.hasData,
    })),
    lastUpdatedAt: now.toISOString(),
  };

  await setCachedPayload(cacheKey, payload);
  return payload;
}

/**
 * Resolves a verified, published status page strictly from a validated Host header.
 * Rejects unverified, malformed, or unknown Host headers to prevent domain takeover.
 */
export async function resolveVerifiedCustomDomain(rawHostHeader) {
  const host = String(rawHostHeader || '')
    .trim()
    .toLowerCase()
    .split(':')[0]
    .replace(/\.$/, '');

  if (!host || !/^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,63}$/.test(host)) {
    throw new AppError('Invalid Host header', 400);
  }

  const page = await StatusPage.findOne({
    customDomain: host,
    customDomainVerified: true,
    isPublished: true,
  }).lean();

  if (!page) {
    throw new AppError('No verified status page found for this domain', 404);
  }

  return getPublicStatusPageBySlug(page.slug);
}
