import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

function numericEnv(defaultValue: string, min: number, max: number) {
  return z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z
      .string()
      .default(defaultValue)
      .transform(Number)
      .pipe(z.number().finite().min(min).max(max))
  );
}

const envSchema = z
  .object({
    PORT: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().default('4000').transform(Number).pipe(z.number().int().positive())
    ),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    CORS_ORIGIN: z.string().default('http://localhost:3000'),
    FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
    FIREBASE_PROJECT_ID: z.string().optional(),
    FIREBASE_STORAGE_BUCKET: z.string().optional(),
    ADMIN_EMAIL: z.string().optional(),
    FLW_PUBLIC_KEY: z.string().optional(),
    FLW_SECRET_KEY: z.string().optional(),
    FLW_WEBHOOK_SECRET: z.string().optional(),
    WEB_URL: z.string().default('http://localhost:3000'),
    API_URL: z.string().default('http://localhost:4000/api/v1'),
    DIDIT_API_KEY: z.string().optional(),
    DIDIT_WORKFLOW_ID: z.string().optional(),
    DIDIT_WEBHOOK_SECRET: z.string().optional(),
    RESEND_API_KEY: z.string().optional(),
    SENTRY_DSN: z.string().optional(),
    ZEPTOMAIL_API_KEY: z.string().optional(),
    ZEPTOMAIL_URL: z.string().default('https://api.zeptomail.com/v1.1/email'),
    ZEPTOMAIL_FROM_EMAIL: z.string().default('hello@playcheckmate.app'),
    ZEPTOMAIL_FROM_NAME: z.string().default('Play CheckMate Africa'),
    EMAIL_PROVIDER: z.enum(['resend', 'zeptomail']).default('resend'),
    STOCKFISH_PATH: z.string().optional(),
    REDIS_URL: z.string().optional(),
    CROWN_PURCHASE_FEE_PERCENT: numericEnv('2', 0, 100),
    WITHDRAWAL_FEE_PERCENT: numericEnv('8', 0, 100),
    TOURNAMENT_PLATFORM_FEE_PERCENT: numericEnv('5', 0, 100),
    MAX_ORGANIZER_CUT_PERCENT: numericEnv('15', 0, 100),
  })
  .refine(
    (data) => data.TOURNAMENT_PLATFORM_FEE_PERCENT + data.MAX_ORGANIZER_CUT_PERCENT <= 100,
    'TOURNAMENT_PLATFORM_FEE_PERCENT + MAX_ORGANIZER_CUT_PERCENT must not exceed 100'
  );

const _env = envSchema.safeParse(process.env);

if (!_env.success) {
  console.error('❌ Invalid environment variables:', _env.error.format());
  process.exit(1);
}

export const env = _env.data;
