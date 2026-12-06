import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import { AppError } from '../../middleware/errorHandler.js';
import { Website } from '../websites/website.model.js';
import { StatusPage } from './status-page.model.js';
import { Maintenance } from './maintenance.model.js';
import { normalizeSlug } from './status-page.validation.js';
import { invalidatePublicStatusCacheBySlug } from './public-status.service.js';

function generateVerificationToken() {
  return `pulsewatch-verify=${crypto.randomBytes(16).toString('hex')}`;
}

export function buildDomainDnsInstructions(page) {
  if (!page.customDomain) return null;
  return {
    domain: page.customDomain,
    verified: Boolean(page.customDomainVerified),
    verifiedAt: page.customDomainVerifiedAt || null,
    recordType: 'TXT',
    recordHost: `_pulsewatch-verify.${page.customDomain}`,
    recordValue: page.customDomainVerificationToken,
  };
}

function serializeManagedPage(pageDoc) {
  const json = typeof pageDoc.toJSON === 'function' ? pageDoc.toJSON() : pageDoc;
  return {
    ...json,
    dnsVerification: buildDomainDnsInstructions(json),
  };
}

async function generateUniqueSlug(baseName) {
  const base = normalizeSlug(baseName) || 'status-page';
  const candidate = base.length >= 3 ? base.slice(0, 56) : `${base}-status`;
  const existing = await StatusPage.findOne({ slug: candidate }).lean();
  if (!existing) return candidate;

  const suffix = crypto.randomBytes(3).toString('hex');
  return `${candidate.slice(0, 56)}-${suffix}`;
}

async function getOwnedStatusPageOrThrow(userId, pageId) {
  const page = await StatusPage.findOne({ _id: pageId, userId }).populate(
    'services.websiteId',
    'name currentStatus isActive'
  );
  if (!page) {
    throw new AppError('Status page not found', 404);
  }
  return page;
}

export async function createStatusPage(userId, payload) {
  const slug = payload.slug || (await generateUniqueSlug(payload.name));

  const existingSlug = await StatusPage.findOne({ slug }).lean();
  if (existingSlug) {
    throw new AppError('This status page slug is already in use', 409);
  }

  let domainToken = null;
  if (payload.customDomain) {
    const domainTaken = await StatusPage.findOne({ customDomain: payload.customDomain }).lean();
    if (domainTaken) {
      throw new AppError('This custom domain is already assigned to another status page', 409);
    }
    domainToken = generateVerificationToken();
  }

  try {
    const page = await StatusPage.create({
      userId,
      name: payload.name,
      slug,
      description: payload.description || '',
      logoUrl: payload.logoUrl || null,
      customDomain: payload.customDomain || null,
      customDomainVerified: false,
      customDomainVerificationToken: domainToken,
      isPublished: false,
      theme: payload.theme || 'light',
      accentColor: payload.accentColor || '#4f46e5',
      showUptime: payload.showUptime !== undefined ? payload.showUptime : true,
      showIncidentHistory:
        payload.showIncidentHistory !== undefined ? payload.showIncidentHistory : true,
      showResponseTime: payload.showResponseTime !== undefined ? payload.showResponseTime : false,
      services: [],
    });

    return serializeManagedPage(page);
  } catch (error) {
    if (error?.code === 11000) {
      throw new AppError('Slug or custom domain is already in use', 409);
    }
    throw error;
  }
}

export async function listStatusPages(userId) {
  const pages = await StatusPage.find({ userId })
    .populate('services.websiteId', 'name currentStatus isActive')
    .sort({ createdAt: -1 });
  return pages.map(serializeManagedPage);
}

export async function getStatusPageById(userId, pageId) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  return serializeManagedPage(page);
}

export async function updateStatusPage(userId, pageId, payload) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  const previousSlug = page.slug;

  if (payload.slug !== undefined && payload.slug !== page.slug) {
    const taken = await StatusPage.findOne({ slug: payload.slug, _id: { $ne: page._id } }).lean();
    if (taken) {
      throw new AppError('This status page slug is already in use', 409);
    }
    page.slug = payload.slug;
  }

  if (payload.customDomain !== undefined && payload.customDomain !== page.customDomain) {
    if (payload.customDomain) {
      const taken = await StatusPage.findOne({
        customDomain: payload.customDomain,
        _id: { $ne: page._id },
      }).lean();
      if (taken) {
        throw new AppError('This custom domain is already assigned to another status page', 409);
      }
      page.customDomain = payload.customDomain;
      page.customDomainVerified = false;
      page.customDomainVerifiedAt = null;
      page.customDomainVerificationToken = generateVerificationToken();
    } else {
      page.customDomain = null;
      page.customDomainVerified = false;
      page.customDomainVerifiedAt = null;
      page.customDomainVerificationToken = null;
    }
  }

  for (const field of [
    'name',
    'description',
    'logoUrl',
    'theme',
    'accentColor',
    'showUptime',
    'showIncidentHistory',
    'showResponseTime',
  ]) {
    if (payload[field] !== undefined) {
      page[field] = payload[field];
    }
  }

  await page.save();
  await Promise.all([
    invalidatePublicStatusCacheBySlug(previousSlug),
    invalidatePublicStatusCacheBySlug(page.slug),
  ]);

  return serializeManagedPage(page);
}

export async function deleteStatusPage(userId, pageId) {
  const page = await StatusPage.findOneAndDelete({ _id: pageId, userId });
  if (!page) {
    throw new AppError('Status page not found', 404);
  }

  await Promise.all([
    Maintenance.deleteMany({ statusPageId: page._id }),
    invalidatePublicStatusCacheBySlug(page.slug),
  ]);

  return { id: page._id.toString() };
}

export async function addWebsiteToStatusPage(userId, pageId, { websiteId, displayName, isEnabled }) {
  const [page, website] = await Promise.all([
    getOwnedStatusPageOrThrow(userId, pageId),
    Website.findOne({ _id: websiteId, userId }).lean(),
  ]);

  if (!website) {
    throw new AppError('Website not found', 404);
  }

  const alreadyAdded = page.services.some(
    (svc) => (svc.websiteId?._id || svc.websiteId).toString() === websiteId
  );
  if (alreadyAdded) {
    throw new AppError('This website is already attached to the status page', 409);
  }

  page.services.push({
    websiteId: website._id,
    displayName: displayName || website.name,
    displayOrder: page.services.length,
    isEnabled: isEnabled !== undefined ? isEnabled : true,
  });

  await page.save();
  await invalidatePublicStatusCacheBySlug(page.slug);

  const refreshed = await getOwnedStatusPageOrThrow(userId, pageId);
  return serializeManagedPage(refreshed);
}

export async function removeWebsiteFromStatusPage(userId, pageId, websiteId) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  const beforeLen = page.services.length;

  page.services = page.services
    .filter((svc) => (svc.websiteId?._id || svc.websiteId).toString() !== websiteId)
    .map((svc, idx) => ({
      websiteId: svc.websiteId?._id || svc.websiteId,
      displayName: svc.displayName,
      displayOrder: idx,
      isEnabled: svc.isEnabled,
    }));

  if (page.services.length === beforeLen) {
    throw new AppError('Website is not attached to this status page', 404);
  }

  await page.save();
  await invalidatePublicStatusCacheBySlug(page.slug);

  const refreshed = await getOwnedStatusPageOrThrow(userId, pageId);
  return serializeManagedPage(refreshed);
}

export async function reorderStatusPageWebsites(userId, pageId, websiteIds) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  const serviceMap = new Map(
    page.services.map((svc) => [(svc.websiteId?._id || svc.websiteId).toString(), svc])
  );

  const reordered = [];
  const seen = new Set();

  for (const id of websiteIds) {
    if (seen.has(id) || !serviceMap.has(id)) continue;
    seen.add(id);
    const svc = serviceMap.get(id);
    reordered.push({
      websiteId: svc.websiteId?._id || svc.websiteId,
      displayName: svc.displayName,
      displayOrder: reordered.length,
      isEnabled: svc.isEnabled,
    });
  }

  // Append any remaining services not included in the reorder payload
  for (const [id, svc] of serviceMap.entries()) {
    if (seen.has(id)) continue;
    reordered.push({
      websiteId: svc.websiteId?._id || svc.websiteId,
      displayName: svc.displayName,
      displayOrder: reordered.length,
      isEnabled: svc.isEnabled,
    });
  }

  page.services = reordered;
  await page.save();
  await invalidatePublicStatusCacheBySlug(page.slug);

  const refreshed = await getOwnedStatusPageOrThrow(userId, pageId);
  return serializeManagedPage(refreshed);
}

export async function setStatusPagePublished(userId, pageId, isPublished) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  page.isPublished = Boolean(isPublished);
  await page.save();
  await invalidatePublicStatusCacheBySlug(page.slug);
  return serializeManagedPage(page);
}

/**
 * Verifies custom-domain ownership using an actual DNS TXT lookup on
 * `_pulsewatch-verify.<customDomain>`. Never marks a domain verified unless
 * the exact verification token is present in DNS.
 */
export async function verifyStatusPageCustomDomain(userId, pageId, options = {}) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  if (!page.customDomain || !page.customDomainVerificationToken) {
    throw new AppError('No custom domain is configured on this status page', 400);
  }

  const resolveTxt = options.dnsResolveTxt || dns.resolveTxt;
  const challengeHost = `_pulsewatch-verify.${page.customDomain}`;

  let records = [];
  try {
    records = await resolveTxt(challengeHost);
  } catch {
    throw new AppError(
      `DNS TXT record not found at ${challengeHost}. Add the TXT record and try again.`,
      422
    );
  }

  const flattened = records.map((chunks) => (Array.isArray(chunks) ? chunks.join('') : String(chunks)));
  const matched = flattened.some((val) => val.trim() === page.customDomainVerificationToken);

  if (!matched) {
    throw new AppError(
      `TXT record at ${challengeHost} does not match the expected verification token.`,
      422
    );
  }

  page.customDomainVerified = true;
  page.customDomainVerifiedAt = new Date();
  await page.save();
  await invalidatePublicStatusCacheBySlug(page.slug);

  return serializeManagedPage(page);
}

export async function createMaintenance(userId, pageId, payload) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);

  if (payload.affectedWebsiteIds?.length > 0) {
    const ownedCount = await Website.countDocuments({
      _id: { $in: payload.affectedWebsiteIds },
      userId,
    });
    if (ownedCount !== payload.affectedWebsiteIds.length) {
      throw new AppError('One or more affected websites do not belong to you', 403);
    }
  }

  const maintenance = await Maintenance.create({
    statusPageId: page._id,
    userId,
    title: payload.title,
    description: payload.description || '',
    affectedWebsiteIds: payload.affectedWebsiteIds || [],
    scheduledStartAt: new Date(payload.scheduledStartAt),
    scheduledEndAt: new Date(payload.scheduledEndAt),
    status: payload.status || 'SCHEDULED',
  });

  await invalidatePublicStatusCacheBySlug(page.slug);
  return maintenance.toJSON();
}

export async function listMaintenances(userId, pageId) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  const items = await Maintenance.find({ statusPageId: page._id, userId }).sort({
    scheduledStartAt: -1,
  });
  return items.map((m) => m.toJSON());
}

export async function updateMaintenance(userId, pageId, maintenanceId, payload) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  const maintenance = await Maintenance.findOne({
    _id: maintenanceId,
    statusPageId: page._id,
    userId,
  });

  if (!maintenance) {
    throw new AppError('Maintenance announcement not found', 404);
  }

  for (const field of ['title', 'description', 'affectedWebsiteIds', 'status']) {
    if (payload[field] !== undefined) maintenance[field] = payload[field];
  }
  if (payload.scheduledStartAt !== undefined) {
    maintenance.scheduledStartAt = new Date(payload.scheduledStartAt);
  }
  if (payload.scheduledEndAt !== undefined) {
    maintenance.scheduledEndAt = new Date(payload.scheduledEndAt);
  }

  if (maintenance.scheduledEndAt <= maintenance.scheduledStartAt) {
    throw new AppError('scheduledEndAt must be after scheduledStartAt', 400);
  }

  await maintenance.save();
  await invalidatePublicStatusCacheBySlug(page.slug);
  return maintenance.toJSON();
}

export async function deleteMaintenance(userId, pageId, maintenanceId) {
  const page = await getOwnedStatusPageOrThrow(userId, pageId);
  const deleted = await Maintenance.findOneAndDelete({
    _id: maintenanceId,
    statusPageId: page._id,
    userId,
  });

  if (!deleted) {
    throw new AppError('Maintenance announcement not found', 404);
  }

  await invalidatePublicStatusCacheBySlug(page.slug);
  return { id: deleted._id.toString() };
}
