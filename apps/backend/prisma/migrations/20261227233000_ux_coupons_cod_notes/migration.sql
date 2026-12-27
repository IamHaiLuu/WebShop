-- Additive migration for customer UX enhancements: coupons, order discount, and customer delivery notes

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'coupon_discount_type_enum') THEN
        CREATE TYPE "coupon_discount_type_enum" AS ENUM ('PERCENT', 'FIXED_USD');
    END IF;
END
$$;

ALTER TABLE "orders"
    ADD COLUMN IF NOT EXISTS "coupon_code" VARCHAR(40),
    ADD COLUMN IF NOT EXISTS "discount_amount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "customer_note" VARCHAR(500);

CREATE TABLE IF NOT EXISTS "coupons" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "description" VARCHAR(255) NOT NULL DEFAULT '',
    "discount_type" "coupon_discount_type_enum" NOT NULL,
    "discount_value" DECIMAL(12, 2) NOT NULL,
    "min_order_usd" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    "max_discount_usd" DECIMAL(12, 2),
    "usage_limit" INTEGER,
    "used_count" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "starts_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "coupons_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_coupons_discount_value_positive" CHECK ("discount_value" > 0),
    CONSTRAINT "chk_coupons_min_order_non_negative" CHECK ("min_order_usd" >= 0),
    CONSTRAINT "chk_coupons_used_count_non_negative" CHECK ("used_count" >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "coupons_code_key" ON "coupons"("code");
CREATE INDEX IF NOT EXISTS "coupons_is_active_expires_at_idx" ON "coupons"("is_active", "expires_at");
