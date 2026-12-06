import { env } from './config/env.js';
import { connectWorkerDatabase, disconnectWorkerDatabase } from './config/database.js';
import { createRedisClient } from './config/redis.js';
import {
  createMonitoringQueue,
  createNotificationQueue,
  ensureDueCheckScheduler,
  ensureNotificationOutboxScheduler,
  JOB_NAMES,
  QUEUE_NAMES,
} from './jobs/queues.js';
import { startMonitoringWorker, startNotificationWorker } from './processors/index.js';

const redisClient = createRedisClient();
let monitoringQueue = null;
let monitoringWorker = null;
let notificationQueue = null;
let notificationWorker = null;
let isShuttingDown = false;

async function startWorker() {
  console.log(
    `[${new Date().toISOString()}] [INFO] [Worker] Starting PulseWatch Background Workers (${env.NODE_ENV})...`
  );
  console.log(
    `[${new Date().toISOString()}] [INFO] [Worker] Monitoring(concurrency=${env.MONITORING_WORKER_CONCURRENCY}, dispatch=${env.MONITORING_DISPATCH_INTERVAL}ms) | Email(concurrency=${env.NOTIFICATION_WORKER_CONCURRENCY}, outbox=${env.NOTIFICATION_DISPATCH_INTERVAL}ms)`
  );

  try {
    await connectWorkerDatabase();
  } catch (error) {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker] Failed to connect to MongoDB: ${error.message}`
    );
    process.exit(1);
  }

  try {
    await redisClient.connect();
    const pong = await redisClient.ping();
    console.log(`[${new Date().toISOString()}] [INFO] [Worker] Redis health check passed (${pong})`);
  } catch (error) {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker] Failed to connect to Redis: ${error.message}`
    );
    await disconnectWorkerDatabase();
    process.exit(1);
  }

  // 1. Website Health Check Queue & Worker
  monitoringQueue = createMonitoringQueue();
  await ensureDueCheckScheduler(monitoringQueue, env.MONITORING_DISPATCH_INTERVAL);
  monitoringWorker = startMonitoringWorker({
    queue: monitoringQueue,
    concurrency: env.MONITORING_WORKER_CONCURRENCY,
  });

  // 2. Email Notification Queue, Outbox Scheduler & Dedicated Worker
  notificationQueue = createNotificationQueue();
  await ensureNotificationOutboxScheduler(notificationQueue, env.NOTIFICATION_DISPATCH_INTERVAL);
  notificationWorker = startNotificationWorker({
    queue: notificationQueue,
    concurrency: env.NOTIFICATION_WORKER_CONCURRENCY,
  });

  // Trigger initial dispatch ticks on startup
  await Promise.all([
    monitoringQueue.add(
      JOB_NAMES.DISPATCH_DUE_CHECKS,
      { source: 'startup' },
      { attempts: 1, removeOnComplete: { count: 20 } }
    ),
    notificationQueue.add(
      JOB_NAMES.DISPATCH_OUTBOX,
      { source: 'startup' },
      { attempts: 1, removeOnComplete: { count: 20 } }
    ),
  ]);

  console.log(
    `[${new Date().toISOString()}] [INFO] [Worker] Queues "${QUEUE_NAMES.WEBSITE_HEALTH_CHECKS}" and "${QUEUE_NAMES.EMAIL_NOTIFICATIONS}" active.`
  );
}

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  console.log(
    `[${new Date().toISOString()}] [INFO] [Worker] Received ${signal}. Starting graceful shutdown...`
  );

  const forceExitTimer = setTimeout(() => {
    console.error(`[${new Date().toISOString()}] [ERROR] [Worker] Shutdown timed out; forcing exit`);
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    await Promise.allSettled([
      monitoringWorker ? monitoringWorker.close() : Promise.resolve(),
      notificationWorker ? notificationWorker.close() : Promise.resolve(),
    ]);

    await Promise.allSettled([
      monitoringQueue ? monitoringQueue.close() : Promise.resolve(),
      notificationQueue ? notificationQueue.close() : Promise.resolve(),
    ]);

    await disconnectWorkerDatabase();

    if (redisClient.status !== 'end') {
      await redisClient.quit();
    }

    console.log(`[${new Date().toISOString()}] [INFO] [Worker] Gracefully shut down.`);
    process.exit(0);
  } catch (error) {
    console.error(
      `[${new Date().toISOString()}] [ERROR] [Worker] Error during shutdown: ${error.message}`
    );
    redisClient.disconnect();
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  console.error(
    `[${new Date().toISOString()}] [ERROR] [Worker] Unhandled rejection:`,
    reason instanceof Error ? reason.message : String(reason)
  );
});

startWorker();
