import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1).default('mongodb://localhost:27017/incidentflow'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1_000),
  OUTBOX_BATCH_SIZE: z.coerce.number().int().positive().default(50),
  OUTBOX_LOCK_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  OUTBOX_MAX_ATTEMPTS: z.coerce.number().int().positive().default(10),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32)
    .default('development-only-access-secret-change-me'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  INVITATION_TTL_HOURS: z.coerce.number().int().positive().default(72),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default('IncidentFlow <no-reply@incidentflow.local>'),
  WEB_APP_URL: z.string().url().default('http://localhost:5173'),
  /** When set, /metrics requires this bearer token. Otherwise assume internal ingress. */
  METRICS_TOKEN: z.string().min(1).optional(),
});

export const env = envSchema.parse(process.env);

/**
 * Fail-closed production guards, exported for tests. Invitation and
 * password-reset URLs are credentials: the logging mail adapter must never
 * run where those logs are production logs.
 */
export function assertProductionSafety(candidate: {
  NODE_ENV: string;
  JWT_ACCESS_SECRET: string;
  MAIL_TRANSPORT: 'log' | 'smtp';
  SMTP_URL?: string;
}): void {
  if (candidate.NODE_ENV !== 'production') {
    if (candidate.MAIL_TRANSPORT === 'smtp' && !candidate.SMTP_URL) {
      throw new Error('MAIL_TRANSPORT=smtp requires SMTP_URL.');
    }
    return;
  }

  if (candidate.JWT_ACCESS_SECRET.includes('development-only')) {
    throw new Error('JWT_ACCESS_SECRET must be set to a strong secret in production.');
  }
  if (candidate.MAIL_TRANSPORT !== 'smtp') {
    throw new Error(
      'MAIL_TRANSPORT must be "smtp" in production: the logging adapter writes ' +
        'invitation and password-reset URLs (credentials) to the logs.',
    );
  }
  if (!candidate.SMTP_URL) {
    throw new Error('SMTP_URL must be configured in production.');
  }
}

assertProductionSafety(env);
