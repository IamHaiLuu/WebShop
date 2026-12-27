-- Additive migration for customer address book & verified product reviews
CREATE TABLE IF NOT EXISTS "user_addresses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" INTEGER NOT NULL,
    "label" VARCHAR(60) NOT NULL DEFAULT 'Nhà riêng',
    "recipient_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(30) NOT NULL DEFAULT '',
    "address" VARCHAR(255) NOT NULL,
    "country" VARCHAR(80) NOT NULL DEFAULT 'Vietnam',
    "postal_code" VARCHAR(30) NOT NULL DEFAULT '',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_addresses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "user_addresses_user_id_is_default_idx"
    ON "user_addresses"("user_id", "is_default");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'user_addresses_user_id_fkey'
    ) THEN
        ALTER TABLE "user_addresses"
            ADD CONSTRAINT "user_addresses_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "product_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "product_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" VARCHAR(2000) NOT NULL,
    "verified_purchase" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_reviews_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "product_reviews_product_id_user_id_key"
    ON "product_reviews"("product_id", "user_id");

CREATE INDEX IF NOT EXISTS "product_reviews_product_id_created_at_idx"
    ON "product_reviews"("product_id", "created_at");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'product_reviews_product_id_fkey'
    ) THEN
        ALTER TABLE "product_reviews"
            ADD CONSTRAINT "product_reviews_product_id_fkey"
            FOREIGN KEY ("product_id") REFERENCES "products"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'product_reviews_user_id_fkey'
    ) THEN
        ALTER TABLE "product_reviews"
            ADD CONSTRAINT "product_reviews_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id")
            ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
