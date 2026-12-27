-- Additive migration for Admin No-Code App Settings, Order Support Notes/Tracking, and Contact Ticket Workflow
ALTER TABLE "orders"
    ADD COLUMN IF NOT EXISTS "tracking_code" VARCHAR(100),
    ADD COLUMN IF NOT EXISTS "internal_note" VARCHAR(1000);

ALTER TABLE "contact_messages"
    ADD COLUMN IF NOT EXISTS "status" VARCHAR(20) NOT NULL DEFAULT 'NEW',
    ADD COLUMN IF NOT EXISTS "staff_note" VARCHAR(1000),
    ADD COLUMN IF NOT EXISTS "handled_by_user_id" INTEGER,
    ADD COLUMN IF NOT EXISTS "handled_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "contact_messages_status_created_at_idx"
    ON "contact_messages"("status", "created_at");

CREATE TABLE IF NOT EXISTS "app_settings" (
    "key" VARCHAR(80) NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_user_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "app_settings_pkey" PRIMARY KEY ("key")
);
