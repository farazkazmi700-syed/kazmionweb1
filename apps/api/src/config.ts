import { z } from 'zod'

const loopback = new Set(['localhost', '127.0.0.1', '[::1]'])
const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    PUBLIC_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .transform((value) => new URL(value)),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    REDIS_URL: z.url({ protocol: /^rediss?$/ }),
    JWT_SECRET: z.string().min(32),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }),
    MAIL_FROM: z.string().min(1),
    DEMO_EMAIL: z.email().optional(),
    DEMO_PASSWORD: z.string().min(12).max(128).optional(),
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    GOOGLE_CLIENT_SECRET: z.string().min(1).optional(),
    ETSY_KEYSTRING: z.string().min(1).optional(),
    ETSY_SHARED_SECRET: z.string().min(1).optional(),
    ETSY_TOKEN_KEY: z
      .string()
      .regex(/^[a-fA-F0-9]{64}$/)
      .optional(),
    ETSY_TEST_ORIGIN: z.url({ protocol: /^https?$/ }).optional(),
    GOOGLE_MOCK_ISSUER: z.url({ protocol: /^https?$/ }).optional(),
  })
  .superRefine((values, context) => {
    const issue = (field: string) =>
      context.addIssue({
        code: 'custom',
        path: [field],
        message: 'Invalid configuration',
      })
    if (values.PUBLIC_ORIGIN.href !== values.PUBLIC_ORIGIN.origin + '/')
      issue('PUBLIC_ORIGIN')
    if (
      values.PUBLIC_ORIGIN.protocol !== 'https:' &&
      !loopback.has(values.PUBLIC_ORIGIN.hostname)
    )
      issue('PUBLIC_ORIGIN')
    if (
      Boolean(values.GOOGLE_CLIENT_ID) !== Boolean(values.GOOGLE_CLIENT_SECRET)
    )
      issue('GOOGLE_CLIENT_ID')
    if (Boolean(values.DEMO_EMAIL) !== Boolean(values.DEMO_PASSWORD))
      issue('DEMO_EMAIL')
    const etsy = [
      values.ETSY_KEYSTRING,
      values.ETSY_SHARED_SECRET,
      values.ETSY_TOKEN_KEY,
    ]
    if (etsy.some(Boolean) && !etsy.every(Boolean)) issue('ETSY_TOKEN_KEY')
    if (
      values.ETSY_TEST_ORIGIN &&
      (values.NODE_ENV !== 'test' ||
        !loopback.has(new URL(values.ETSY_TEST_ORIGIN).hostname) ||
        new URL(values.ETSY_TEST_ORIGIN).origin + '/' !==
          new URL(values.ETSY_TEST_ORIGIN).href)
    )
      issue('ETSY_TEST_ORIGIN')
    if (values.NODE_ENV === 'production') {
      if (values.PUBLIC_ORIGIN.protocol !== 'https:') issue('PUBLIC_ORIGIN')
      if (values.JWT_SECRET.startsWith('development-')) issue('JWT_SECRET')
      if (values.DEMO_EMAIL) issue('DEMO_EMAIL')
    }
    if (
      values.GOOGLE_MOCK_ISSUER &&
      (values.NODE_ENV === 'production' ||
        !loopback.has(new URL(values.GOOGLE_MOCK_ISSUER).hostname))
    )
      issue('GOOGLE_MOCK_ISSUER')
  })

export type Config = z.infer<typeof schema>
export const CONFIG = Symbol('config')

export function readConfig(
  environment: NodeJS.ProcessEnv = process.env,
): Config {
  const parsed = schema.safeParse(environment)
  if (!parsed.success)
    throw new Error(
      'Invalid configuration: ' +
        [
          ...new Set(parsed.error.issues.map((issue) => issue.path.join('.'))),
        ].join(', '),
    )
  return parsed.data
}
