import { Worker } from 'bullmq';
import { env } from '../config/env.js';
import { redisConnectionConfig } from '../config/redis.js';
import { releaseWebsiteLease } from '../../../backend/src/modules/monitoring/services/dispatcher.service.js';
import {
  getDefaultJobOptions,
  getDefaultNotificationJobOptions,
  JOB_NAMES,
  QUEUE_NAMES,
} from '../jobs/queues.js';
import { processMonitoringJob } from './website-health-check.processor.js';
import { processNotificationJob } from './email-notification.processor.js';

export function startMonitoringWorker({
  queue,
  connection = redisConnectionConfig,
  concurrency = env.MONITORING_WORKER_CONCURRENCY,
  healthCheckOptions = {},
  performHealthCheck,
} = {}) {
  const jobOptions = getDefaultJobOptions();

  const worker = new Worker(
    QUEUE_NAMES.WEBSITE_HEALTH_CHECKS,
    async (job) =>
      processMonitoringJob(job, {
        queue,
        jobOptions,
        healthCheckOptions,
        performHealthCheck,
      }),
    {
      connection,
      concurrency,
      lockDuration: 60000,
      stalledInterval: 30000,
      maxStalledCount: 2,
    }
  );

  worker.on('ready', () => {
    console.log(
      `[${new Date().toISOString()}] [INFO] [Worker:BullMQ] Listening on queue "${QUEUE_NAMES.WEBSITE_HEALTH_CHECKS}" (concurrency: ${concurrency})`
    );
  });

  worker.on('completed', (job, result) => {
    if (job.name === JOB_NAMES.DISPATCH_DUE_CHECKS) {
      if (result?.dispatchedCount > 0) {
        console.log(
          `[${new Date().toISOString()}] [INFO] [Worker:Dispatcher] Dispatched ${result.dispatchedCount} due website check(s)`
        );
      }
      return;
    }

    if (result?.skipped) {
      console.log(
        `[${new Date().toISOString()}] [INFO] [Worker:Job] Skipped job ${job.id} (${result.reason})`
      );
      return;
    }

    console.log(
      `[${new Date().toISOString()}] [INFO] [Worker:Job] Completed ${job.id} -> status=${result?.status} http=${result?.statusCode ?? 'N/A'} latency=${result?.responseTime ?? 0}ms`
    );
  });

  worker.on('failed', async (job, error) => {
    const attemptsMade = job?.attemptsMade ?? 0;
    const maxAttempts = job?.opts?.attempts ?? env.MONITORING_JOB_ATTEMPTS;

    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker:Job] Job ${job?.id ?? 'unknown'} (${job?.name ?? 'unknown'}) failed (attempt ${attemptsMade}/${maxAttempts}): ${error?.message}`
    );

    // Release lease once all retries are exhausted so the website can be rescheduled cleanly
    if (
      job?.name === JOB_NAMES.CHECK_WEBSITE &&
      job.data?.websiteId &&
      attemptsMade >= maxAttempts
    ) {
      try {
        await releaseWebsiteLease(job.data.websiteId, job.data.leaseId || null);
      } catch (releaseErr) {
        console.error(
          `[${new Date().toISOString()}] [ERROR] [Worker:Job] Failed to release lease for ${job.data.websiteId}: ${releaseErr.message}`
        );
      }
    }
  });

  worker.on('stalled', (jobId) => {
    console.warn(
      `[${new Date().toISOString()}] [WARN] [Worker:BullMQ] Job ${jobId} stalled and will be recovered`
    );
  });

  worker.on('error', (error) => {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker:BullMQ] Worker error: ${error.message}`
    );
  });

  return worker;
}

export function startNotificationWorker({
  queue,
  connection = redisConnectionConfig,
  concurrency = env.NOTIFICATION_WORKER_CONCURRENCY,
  emailOptions = {},
  frontendUrl,
} = {}) {
  const jobOptions = getDefaultNotificationJobOptions();

  const worker = new Worker(
    QUEUE_NAMES.EMAIL_NOTIFICATIONS,
    async (job) =>
      processNotificationJob(job, {
        queue,
        jobOptions,
        emailOptions,
        frontendUrl,
      }),
    {
      connection,
      concurrency,
      lockDuration: 30000,
      stalledInterval: 30000,
      maxStalledCount: 2,
    }
  );

  worker.on('ready', () => {
    console.log(
      `[${new Date().toISOString()}] [INFO] [Worker:Email] Listening on queue "${QUEUE_NAMES.EMAIL_NOTIFICATIONS}" (concurrency: ${concurrency})`
    );
  });

  worker.on('completed', (job, result) => {
    if (job.name === JOB_NAMES.DISPATCH_OUTBOX) {
      if (result?.publishedCount > 0) {
        console.log(
          `[${new Date().toISOString()}] [INFO] [Worker:Outbox] Published ${result.publishedCount} pending notification(s)`
        );
      }
      return;
    }

    if (result?.sent) {
      console.log(
        `[${new Date().toISOString()}] [INFO] [Worker:Email] Delivered ${job.id} via ${result.provider} (messageId=${result.providerMessageId ?? 'N/A'})`
      );
    }
  });

  worker.on('failed', (job, error) => {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker:Email] Job ${job?.id ?? 'unknown'} failed: ${error?.message}`
    );
  });

  worker.on('error', (error) => {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker:Email] Worker error: ${error.message}`
    );
  });

  return worker;
}
