import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootEnvPath = path.resolve(__dirname, '../../../../.env');

dotenv.config({ path: rootEnvPath });
dotenv.config();

const booleanFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    return val.toLowerCase() === 'true';
  });

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    FRONTEND_URL: z.string().url().optional(),
    CLIENT_URL: z.string().url().optional(),
    MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
    REDIS_HOST: z.string().min(1, 'REDIS_HOST is required'),
    REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6379),
    REDIS_PASSWORD: z.string().optional().default(''),
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z
      .string()
      .min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    ACCESS_TOKEN_TTL: z.string().min(2).default('15m'),
    REFRESH_TOKEN_TTL: z.string().min(2).default('7d'),
    COOKIE_SECURE: booleanFromEnv.optional(),
    COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
    MONITORING_DISPATCH_INTERVAL: z.coerce.number().int().min(1000).default(15000),
    MONITORING_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(3),
    MONITORING_JOB_BACKOFF_MS: z.coerce.number().int().min(500).default(5000),
    INCIDENT_FAILURE_THRESHOLD: z.coerce.number().int().min(1).max(20).default(2),
    INCIDENT_RECOVERY_THRESHOLD: z.coerce.number().int().min(1).max(20).default(2),
    EMAIL_PROVIDER: z.enum(['resend', 'smtp']).default('resend'),
    RESEND_API_KEY: z.string().optional().default(''),
    EMAIL_FROM: z.string().email().default('alerts@pulsewatch.local'),
    EMAIL_FROM_NAME: z.string().min(1).max(100).default('PulseWatch'),
    SMTP_HOST: z.string().optional().default(''),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().optional().default(''),
    SMTP_PASSWORD: z.string().optional().default(''),
    SMTP_SECURE: booleanFromEnv.optional().default(false),
    NOTIFICATION_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
    NOTIFICATION_DISPATCH_INTERVAL: z.coerce.number().int().min(1000).default(10000),
    NOTIFICATION_JOB_ATTEMPTS: z.coerce.number().int().min(1).max(10).default(4),
    NOTIFICATION_JOB_BACKOFF_MS: z.coerce.number().int().min(500).default(5000),
    MONITORING_ENCRYPTION_KEY: z.string().optional().default(''),
    NOTIFICATION_COOLDOWN_MS: z.coerce.number().int().min(0).default(3600000),
  })
  .superRefine((data, ctx) => {
    if (data.JWT_ACCESS_SECRET === data.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must be distinct from JWT_ACCESS_SECRET',
      });
    }
  })
  .transform((data) => {
    const frontendUrl = data.FRONTEND_URL || data.CLIENT_URL || 'http://localhost:5173';
    const cookieSecure =
      data.COOKIE_SECURE !== undefined ? data.COOKIE_SECURE : data.NODE_ENV === 'production';

    return {
      ...data,
      FRONTEND_URL: frontendUrl,
      CLIENT_URL: frontendUrl,
      COOKIE_SECURE: data.NODE_ENV === 'production' ? true : cookieSecure,
    };
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('[Backend] Invalid environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  }
  process.exit(1);
}

export const env = Object.freeze(parsed.data);
