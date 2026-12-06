import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { connectRedis, disconnectRedis } from './config/redis.js';
import { closeMonitoringQueue } from './modules/monitoring/queue/monitoring.queue.js';
import { closeNotificationQueue } from './modules/notifications/queue/notification.queue.js';
import { createApp } from './app.js';
import { logger } from './utils/logger.js';

const app = createApp();
let server = null;
let isShuttingDown = false;

async function startServer() {
  try {
    await connectDatabase();
  } catch (error) {
    logger.error('Startup', 'MongoDB unavailable during startup; health endpoint will report disconnected', error.message);
  }

  try {
    await connectRedis();
  } catch (error) {
    logger.error('Startup', 'Redis unavailable during startup; health endpoint will report disconnected', error.message);
  }

  server = app.listen(env.PORT, () => {
    logger.info('Server', `PulseWatch API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });
}

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info('Shutdown', `Received ${signal}. Starting graceful shutdown...`);

  const forceExitTimer = setTimeout(() => {
    logger.error('Shutdown', 'Graceful shutdown timed out; forcing exit');
    process.exit(1);
  }, 10000);
  forceExitTimer.unref();

  try {
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      logger.info('Server', 'HTTP server closed');
    }

    await Promise.allSettled([
      closeMonitoringQueue(),
      closeNotificationQueue(),
      disconnectDatabase(),
      disconnectRedis(),
    ]);
    logger.info('Shutdown', 'All connections closed. Exiting cleanly.');
    process.exit(0);
  } catch (error) {
    logger.error('Shutdown', 'Error during shutdown', error.message);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error('Process', 'Unhandled promise rejection', reason instanceof Error ? reason.message : String(reason));
});

startServer();
