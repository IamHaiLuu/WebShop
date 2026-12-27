import { z } from 'zod';
import { PaymentProviderCode } from '@webshop/contracts';

const booleanFromEnv = z.union([z.boolean(), z.string()]).transform((val) => {
    if (typeof val === 'boolean') return val;
    return ['true', '1', 'yes', 'on'].includes(val.trim().toLowerCase());
});

const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_NAME: z.string().default('Julie WebShop'),
    APP_PUBLIC_URL: z.string().default('http://localhost:8080'),
    BACKEND_PORT: z.coerce.number().int().positive().default(4000),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    REDIS_URL: z.string().default('redis://127.0.0.1:6380/0'),

    SESSION_COOKIE_NAME: z.string().default('webshop.sid'),
    SESSION_SECRET: z.string().min(16).default('dev-only-session-secret-change-in-prod-0123456789'),
    CSRF_SECRET: z.string().min(16).default('dev-only-csrf-secret-change-in-prod-0123456789'),
    SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(86400),
    SESSION_REMEMBER_TTL_SECONDS: z.coerce.number().int().positive().default(604800),
    COOKIE_SECURE: booleanFromEnv.default(false),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),

    S3_ENDPOINT: z.string().default('http://127.0.0.1:3900'),
    S3_REGION: z.string().default('garage'),
    S3_FORCE_PATH_STYLE: booleanFromEnv.default(true),
    S3_ACCESS_KEY: z.string().default('GK313233343536373839306162'),
    S3_SECRET_KEY: z
        .string()
        .default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),
    S3_BUCKET_PRODUCTS: z.string().default('product-images'),
    S3_BUCKET_CATEGORIES: z.string().default('category-images'),
    S3_BUCKET_AVATARS: z.string().default('user-avatars'),
    S3_BUCKET_DOCUMENTS: z.string().default('documents'),
    GARAGE_ADMIN_ENDPOINT: z.string().optional(),
    GARAGE_ADMIN_TOKEN: z.string().optional(),

    IMAGE_MAX_UPLOAD_BYTES: z.coerce
        .number()
        .int()
        .positive()
        .default(10 * 1024 * 1024),
    IMAGE_MAX_PIXELS: z.coerce.number().int().positive().default(25_000_000),
    IMAGE_KEEP_ORIGINAL: booleanFromEnv.default(false),
    IMAGE_THUMB_MAX_SIZE: z.coerce.number().int().positive().default(400),
    IMAGE_THUMB_QUALITY: z.coerce.number().int().min(40).max(100).default(80),
    IMAGE_DETAIL_MAX_SIZE: z.coerce.number().int().positive().default(1600),
    IMAGE_DETAIL_QUALITY: z.coerce.number().int().min(40).max(100).default(83),
    IMAGE_AVATAR_MAX_SIZE: z.coerce.number().int().positive().default(512),
    IMAGE_AVATAR_QUALITY: z.coerce.number().int().min(40).max(100).default(82),

    ORDER_RESERVATION_TTL_MINUTES: z.coerce.number().int().positive().default(15),
    DEFAULT_CURRENCY: z.string().default('USD'),

    PAYMENT_DEFAULT_PROVIDER: z.nativeEnum(PaymentProviderCode).default(PaymentProviderCode.MOCK),
    PAYMENT_MOCK_ENABLED: booleanFromEnv.default(true),

    VNPAY_ENABLED: booleanFromEnv.default(false),
    VNPAY_TMN_CODE: z.string().optional().default(''),
    VNPAY_HASH_SECRET: z.string().optional().default(''),
    VNPAY_URL: z.string().default('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html'),
    VNPAY_RETURN_URL: z.string().default('http://localhost:8080/api/v1/payments/vnpay/return'),
    VNPAY_IPN_URL: z.string().default('http://localhost:8080/api/v1/payments/vnpay/ipn'),
    VNPAY_EXCHANGE_RATE_USD_TO_VND: z.coerce.number().positive().default(25000),

    GOOGLE_OAUTH_ENABLED: booleanFromEnv.default(false),
    GOOGLE_CLIENT_ID: z.string().optional().default(''),
    GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
    GOOGLE_CALLBACK_URL: z.string().default('http://localhost:8080/api/v1/auth/google/callback'),

    SMTP_ENABLED: booleanFromEnv.default(false),
    SMTP_HOST: z.string().default('smtp.gmail.com'),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_SECURE: booleanFromEnv.default(false),
    SMTP_USER: z.string().optional().default(''),
    SMTP_PASSWORD: z.string().optional().default(''),
    SMTP_FROM: z.string().default('Julie Store <no-reply@localhost>'),
});

export type AppEnvConfig = z.infer<typeof envSchema>;

let cachedEnv: AppEnvConfig | null = null;

export function loadAppEnv(): AppEnvConfig {
    if (cachedEnv) {
        return cachedEnv;
    }
    const sourceEnv: Record<string, unknown> = {
        ...process.env,
        ...(process.env.NODE_ENV === 'test' && !process.env.DATABASE_URL
            ? { DATABASE_URL: 'postgresql://test:test@127.0.0.1:5433/webshop_v2_test' }
            : {}),
    };
    const parsed = envSchema.safeParse(sourceEnv);
    if (!parsed.success) {
        const formatted = parsed.error.issues
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join('; ');
        throw new Error(`Invalid environment configuration: ${formatted}`);
    }
    const cfg = parsed.data;
    // Guardrail: never allow Mock payment in public production unless explicitly running local demo mode
    if (
        cfg.NODE_ENV === 'production' &&
        cfg.APP_PUBLIC_URL.startsWith('https://') &&
        cfg.PAYMENT_MOCK_ENABLED
    ) {
        // Allow override only on localhost; block on public HTTPS domain
        const isLocal =
            cfg.APP_PUBLIC_URL.includes('localhost') || cfg.APP_PUBLIC_URL.includes('127.0.0.1');
        if (!isLocal) {
            cfg.PAYMENT_MOCK_ENABLED = false;
            if (cfg.PAYMENT_DEFAULT_PROVIDER === PaymentProviderCode.MOCK) {
                cfg.PAYMENT_DEFAULT_PROVIDER = PaymentProviderCode.VNPAY;
            }
        }
    }
    cachedEnv = cfg;
    return cfg;
}

export function resetCachedEnvForTests(): void {
    cachedEnv = null;
}
