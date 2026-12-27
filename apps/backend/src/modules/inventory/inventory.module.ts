import { BadRequestException, Injectable, Logger, Module } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import {
    InventoryTxTypeEnum,
    OrderCancelReasonEnum,
    OrderStatusEnum,
    PaymentStatusEnum,
    Prisma,
} from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ProductsModule, ProductsService } from '../products/products.module';

export interface ReservedProductRow {
    id: number;
    name: string;
    price: Prisma.Decimal;
    quantity: number;
    primary_media_id: string | null;
    legacy_image_url: string | null;
}

@Injectable()
export class InventoryService {
    private readonly logger = new Logger(InventoryService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly productsService: ProductsService,
    ) {}

    /**
     * Atomically decrements product stock inside an active database transaction.
     * Prevents overselling when two customers buy the last item concurrently.
     */
    async reserveStockInTx(
        tx: Prisma.TransactionClient,
        productId: number,
        requestedQty: number,
    ): Promise<ReservedProductRow> {
        if (requestedQty <= 0) {
            throw new BadRequestException('Số lượng đặt hàng phải lớn hơn 0.');
        }

        const updatedRows = await tx.$queryRaw<ReservedProductRow[]>`
      UPDATE "products"
      SET "quantity" = "quantity" - ${requestedQty},
          "updated_at" = NOW()
      WHERE "id" = ${productId}
        AND "deleted_at" IS NULL
        AND "available" = true
        AND "quantity" >= ${requestedQty}
      RETURNING "id", "name", "price", "quantity", "primary_media_id", "legacy_image_url"
    `;

        if (!updatedRows || updatedRows.length === 0) {
            const current = await tx.product.findUnique({
                where: { id: productId },
                select: { name: true, available: true, deletedAt: true, quantity: true },
            });
            if (!current || current.deletedAt || !current.available) {
                throw new BadRequestException(
                    `Sản phẩm #${productId} hiện ngừng kinh doanh hoặc không còn tồn tại.`,
                );
            }
            throw new BadRequestException(
                `Sản phẩm "${current.name}" không đủ tồn kho (còn lại: ${current.quantity}, yêu cầu: ${requestedQty}).`,
            );
        }

        return updatedRows[0];
    }

    /**
     * Restores reserved/committed stock at most once when an order fails payment, expires, or is cancelled.
     */
    async releaseOrderReservationInTx(
        tx: Prisma.TransactionClient,
        orderId: number,
        reason: string,
        actorUserId?: number | null,
    ): Promise<boolean> {
        const claimed = await tx.$queryRaw<Array<{ id: number }>>`
      UPDATE "orders"
      SET "inventory_released_at" = NOW(),
          "updated_at" = NOW()
      WHERE "id" = ${orderId}
        AND "inventory_released_at" IS NULL
      RETURNING "id"
    `;

        if (!claimed || claimed.length === 0) {
            return false;
        }

        const items = await tx.orderItem.findMany({
            where: { orderId },
            orderBy: { productId: 'asc' },
        });

        for (const item of items) {
            if (!item.productId) continue;
            const updated = await tx.product.update({
                where: { id: item.productId },
                data: {
                    quantity: { increment: item.quantity },
                },
                select: { quantity: true },
            });

            await tx.inventoryTransaction.create({
                data: {
                    productId: item.productId,
                    orderId,
                    actorUserId: actorUserId ?? null,
                    type: InventoryTxTypeEnum.RELEASE,
                    quantityDelta: item.quantity,
                    balanceAfter: updated.quantity,
                    note: reason.slice(0, 255),
                },
            });
        }

        return true;
    }

    /**
     * Scheduled cleanup every minute for expired unpaid reservations.
     * Acquires canonical row locks (orders FOR UPDATE -> payments FOR UPDATE)
     * so concurrent payment callbacks and expiry tasks strictly serialize.
     */
    @Cron('0 * * * * *')
    async releaseExpiredReservations(): Promise<number> {
        const expiredOrders = await this.prisma.order.findMany({
            where: {
                orderStatus: OrderStatusEnum.PENDING,
                paymentStatus: PaymentStatusEnum.PENDING,
                inventoryReleasedAt: null,
                reservationExpiresAt: { lt: new Date() },
            },
            select: { id: true, orderCode: true },
            take: 25,
        });

        if (expiredOrders.length === 0) {
            return 0;
        }

        let releasedCount = 0;
        for (const ord of expiredOrders) {
            try {
                const didRelease = await this.prisma.$transaction(async (tx) => {
                    const lockedOrders = await tx.$queryRaw<
                        Array<{
                            id: number;
                            order_code: string;
                            order_status: string;
                            payment_status: string;
                            inventory_released_at: Date | null;
                            reservation_expires_at: Date | null;
                        }>
                    >`
            SELECT "id", "order_code", "order_status"::text, "payment_status"::text,
                   "inventory_released_at", "reservation_expires_at"
            FROM "orders"
            WHERE "id" = ${ord.id}
            FOR UPDATE
          `;

                    if (!lockedOrders || lockedOrders.length === 0) {
                        return false;
                    }

                    const lockedPayments = await tx.$queryRaw<
                        Array<{ id: string; status: string }>
                    >`
            SELECT "id"::text, "status"::text
            FROM "payments"
            WHERE "order_id" = ${ord.id}
            ORDER BY "created_at" ASC
            FOR UPDATE
          `;

                    const fresh = lockedOrders[0];
                    const hasPaidOrRefundPayment = lockedPayments.some(
                        (p) =>
                            p.status === PaymentStatusEnum.PAID ||
                            p.status === PaymentStatusEnum.REFUND_PENDING ||
                            p.status === PaymentStatusEnum.REFUNDED,
                    );

                    if (
                        fresh.order_status !== OrderStatusEnum.PENDING ||
                        fresh.payment_status !== PaymentStatusEnum.PENDING ||
                        fresh.inventory_released_at !== null ||
                        hasPaidOrRefundPayment ||
                        !fresh.reservation_expires_at ||
                        fresh.reservation_expires_at >= new Date()
                    ) {
                        return false;
                    }

                    await tx.order.update({
                        where: { id: ord.id },
                        data: {
                            orderStatus: OrderStatusEnum.CANCELLED,
                            paymentStatus: PaymentStatusEnum.CANCELLED,
                            cancelReason: OrderCancelReasonEnum.RESERVATION_EXPIRED,
                            cancelledAt: new Date(),
                            reservationExpiresAt: null,
                        },
                    });

                    await tx.payment.updateMany({
                        where: { orderId: ord.id, status: PaymentStatusEnum.PENDING },
                        data: { status: PaymentStatusEnum.CANCELLED },
                    });

                    return this.releaseOrderReservationInTx(
                        tx,
                        ord.id,
                        `Reservation expired for unpaid order ${ord.orderCode}`,
                    );
                });

                if (didRelease) {
                    releasedCount++;
                }
            } catch (err) {
                this.logger.warn(
                    `Failed releasing expired order ${ord.id}: ${(err as Error).message}`,
                );
            }
        }

        if (releasedCount > 0) {
            await this.productsService.invalidateProductCaches();
            this.logger.log(
                `Released expired stock reservations for ${releasedCount} unpaid order(s).`,
            );
        }

        return releasedCount;
    }
}

@Module({
    imports: [ProductsModule],
    providers: [InventoryService],
    exports: [InventoryService],
})
export class InventoryModule {}
