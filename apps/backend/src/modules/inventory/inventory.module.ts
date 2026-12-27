import {
    BadRequestException,
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Injectable,
    Logger,
    Module,
    NotFoundException,
    Optional,
    Post,
    Query,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Cron } from '@nestjs/schedule';
import { Type } from 'class-transformer';
import {
    IsBoolean,
    IsIn,
    IsInt,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';
import {
    InventoryTxTypeEnum,
    OrderCancelReasonEnum,
    OrderStatusEnum,
    PaymentStatusEnum,
    Prisma,
} from '@prisma/client';
import {
    InventorySummaryDto,
    InventoryTransactionDto,
    InventoryTxType,
    PaginatedData,
    ProductDto,
    RoleCode,
} from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    type RequestWithAuth,
    Roles,
} from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { AuditLogsService } from '../audit-logs/audit-logs.module';
import { AppSettingsService } from '../app-settings/app-settings.module';
import { toProductDto } from '../products/product.mapper';
import { ProductsModule, ProductsService } from '../products/products.module';

export interface ReservedProductRow {
    id: number;
    name: string;
    price: Prisma.Decimal;
    quantity: number;
    primary_media_id: string | null;
    legacy_image_url: string | null;
}

export class AdminAdjustInventoryDto {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    productId: number;

    @IsIn(['DELTA', 'SET'])
    mode: 'DELTA' | 'SET';

    @Type(() => Number)
    @IsInt()
    @Min(-1000000)
    @Max(1000000)
    quantity: number;

    @IsString()
    @MinLength(3, { message: 'Vui lòng nhập lý do điều chỉnh tồn kho tối thiểu 3 ký tự.' })
    @MaxLength(255)
    note: string;

    @IsOptional()
    @IsBoolean()
    available?: boolean;
}

@Injectable()
export class InventoryService {
    private readonly logger = new Logger(InventoryService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly productsService: ProductsService,
        @Optional() private readonly redis?: RedisService,
        @Optional() private readonly auditLogs?: AuditLogsService,
        @Optional() private readonly appSettings?: AppSettingsService,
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
     * Direct ADMIN inventory adjustment (either relative DELTA or absolute SET balance)
     * with row-level lock, InventoryTransaction ledger write, and AuditLog.
     */
    async adjustStockByAdmin(
        dto: AdminAdjustInventoryDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<ProductDto> {
        const result = await this.prisma.$transaction(async (tx) => {
            const locked = await tx.$queryRaw<
                Array<{
                    id: number;
                    name: string;
                    quantity: number;
                    available: boolean;
                    deleted_at: Date | null;
                }>
            >`
                SELECT "id", "name", "quantity", "available", "deleted_at"
                FROM "products"
                WHERE "id" = ${dto.productId}
                FOR UPDATE
            `;

            if (!locked || locked.length === 0) {
                throw new NotFoundException(`Không tìm thấy sản phẩm #${dto.productId}.`);
            }

            const current = locked[0];
            if (current.deleted_at) {
                throw new BadRequestException(
                    `Sản phẩm #${dto.productId} đang ở trạng thái đã xóa mềm. Hãy khôi phục trước khi điều chỉnh tồn kho.`,
                );
            }

            const nextQuantity =
                dto.mode === 'SET' ? dto.quantity : current.quantity + dto.quantity;

            if (nextQuantity < 0) {
                throw new BadRequestException(
                    `Số dư tồn kho sau điều chỉnh không được âm (hiện tại: ${current.quantity}, thay đổi: ${dto.quantity}).`,
                );
            }

            const delta = nextQuantity - current.quantity;
            const nextAvailable = dto.available !== undefined ? dto.available : current.available;

            const updated = await tx.product.update({
                where: { id: dto.productId },
                data: {
                    quantity: nextQuantity,
                    available: nextAvailable,
                },
                include: { category: true },
            });

            await tx.inventoryTransaction.create({
                data: {
                    productId: dto.productId,
                    actorUserId: actor.userId,
                    type: InventoryTxTypeEnum.ADMIN_ADJUST,
                    quantityDelta: delta,
                    balanceAfter: nextQuantity,
                    note: dto.note.trim().slice(0, 255),
                },
            });

            return {
                updated,
                before: { quantity: current.quantity, available: current.available },
                after: { quantity: nextQuantity, available: nextAvailable },
                delta,
            };
        });

        await this.productsService.invalidateProductCaches(dto.productId);
        await this.auditLogs?.record({
            actorUserId: actor.userId,
            action: 'ADMIN_INVENTORY_ADJUSTED',
            entityType: 'Product',
            entityId: dto.productId,
            metadata: {
                productName: result.updated.name,
                mode: dto.mode,
                delta: result.delta,
                note: dto.note.trim(),
                before: result.before,
                after: result.after,
            },
            ipAddress,
        });

        return toProductDto(result.updated);
    }

    async getSummary(): Promise<InventorySummaryDto> {
        const now = new Date();
        const lowThreshold = this.appSettings
            ? (await this.appSettings.getRuntimeBusinessConfig()).lowStockThreshold
            : 5;
        const [
            activeAgg,
            lowStockCount,
            outOfStockCount,
            hiddenProductCount,
            deletedProductCount,
            expiredReservationOrderCount,
        ] = await Promise.all([
            this.prisma.product.aggregate({
                where: { deletedAt: null },
                _count: { id: true },
                _sum: { quantity: true },
            }),
            this.prisma.product.count({
                where: { deletedAt: null, available: true, quantity: { gt: 0, lte: lowThreshold } },
            }),
            this.prisma.product.count({
                where: { deletedAt: null, quantity: { lte: 0 } },
            }),
            this.prisma.product.count({
                where: { deletedAt: null, available: false },
            }),
            this.prisma.product.count({
                where: { deletedAt: { not: null } },
            }),
            this.prisma.order.count({
                where: {
                    orderStatus: OrderStatusEnum.PENDING,
                    paymentStatus: PaymentStatusEnum.PENDING,
                    inventoryReleasedAt: null,
                    reservationExpiresAt: { lt: now },
                },
            }),
        ]);

        return {
            activeSkuCount: activeAgg._count.id,
            totalStockUnits: activeAgg._sum.quantity ?? 0,
            lowStockCount,
            outOfStockCount,
            hiddenProductCount,
            deletedProductCount,
            expiredReservationOrderCount,
        };
    }

    async listTransactions(params: {
        page?: number;
        limit?: number;
        productId?: number;
        orderId?: number;
        type?: InventoryTxType;
        search?: string;
    }): Promise<PaginatedData<InventoryTransactionDto>> {
        const page = Math.max(1, Number.isFinite(params.page) ? Number(params.page) : 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.isFinite(params.limit) ? Number(params.limit) : 20),
        );
        const skip = (page - 1) * limit;
        const rawSearch = params.search?.trim() || undefined;

        const where: Prisma.InventoryTransactionWhereInput = {
            ...(params.productId ? { productId: params.productId } : {}),
            ...(params.orderId ? { orderId: params.orderId } : {}),
            ...(params.type ? { type: params.type as unknown as InventoryTxTypeEnum } : {}),
            ...(rawSearch
                ? {
                      OR: [
                          { note: { contains: rawSearch, mode: 'insensitive' } },
                          { product: { name: { contains: rawSearch, mode: 'insensitive' } } },
                          { order: { orderCode: { contains: rawSearch, mode: 'insensitive' } } },
                          { actor: { username: { contains: rawSearch, mode: 'insensitive' } } },
                      ],
                  }
                : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.inventoryTransaction.count({ where }),
            this.prisma.inventoryTransaction.findMany({
                where,
                skip,
                take: limit,
                orderBy: [{ createdAt: 'desc' }],
                include: {
                    product: { select: { name: true } },
                    order: { select: { orderCode: true } },
                    actor: { select: { username: true } },
                },
            }),
        ]);

        return {
            items: rows.map((r) => ({
                id: r.id,
                productId: r.productId,
                productName: r.product.name,
                orderId: r.orderId,
                orderCode: r.order?.orderCode ?? null,
                actorUserId: r.actorUserId,
                actorUsername: r.actor?.username ?? null,
                type: r.type as unknown as InventoryTxType,
                quantityDelta: r.quantityDelta,
                balanceAfter: r.balanceAfter,
                note: r.note,
                createdAt: r.createdAt.toISOString(),
            })),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }

    async triggerReleaseExpiredReservations(
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ releasedCount: number }> {
        const releasedCount = await this.releaseExpiredReservations();
        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs?.record({
            actorUserId: actor.userId,
            action: 'ADMIN_EXPIRED_RESERVATIONS_RELEASED',
            entityType: 'Inventory',
            entityId: 'expired-reservations',
            metadata: { releasedCount },
            ipAddress,
        });
        return { releasedCount };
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

@ApiTags('Inventory')
@Controller('inventory')
export class InventoryController {
    constructor(private readonly inventoryService: InventoryService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('summary')
    @ApiOperation({ summary: 'Get inventory operational summary metrics (Admin & Staff)' })
    async getSummary() {
        return this.inventoryService.getSummary();
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('transactions')
    @ApiOperation({ summary: 'Paginated inventory transaction ledger (Admin & Staff)' })
    async listTransactions(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('productId') productId?: string,
        @Query('orderId') orderId?: string,
        @Query('type') type?: string,
        @Query('search') search?: string,
    ) {
        const validType =
            type && Object.values(InventoryTxType).includes(type as InventoryTxType)
                ? (type as InventoryTxType)
                : undefined;
        return this.inventoryService.listTransactions({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            productId: productId && /^\d+$/.test(productId) ? Number(productId) : undefined,
            orderId: orderId && /^\d+$/.test(orderId) ? Number(orderId) : undefined,
            type: validType,
            search,
        });
    }

    @Roles(RoleCode.ADMIN)
    @Post('adjust')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Direct ADMIN stock adjustment (DELTA or absolute SET) with mandatory audit note',
    })
    async adjustStock(
        @Body() dto: AdminAdjustInventoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.inventoryService.adjustStockByAdmin(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post('release-expired')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Manually release expired unpaid order stock reservations' })
    async releaseExpired(
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.inventoryService.triggerReleaseExpiredReservations(actor, req.ip);
    }
}

@Module({
    imports: [ProductsModule],
    controllers: [InventoryController],
    providers: [InventoryService],
    exports: [InventoryService],
})
export class InventoryModule {}
