import { z } from 'zod';

// PEM keys may be written on one line in .env with literal \n escapes.
const pem = (label: string) =>
  z
    .string()
    .transform((v) => v.replaceAll('\\n', '\n').trim())
    .refine(
      (v) => v.startsWith(`-----BEGIN ${label}-----`),
      `must be a PEM ${label.toLowerCase()}`,
    );

const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    WEB_ORIGIN: z.url(),
    JWT_PRIVATE_KEY: pem('PRIVATE KEY'),
    JWT_PUBLIC_KEY: pem('PUBLIC KEY'),
    JWT_ISSUER: z.string().min(1),
    JWT_AUDIENCE: z.string().min(1),
    /** 32 random bytes, base64: encrypts TOTP secrets at rest. */
    TOTP_ENCRYPTION_KEY: z
      .base64()
      .transform((v) => Buffer.from(v, 'base64'))
      .refine((key) => key.length === 32, 'must be 32 bytes, base64-encoded'),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }).default('smtp://localhost:1025'),
    MAIL_FROM: z.string().min(3).default('T&P Portal <no-reply@localhost>'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** Cloudflare Turnstile secret; the default is Cloudflare's always-pass test key. */
    TURNSTILE_SECRET: z.string().min(1).default(TURNSTILE_TEST_SECRET),
    /** Where demo requests from the website are sent. */
    SALES_NOTIFY_EMAIL: z.email().default('sales@example.test'),
    /** S3-compatible storage. Leave the endpoint unset for AWS itself. */
    S3_ENDPOINT: z.url().optional(),
    S3_REGION: z.string().min(1).default('us-east-1'),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    /** Bucket in the path instead of the host name. Defaults to on when S3_ENDPOINT is set. */
    S3_FORCE_PATH_STYLE: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    /** Razorpay (test mode for now). Unset: billing is off and every webhook is refused. */
    RAZORPAY_KEY_ID: z.string().min(1).optional(),
    RAZORPAY_KEY_SECRET: z.string().min(1).optional(),
    RAZORPAY_WEBHOOK_SECRET: z.string().min(16).optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      for (const key of [
        'RAZORPAY_KEY_ID',
        'RAZORPAY_KEY_SECRET',
        'RAZORPAY_WEBHOOK_SECRET',
      ] as const) {
        if (!env[key])
          ctx.addIssue({ code: 'custom', path: [key], message: 'required in production' });
      }
    }
    if (env.NODE_ENV === 'production' && env.TURNSTILE_SECRET === TURNSTILE_TEST_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['TURNSTILE_SECRET'],
        message: 'the test key passes every request; set the real secret in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    console.error(`Invalid environment configuration:\n${problems.join('\n')}`);
    process.exit(1);
  }
  return parsed.data;
}
