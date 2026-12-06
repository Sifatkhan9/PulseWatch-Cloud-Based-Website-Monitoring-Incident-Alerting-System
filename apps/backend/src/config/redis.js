import Redis from 'ioredis';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export const redisConnectionOptions = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  // Required by BullMQ so blocking commands do not fail after fixed retries
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
  lazyConnect: true,
  retryStrategy(times) {
    const delay = Math.min(times * 250, 3000);
    return delay;
  },
};

let redisClient = null;

export function getRedisClient() {
  if (!redisClient) {
    redisClient = new Redis(redisConnectionOptions);

    redisClient.on('connect', () => {
      logger.info('Redis', `Connected to ${env.REDIS_HOST}:${env.REDIS_PORT}`);
    });

    redisClient.on('ready', () => {
      logger.info('Redis', 'Client ready');
    });

    redisClient.on('error', (error) => {
      logger.error('Redis', 'Connection error', error.message);
    });

    redisClient.on('close', () => {
      logger.warn('Redis', 'Connection closed');
    });
  }

  return redisClient;
}

export async function connectRedis() {
  const client = getRedisClient();
  if (client.status === 'ready' || client.status === 'connecting') {
    return client;
  }

  await client.connect();
  await client.ping();
  return client;
}

export async function disconnectRedis() {
  if (!redisClient) return;
  try {
    if (redisClient.status !== 'end') {
      await redisClient.quit();
    }
    logger.info('Redis', 'Gracefully disconnected');
  } catch {
    redisClient.disconnect();
  } finally {
    redisClient = null;
  }
}

export async function checkRedisHealth() {
  if (!redisClient || redisClient.status !== 'ready') {
    return 'disconnected';
  }

  try {
    const response = await Promise.race([
      redisClient.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 2000)),
    ]);
    return response === 'PONG' ? 'connected' : 'disconnected';
  } catch {
    return 'disconnected';
  }
}
