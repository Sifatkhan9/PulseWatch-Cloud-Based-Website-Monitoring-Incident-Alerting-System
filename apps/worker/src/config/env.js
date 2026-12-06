import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootEnvPath = path.resolve(__dirname, '../../../../.env');

dotenv.config({ path: rootEnvPath });
dotenv.config();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    REDIS_HOST: z.string().min(1, 'REDIS_HOST is required'),
    REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
    REDIS_PASSWORD: z.string().optional().default(''),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).optional(),
    MONITORING_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).optional(),
    MONITORING_DISPATCH_INTERVAL: z.coerce.number().int().min(1000).default(15000),
    MONITORING_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    MONITORING_JOB_BACKOFF_MS: z.coerce.number().int().min(500).default(5000),
    NOTIFICATION_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
    NOTIFICATION_DISPATCH_INTERVAL: z.coerce.number().int().min(1000).default(10000),
    NOTIFICATION_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(4),
    NOTIFICATION_JOB_BACKOFF_MS: z.coerce.number().int().min(500).default(5000),
  })
  .transform((data) => {
    const concurrency = data.MONITORING_WORKER_CONCURRENCY ?? data.WORKER_CONCURRENCY ?? 5;
    return {
      ...data,
      WORKER_CONCURRENCY: concurrency,
      MONITORING_WORKER_CONCURRENCY: concurrency,
    };
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('[Worker] Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
