-- Add REFUND_PENDING state so refunds are only marked REFUNDED after gateway/VNPay confirmation
ALTER TYPE "payment_status_enum" ADD VALUE IF NOT EXISTS 'REFUND_PENDING';

-- Create OrderCancelReasonEnum to distinguish auto reservation expiry from staff cancellation
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_cancel_reason_enum') THEN
        CREATE TYPE "order_cancel_reason_enum" AS ENUM (
            'RESERVATION_EXPIRED',
            'STAFF_CANCELLED',
            'CUSTOMER_CANCELLED',
            'PAYMENT_FAILED',
            'PAYMENT_AMOUNT_MISMATCH'
        );
    END IF;
END $$;

-- Add shipping fee breakdown and cancellation provenance to orders
ALTER TABLE "orders"
    ADD COLUMN IF NOT EXISTS "subtotal_amount" DECIMAL(12, 2),
    ADD COLUMN IF NOT EXISTS "shipping_fee_usd" DECIMAL(12, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS "cancel_reason" "order_cancel_reason_enum",
    ADD COLUMN IF NOT EXISTS "cancelled_by_user_id" INTEGER,
    ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3);

-- Add refund request / gateway reconciliation fields to payments
ALTER TABLE "payments"
    ADD COLUMN IF NOT EXISTS "refund_request_id" VARCHAR(80),
    ADD COLUMN IF NOT EXISTS "refund_transaction_id" VARCHAR(100),
    ADD COLUMN IF NOT EXISTS "refund_reason" VARCHAR(255),
    ADD COLUMN IF NOT EXISTS "refund_requested_at" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "refunded_at" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "payments_refund_request_id_key" ON "payments"("refund_request_id");
CREATE INDEX IF NOT EXISTS "payments_refund_transaction_id_idx" ON "payments"("refund_transaction_id");
