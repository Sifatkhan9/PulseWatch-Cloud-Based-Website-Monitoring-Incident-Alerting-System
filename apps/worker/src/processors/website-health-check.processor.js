import { Website } from '../../../backend/src/modules/websites/website.model.js';
import { performHealthCheck } from '../../../backend/src/modules/monitoring/services/health-check.service.js';
import {
  completeScheduledWebsiteCheck,
  dispatchDueWebsites,
  releaseWebsiteLease,
} from '../../../backend/src/modules/monitoring/services/dispatcher.service.js';
import { dispatchDueAdvancedMonitors } from '../../../backend/src/modules/advanced-monitoring/services/advanced-dispatcher.service.js';
import {
  processApiMonitorJob,
  processKeywordMonitorJob,
  processSslMonitorJob,
} from './advanced-monitor.processor.js';
import { JOB_NAMES } from '../jobs/queues.js';

export async function processWebsiteCheckJob(job, deps = {}) {
  const { websiteId, leaseId } = job.data || {};
  const healthCheckFn = deps.performHealthCheck || performHealthCheck;

  if (!websiteId) {
    return { skipped: true, reason: 'Missing websiteId in job payload' };
  }

  const website = await Website.findById(websiteId);

  if (!website) {
    return { skipped: true, reason: 'Website no longer exists' };
  }

  if (!website.isActive || !website.monitoringEnabled) {
    await releaseWebsiteLease(website._id, leaseId);
    return { skipped: true, reason: 'Website monitoring is paused or disabled' };
  }

  if (leaseId && website.monitoringLeaseId && website.monitoringLeaseId !== leaseId) {
    return { skipped: true, reason: 'Job lease is stale or superseded' };
  }

  // Reuse the Phase 4 health-check engine (SSRF validation, pinned DNS, history persistence).
  // A DOWN result is a valid completed monitoring result and does NOT fail the BullMQ job.
  const result = await healthCheckFn(website, {
    jobId: job.id ? String(job.id) : undefined,
    ...(deps.healthCheckOptions || {}),
  });

  await completeScheduledWebsiteCheck(
    website._id,
    leaseId || website.monitoringLeaseId,
    website.monitoringInterval,
    new Date()
  );

  return result;
}

export async function processMonitoringJob(job, deps = {}) {
  if (job.name === JOB_NAMES.DISPATCH_DUE_CHECKS) {
    const [websitesResult, advancedResult] = await Promise.all([
      dispatchDueWebsites({
        queue: deps.queue,
        jobOptions: deps.jobOptions,
      }),
      dispatchDueAdvancedMonitors({
        queue: deps.queue,
        jobOptions: deps.jobOptions,
      }),
    ]);

    return {
      ...websitesResult,
      advancedDispatchedCount: advancedResult.dispatchedCount,
      advancedDispatched: advancedResult.dispatched,
    };
  }

  if (job.name === JOB_NAMES.CHECK_WEBSITE) {
    return processWebsiteCheckJob(job, deps);
  }

  if (job.name === JOB_NAMES.CHECK_SSL_MONITOR) {
    return processSslMonitorJob(job, deps);
  }

  if (job.name === JOB_NAMES.CHECK_KEYWORD_MONITOR) {
    return processKeywordMonitorJob(job, deps);
  }

  if (job.name === JOB_NAMES.CHECK_API_MONITOR) {
    return processApiMonitorJob(job, deps);
  }

  throw new Error(`Unknown monitoring job type: ${job.name}`);
}
