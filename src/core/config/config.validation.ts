import * as Joi from 'joi';

export const configValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('development'),
  PORT: Joi.number().default(3000),
  API_VERSION: Joi.string().default('v1'),
  APP_REVISION: Joi.string()
    .empty('')
    .pattern(/^[a-f0-9]{40}$/)
    .optional(),
  DATABASE_URL: Joi.string().required(),
  JWT_ACCESS_SECRET: Joi.string()
    .when('NODE_ENV', {
      not: Joi.valid('development', 'test'),
      then: Joi.string().min(32),
    })
    .required(),
  OTP_HASH_SECRET: Joi.string()
    .empty('')
    .when('NODE_ENV', { is: 'production', then: Joi.string().min(32) })
    .optional(),
  JWT_REFRESH_SECRET: Joi.string()
    .when('NODE_ENV', {
      not: Joi.valid('development', 'test'),
      then: Joi.string().min(32).invalid(Joi.ref('JWT_ACCESS_SECRET')),
    })
    .required(),
  JWT_ACCESS_EXPIRATION: Joi.string()
    .pattern(/^[1-9]\d{0,5}[smhd]$/)
    .custom((value: string, helpers) => {
      const amount = Number(value.slice(0, -1));
      const seconds =
        amount *
        ({ s: 1, m: 60, h: 3600, d: 86400 }[value.slice(-1)] ?? Infinity);
      return seconds <= 3600 ? value : helpers.error('any.invalid');
    })
    .default('15m'),
  JWT_REFRESH_EXPIRATION: Joi.string()
    .pattern(/^[1-9]\d{0,5}[smhd]$/)
    .default('7d'),
  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().default(6379),
  REDIS_PASSWORD: Joi.string().allow('', null).optional(),
  AI_WS_URL: Joi.string()
    .empty('')
    .uri({ scheme: ['ws', 'wss'] })
    .optional(),
  AI_CONNECT_TIMEOUT_MS: Joi.number().integer().min(100).default(10000),
  AI_IDLE_TIMEOUT_MS: Joi.number().integer().min(100).default(30000),
  AI_MAX_DURATION_MS: Joi.number().integer().min(100).default(120000),
  CHAT_TURN_LEASE_MS: Joi.number().integer().min(3000).default(600000),
  // AI-Service REST (journey, chat history); server-side only.
  AI_HTTP_URL: Joi.string()
    .empty('')
    .uri({ scheme: ['http', 'https'] })
    .optional(),
  AI_HTTP_TIMEOUT_MS: Joi.number().integer().min(100).default(10000),
  // ETL-Service REST (knowledge CMS); server-side only.
  ETL_HTTP_URL: Joi.string()
    .empty('')
    .uri({ scheme: ['http', 'https'] })
    .optional(),
  INTERNAL_API_KEY: Joi.string()
    .empty('')
    .when('AI_HTTP_URL', {
      is: Joi.exist(),
      then: Joi.when('NODE_ENV', {
        is: Joi.valid('staging', 'production'),
        then: Joi.required(),
      }),
    })
    .when('AI_WS_URL', {
      is: Joi.exist(),
      then: Joi.when('NODE_ENV', {
        is: Joi.valid('staging', 'production'),
        then: Joi.required(),
      }),
    }),
  ETL_INTERNAL_API_KEY: Joi.string()
    .empty('')
    .when('ETL_HTTP_URL', {
      is: Joi.exist(),
      then: Joi.when('NODE_ENV', {
        is: Joi.valid('staging', 'production'),
        then: Joi.required(),
      }),
    }),
  MAIL_FROM: Joi.string().email().empty('').optional(),
  SENDGRID_API_KEY: Joi.string().empty('').optional(),
  // Local-dev opt-in only: reveal missing account on forgot-password OTP requests.
  // Never enable in staging/production or when exposing localhost via a public tunnel.
  RECOVERY_REVEAL_MISSING_ACCOUNT: Joi.boolean().default(false),
  CORS_ORIGINS: Joi.string().empty('').optional(),
  TRUST_PROXY_HOPS: Joi.number().integer().min(0).default(0),
  LOGIN_MAX_CONCURRENT: Joi.number().integer().min(1).default(20),
  LOGIN_QUEUE_MAX_WAIT_MS: Joi.number().integer().min(1).default(1500),
  LOGIN_SLOT_LEASE_MS: Joi.number().integer().min(1000).default(30000),
  LOGIN_QUEUE_POLL_INTERVAL_MS: Joi.number().integer().min(10).default(50),
  ANSWER_V2_LOCK_TTL_MS: Joi.number().integer().min(1000).default(5000),
  ANSWER_V2_LOCK_WAIT_MS: Joi.number().integer().min(1).default(800),
  ANSWER_V2_LOCK_POLL_MS: Joi.number().integer().min(10).default(40),
  REGISTER_LOCK_TTL_MS: Joi.number().integer().min(1000).default(5000),
  REGISTER_LOCK_WAIT_MS: Joi.number().integer().min(1).default(500),
  REGISTER_LOCK_POLL_MS: Joi.number().integer().min(10).default(40),
  LOG_LEVEL: Joi.string()
    .valid('error', 'warn', 'info', 'debug')
    .default('info'),
});
