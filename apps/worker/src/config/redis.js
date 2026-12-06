import Redis from 'ioredis';
import { env } from './env.js';

export const redisConnectionConfig = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  // Required by BullMQ workers for blocking Redis operations
  maxRetriesPerRequest: null,
  enableReadyCheck: true,
  lazyConnect: true,
  retryStrategy(times) {
    return Math.min(times * 250, 3000);
  },
};

export function createRedisClient() {
  const client = new Redis(redisConnectionConfig);

  client.on('connect', () => {
    console.log(`[${new Date().toISOString()}] [INFO] [Worker:Redis] Connected to ${env.REDIS_HOST}:${env.REDIS_PORT}`);
  });

  client.on('ready', () => {
    console.log(`[${new Date().toISOString()}] [INFO] [Worker:Redis] Redis client ready`);
  });

  client.on('error', (error) => {
    console.error(`[${new Date().toISOString()}] [ERROR] [Worker:Redis] Connection error: ${error.message}`);
  });

  client.on('close', () => {
    console.warn(`[${new Date().toISOString()}] [WARN] [Worker:Redis] Connection closed`);
  });

  return client;
}
