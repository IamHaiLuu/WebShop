import {
    BadRequestException,
    ConflictException,
    ForbiddenException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
    InventoryTxTypeEnum,
    OrderCancelReasonEnum,
    OrderStatusEnum,
    PaymentProviderEnum,
    PaymentStatusEnum,
    Prisma,
} from '@prisma/client';
import {
    getAllowedNextOrderStatuses,
    OrderCancelReason,
    OrderDto,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
    PublicOrderTrackingDto,
} from '@webshop/contracts';
import { convertUsdToVnpayAmounts, removeVietnameseAccents } from '@webshop/shared-utils';
import { loadAppEnv } from '../../../../config/env.config';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { evaluateCouponEntity, normalizeCouponCode } from '../../../coupons/coupons.module';
import { InventoryService } from '../../../inventory/inventory.module';
import { generateRefundRequestId } from '../../../payments/payments.module';
import { resolveProductImageUrls } from '../../../products/infrastructure/mappers/product.mapper';
import {
    AdminOrderOverrideInput,
    AdminOrderOverrideResult,
    CreatedOrderAndPayment,
    CreateOrderPersistenceInput,
    OrdersRepository,
    PendingOrderContinuationContext,
} from '../../domain/repositories/orders.repository';
import { type OrderFullPayload, toOrderDto } from '../mappers/order.mapper';

export { toOrderDto } from '../mappers/order.mapper';

interface LockedProductCheckRow {
    id: number;
    name: string;
    price: Prisma.Decimal;
    quantity: number;
    available: boolean;
    deleted_at: Date | null;
}

@Injectable()
export class PrismaOrdersRepository implements OrdersRepository {
    constructor(
        private readonly prisma: PrismaService,
        private readonly inventoryService: InventoryService,
    ) {}

    private toCreatedResult(
        order: OrderFullPayload,
        fallbackProvider: PaymentProviderCode,
        reusedIdempotentOrder = false,
    ): CreatedOrderAndPayment {
        const pay = order.payments[0];
        if (!pay) {
            throw new BadRequestException('Đơn hàng không có bản ghi thanh toán hợp lệ.');
        }
        return {
            order: toOrderDto(order),
            paymentId: pay.id,
            transactionRef: pay.transactionRef,
            provider: (pay.provider as unknown as PaymentProviderCode) ?? fallbackProvider,
            reusedIdempotentOrder,
        };
    }

    async createCheckoutOrderAtomically(
        input: CreateOrderPersistenceInput,
    ): Promise<CreatedOrderAndPayment> {
        if (input.idempotencyKey) {
            const existing = await this.prisma.order.findUnique({
                where: {
                    userId_idempotencyKey: {
                        userId: input.userId,
                        idempotencyKey: input.idempotencyKey,
                    },
                },
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: true,
                },
            });
            if (existing) {
                return this.toCreatedResult(existing, input.provider, true);
            }
        }

        const shippingFeeDecimal = new Prisma.Decimal(input.shippingFeeUsd ?? '0.00');

        const txOutcome = await this.prisma.$transaction(async (tx) => {
            const lockedCarts = await tx.$queryRaw<Array<{ id: string }>>`
                SELECT "id"::text
                FROM "carts"
                WHERE "user_id" = ${input.userId}
                FOR UPDATE
            `;

            if (input.idempotencyKey) {
                const existingInTx = await tx.order.findUnique({
                    where: {
                        userId_idempotencyKey: {
                            userId: input.userId,
                            idempotencyKey: input.idempotencyKey,
                        },
                    },
                    include: {
                        user: { select: { id: true, username: true, fullname: true, email: true } },
                        items: true,
                        payments: true,
                    },
                });
                if (existingInTx) {
                    return {
                        kind: 'CREATED' as const,
                        result: this.toCreatedResult(existingInTx, input.provider, true),
                    };
                }
            }

            if (!lockedCarts || lockedCarts.length === 0) {
                throw new BadRequestException('Giỏ hàng đang trống!');
            }

            const cartId = lockedCarts[0].id;
            const cartItems = await tx.cartItem.findMany({
                where: { cartId },
                orderBy: { productId: 'asc' },
            });

            if (cartItems.length === 0) {
                throw new BadRequestException('Giỏ hàng đang trống!');
            }

            const lockedProductsById = new Map<number, LockedProductCheckRow>();
            for (const ci of cartItems) {
                const rows = await tx.$queryRaw<LockedProductCheckRow[]>`
                    SELECT "id", "name", "price", "quantity", "available", "deleted_at"
                    FROM "products"
                    WHERE "id" = ${ci.productId}
                    FOR UPDATE
                `;
                if (!rows || rows.length === 0 || rows[0].deleted_at || !rows[0].available) {
                    throw new BadRequestException(
                        `Sản phẩm #${ci.productId} hiện ngừng kinh doanh hoặc không còn tồn tại.`,
                    );
                }
                lockedProductsById.set(ci.productId, rows[0]);
            }

            let lockedSubtotalUsd = new Prisma.Decimal(0);
            const mismatchedCartItems: Array<{ cartItemId: string; newPrice: Prisma.Decimal }> = [];

            for (const ci of cartItems) {
                const prod = lockedProductsById.get(ci.productId)!;
                const livePrice = new Prisma.Decimal(prod.price.toString());
                lockedSubtotalUsd = lockedSubtotalUsd.add(livePrice.mul(ci.quantity));
                if (!ci.unitPrice.equals(livePrice)) {
                    mismatchedCartItems.push({ cartItemId: ci.id, newPrice: livePrice });
                }
            }

            let lockedCouponId: string | null = null;
            let appliedCouponCode: string | null = null;
            let discountDecimal = new Prisma.Decimal(0);

            if (input.couponCode?.trim()) {
                const normalizedCode = normalizeCouponCode(input.couponCode);
                const lockedCoupons = await tx.$queryRaw<Array<{ id: string }>>`
                    SELECT "id"::text
                    FROM "coupons"
                    WHERE "code" = ${normalizedCode}
                    FOR UPDATE
                `;
                if (!lockedCoupons || lockedCoupons.length === 0) {
                    throw new BadRequestException(`Mã giảm giá "${normalizedCode}" không tồn tại.`);
                }
                const couponEntity = await tx.coupon.findUnique({
                    where: { id: lockedCoupons[0].id },
                });
                if (!couponEntity) {
                    throw new BadRequestException(`Mã giảm giá "${normalizedCode}" không tồn tại.`);
                }
                const evaluation = evaluateCouponEntity(couponEntity, lockedSubtotalUsd.toFixed(2));
                if (!evaluation.valid) {
                    throw new BadRequestException(evaluation.message);
                }
                lockedCouponId = couponEntity.id;
                appliedCouponCode = couponEntity.code;
                discountDecimal = new Prisma.Decimal(evaluation.discountUsd);
            }

            const lockedTotalUsd = lockedSubtotalUsd.sub(discountDecimal).add(shippingFeeDecimal);
            const expectedTotalMismatch =
                input.expectedTotalUsd !== undefined &&
                !new Prisma.Decimal(input.expectedTotalUsd).equals(lockedTotalUsd);

            if (
                (!input.allowPriceSync &&
                    (mismatchedCartItems.length > 0 || expectedTotalMismatch)) ||
                (input.allowPriceSync && expectedTotalMismatch)
            ) {
                for (const m of mismatchedCartItems) {
                    await tx.cartItem.update({
                        where: { id: m.cartItemId },
                        data: { unitPrice: m.newPrice },
                    });
                }
                return {
                    kind: 'PRICE_CHANGED' as const,
                    newTotalUsd: lockedTotalUsd.toFixed(2),
                };
            }

            let subtotalAmount = new Prisma.Decimal(0);
            const preparedItems: Array<{
                productId: number;
                nameSnapshot: string;
                imageSnapshot: string;
                unitPrice: Prisma.Decimal;
                quantity: number;
                lineTotal: Prisma.Decimal;
                balanceAfter: number;
            }> = [];

            for (const item of cartItems) {
                const reserved = await this.inventoryService.reserveStockInTx(
                    tx,
                    item.productId,
                    item.quantity,
                );
                const unitPrice = new Prisma.Decimal(reserved.price.toString());

                if (!input.allowPriceSync && !unitPrice.equals(item.unitPrice)) {
                    throw new ConflictException(
                        'Giá một số sản phẩm trong giỏ hàng vừa được cập nhật. Vui lòng kiểm tra lại tổng tiền và xác nhận đặt hàng.',
                    );
                }

                const lineTotal = unitPrice.mul(item.quantity);
                subtotalAmount = subtotalAmount.add(lineTotal);

                const { imageUrl } = resolveProductImageUrls({
                    primaryMediaId: reserved.primary_media_id,
                    legacyImageUrl: reserved.legacy_image_url,
                });

                preparedItems.push({
                    productId: reserved.id,
                    nameSnapshot: reserved.name,
                    imageSnapshot: imageUrl,
                    unitPrice,
                    quantity: item.quantity,
                    lineTotal,
                    balanceAfter: reserved.quantity,
                });
            }

            const totalAmount = subtotalAmount.sub(discountDecimal).add(shippingFeeDecimal);
            if (
                input.expectedTotalUsd !== undefined &&
                !new Prisma.Decimal(input.expectedTotalUsd).equals(totalAmount)
            ) {
                throw new ConflictException(
                    'Tổng tiền đơn hàng vừa thay đổi so với mức giá hiển thị. Vui lòng kiểm tra và xác nhận lại giá mới.',
                );
            }

            const isCod = input.provider === PaymentProviderCode.COD;
            const reservationExpiresAt = isCod
                ? null
                : new Date(Date.now() + input.reservationTtlMinutes * 60 * 1000);
            const transactionRef = `${input.orderCode}-${randomBytes(3).toString('hex').toUpperCase()}`;
            const { amountVnd } = convertUsdToVnpayAmounts(
                totalAmount.toFixed(2),
                input.exchangeRateUsdToVnd,
            );

            const createdOrder = await tx.order.create({
                data: {
                    orderCode: input.orderCode,
                    idempotencyKey: input.idempotencyKey ?? null,
                    userId: input.userId,
                    address: input.address,
                    country: input.country,
                    postalCode: input.postalCode,
                    orderStatus: isCod ? OrderStatusEnum.CONFIRMED : OrderStatusEnum.PENDING,
                    paymentStatus: PaymentStatusEnum.PENDING,
                    currency: 'USD',
                    subtotalAmount,
                    couponCode: appliedCouponCode,
                    discountAmount: discountDecimal,
                    shippingFeeUsd: shippingFeeDecimal,
                    totalAmount,
                    customerNote: input.customerNote?.trim() || null,
                    reservationExpiresAt,
                    items: {
                        create: preparedItems.map((pi) => ({
                            productId: pi.productId,
                            productNameSnapshot: pi.nameSnapshot,
                            productImageSnapshot: pi.imageSnapshot,
                            unitPrice: pi.unitPrice,
                            quantity: pi.quantity,
                            lineTotal: pi.lineTotal,
                        })),
                    },
                    payments: {
                        create: [
                            {
                                provider: input.provider as unknown as PaymentProviderEnum,
                                status: PaymentStatusEnum.PENDING,
                                transactionRef,
                                amountUsd: totalAmount,
                                exchangeRateUsdToVnd: new Prisma.Decimal(
                                    input.exchangeRateUsdToVnd.toFixed(2),
                                ),
                                amountVnd: new Prisma.Decimal(amountVnd),
                            },
                        ],
                    },
                },
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: true,
                },
            });

            if (lockedCouponId) {
                await tx.coupon.update({
                    where: { id: lockedCouponId },
                    data: { usedCount: { increment: 1 } },
                });
            }

            await tx.inventoryTransaction.createMany({
                data: preparedItems.map((pi) => ({
                    productId: pi.productId,
                    orderId: createdOrder.id,
                    actorUserId: input.userId,
                    type: InventoryTxTypeEnum.RESERVE,
                    quantityDelta: -pi.quantity,
                    balanceAfter: pi.balanceAfter,
                    note: `Reserved for checkout order ${createdOrder.orderCode}`,
                })),
            });

            await tx.cartItem.deleteMany({
                where: { cartId },
            });

            return {
                kind: 'CREATED' as const,
                result: this.toCreatedResult(createdOrder, input.provider, false),
            };
        });

        if (txOutcome.kind === 'PRICE_CHANGED') {
            throw new ConflictException(
                `Giá sản phẩm trong giỏ hàng vừa được cập nhật (tổng mới: $${txOutcome.newTotalUsd}). Vui lòng kiểm tra lại tổng tiền và xác nhận đặt hàng.`,
            );
        }

        return txOutcome.result;
    }

    async findByUserId(userId: number): Promise<OrderDto[]> {
        const orders = await this.prisma.order.findMany({
            where: { userId },
            orderBy: { createdAt: 'desc' },
            include: {
                user: { select: { id: true, username: true, fullname: true, email: true } },
                items: true,
                payments: true,
            },
        });
        return orders.map(toOrderDto);
    }

    async findById(orderId: number): Promise<OrderDto | null> {
        const order = await this.prisma.order.findUnique({
            where: { id: orderId },
            include: {
                user: { select: { id: true, username: true, fullname: true, email: true } },
                items: true,
                payments: true,
            },
        });
        return order ? toOrderDto(order) : null;
    }

    async findAllPaginated(params: {
        page: number;
        limit: number;
        paymentStatus?: PaymentStatus;
        orderStatus?: OrderStatus;
        search?: string;
    }): Promise<{ items: OrderDto[]; totalItems: number }> {
        const skip = (params.page - 1) * params.limit;
        const rawSearch = params.search?.trim() || '';
        let searchOrClauses: Prisma.OrderWhereInput[] | undefined;

        if (rawSearch.length > 0) {
            const normalizedSearch = removeVietnameseAccents(rawSearch);
            const strippedNumeric = rawSearch.replace(/^#/, '').trim();
            const parsedOrderId =
                /^\d+$/.test(strippedNumeric) && Number(strippedNumeric) <= 2147483647
                    ? Number(strippedNumeric)
                    : null;

            const likePattern = `%${normalizedSearch.replace(/[\\%_]/g, '\\$&')}%`;
            const accentMatchedRows =
                normalizedSearch.length > 0
                    ? await this.prisma.$queryRaw<Array<{ id: number }>>`
                          SELECT o."id"
                          FROM "orders" o
                          INNER JOIN "users" u ON u."id" = o."user_id"
                          WHERE translate(
                              lower(coalesce(u."fullname", '') || ' ' || coalesce(o."address", '')),
                              'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ',
                              'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd'
                          ) LIKE ${likePattern} ESCAPE '\'
                      `
                    : [];

            searchOrClauses = [
                { orderCode: { contains: rawSearch, mode: 'insensitive' } },
                { address: { contains: rawSearch, mode: 'insensitive' } },
                { vnpayTransactionId: { contains: rawSearch, mode: 'insensitive' } },
                { user: { username: { contains: rawSearch, mode: 'insensitive' } } },
                { user: { fullname: { contains: rawSearch, mode: 'insensitive' } } },
                { user: { email: { contains: rawSearch, mode: 'insensitive' } } },
                ...(parsedOrderId !== null ? [{ id: parsedOrderId }] : []),
                ...(accentMatchedRows.length > 0
                    ? [{ id: { in: accentMatchedRows.map((r) => r.id) } }]
                    : []),
            ];
        }

        const where: Prisma.OrderWhereInput = {
            ...(params.paymentStatus
                ? { paymentStatus: params.paymentStatus as unknown as PaymentStatusEnum }
                : {}),
            ...(params.orderStatus
                ? { orderStatus: params.orderStatus as unknown as OrderStatusEnum }
                : {}),
            ...(searchOrClauses ? { OR: searchOrClauses } : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.order.count({ where }),
            this.prisma.order.findMany({
                where,
                skip,
                take: params.limit,
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: true,
                },
            }),
        ]);

        return {
            items: rows.map(toOrderDto),
            totalItems,
        };
    }

    async updateOrderStatus(
        orderId: number,
        targetStatus: OrderStatus,
        actorUserId: number,
    ): Promise<OrderDto> {
        const updated = await this.prisma.$transaction(async (tx) => {
            const lockedOrders = await tx.$queryRaw<
                Array<{
                    id: number;
                    order_code: string;
                    order_status: string;
                    payment_status: string;
                    coupon_code: string | null;
                    inventory_released_at: Date | null;
                }>
            >`
                SELECT "id", "order_code", "order_status"::text, "payment_status"::text, "coupon_code", "inventory_released_at"
                FROM "orders"
                WHERE "id" = ${orderId}
                FOR UPDATE
            `;

            if (!lockedOrders || lockedOrders.length === 0) {
                throw new NotFoundException('Không tìm thấy đơn hàng.');
            }

            const lockedPayments = await tx.$queryRaw<
                Array<{
                    id: string;
                    provider: string;
                    status: string;
                    refund_request_id: string | null;
                }>
            >`
                SELECT "id"::text, "provider"::text, "status"::text, "refund_request_id"
                FROM "payments"
                WHERE "order_id" = ${orderId}
                ORDER BY "created_at" ASC
                FOR UPDATE
            `;

            const currentOrder = lockedOrders[0];
            const currentOrderStatus = currentOrder.order_status as OrderStatus;
            const currentPaymentStatus = currentOrder.payment_status as PaymentStatus;
            const paymentMethod = lockedPayments[0]?.provider as PaymentProviderCode | undefined;

            if (currentOrderStatus === targetStatus) {
                throw new BadRequestException(`Đơn hàng đã ở trạng thái ${targetStatus}.`);
            }

            const allowedNext = getAllowedNextOrderStatuses(
                currentOrderStatus,
                currentPaymentStatus,
                paymentMethod,
            );
            if (!allowedNext.includes(targetStatus)) {
                throw new BadRequestException(
                    `Chuyển trạng thái không hợp lệ: không thể chuyển đơn hàng từ ${currentOrderStatus} (thanh toán: ${currentPaymentStatus}) sang ${targetStatus}.`,
                );
            }

            let nextPaymentStatus: PaymentStatusEnum =
                currentPaymentStatus as unknown as PaymentStatusEnum;

            if (
                targetStatus === OrderStatus.COMPLETED &&
                paymentMethod === PaymentProviderCode.COD &&
                currentPaymentStatus === PaymentStatus.PENDING
            ) {
                nextPaymentStatus = PaymentStatusEnum.PAID;
                await tx.payment.updateMany({
                    where: { orderId, status: PaymentStatusEnum.PENDING },
                    data: {
                        status: PaymentStatusEnum.PAID,
                        paidAt: new Date(),
                        responseCode: 'COD_COLLECTED',
                    },
                });
            }

            if (targetStatus === OrderStatus.CANCELLED) {
                if (currentPaymentStatus === PaymentStatus.PAID) {
                    // Paid order cancellation sets REFUND_PENDING (NOT REFUNDED) with a unique refundRequestId
                    // until VNPay/gateway confirms the refund!
                    nextPaymentStatus = PaymentStatusEnum.REFUND_PENDING;
                    for (const p of lockedPayments) {
                        if (p.status === PaymentStatusEnum.PAID) {
                            await tx.payment.update({
                                where: { id: p.id },
                                data: {
                                    status: PaymentStatusEnum.REFUND_PENDING,
                                    refundRequestId:
                                        p.refund_request_id ??
                                        generateRefundRequestId(currentOrder.order_code),
                                    refundRequestedAt: new Date(),
                                    refundReason: `Order cancelled by staff/admin #${actorUserId}`,
                                },
                            });
                        }
                    }
                } else if (currentPaymentStatus === PaymentStatus.PENDING) {
                    nextPaymentStatus = PaymentStatusEnum.CANCELLED;
                    await tx.payment.updateMany({
                        where: { orderId, status: PaymentStatusEnum.PENDING },
                        data: { status: PaymentStatusEnum.CANCELLED },
                    });
                } else {
                    await tx.payment.updateMany({
                        where: { orderId, status: PaymentStatusEnum.PENDING },
                        data: { status: PaymentStatusEnum.CANCELLED },
                    });
                }

                await this.inventoryService.releaseOrderReservationInTx(
                    tx,
                    orderId,
                    currentPaymentStatus === PaymentStatus.PAID
                        ? `Paid order cancelled (REFUND_PENDING) by staff/admin #${actorUserId}`
                        : `Order cancelled by staff/admin #${actorUserId}`,
                    actorUserId,
                );

                if (currentOrder.coupon_code) {
                    await tx.$executeRaw`
                        UPDATE "coupons"
                        SET "used_count" = GREATEST("used_count" - 1, 0), "updated_at" = NOW()
                        WHERE "code" = ${currentOrder.coupon_code}
                    `;
                }
            }

            return tx.order.update({
                where: { id: orderId },
                data: {
                    orderStatus: targetStatus as unknown as OrderStatusEnum,
                    paymentStatus: nextPaymentStatus,
                    ...(targetStatus === OrderStatus.CANCELLED
                        ? {
                              reservationExpiresAt: null,
                              cancelReason: OrderCancelReasonEnum.STAFF_CANCELLED,
                              cancelledByUserId: actorUserId,
                              cancelledAt: new Date(),
                          }
                        : {}),
                },
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: true,
                },
            });
        });

        return toOrderDto(updated);
    }

    async adminOverrideOrder(
        orderId: number,
        input: AdminOrderOverrideInput,
        actorUserId: number,
    ): Promise<AdminOrderOverrideResult> {
        const env = loadAppEnv();

        const txResult = await this.prisma.$transaction(async (tx) => {
            const lockedOrders = await tx.$queryRaw<
                Array<{
                    id: number;
                    order_code: string;
                    order_status: string;
                    payment_status: string;
                    inventory_released_at: Date | null;
                }>
            >`
                SELECT "id", "order_code", "order_status"::text, "payment_status"::text, "inventory_released_at"
                FROM "orders"
                WHERE "id" = ${orderId}
                FOR UPDATE
            `;

            if (!lockedOrders || lockedOrders.length === 0) {
                throw new NotFoundException('Không tìm thấy đơn hàng cần can thiệp.');
            }

            await tx.$queryRaw<Array<{ id: string }>>`
                SELECT "id"::text
                FROM "payments"
                WHERE "order_id" = ${orderId}
                ORDER BY "created_at" ASC
                FOR UPDATE
            `;

            const existing = await tx.order.findUniqueOrThrow({
                where: { id: orderId },
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: { orderBy: { productId: 'asc' } },
                    payments: { orderBy: { createdAt: 'desc' } },
                },
            });

            const before = {
                address: existing.address,
                country: existing.country,
                postalCode: existing.postalCode,
                orderStatus: existing.orderStatus,
                paymentStatus: existing.paymentStatus,
                cancelReason: existing.cancelReason,
                vnpayTransactionId: existing.vnpayTransactionId,
                shippingFeeUsd: existing.shippingFeeUsd.toFixed(2),
                totalAmount: existing.totalAmount.toFixed(2),
                inventoryReleasedAt: existing.inventoryReleasedAt
                    ? existing.inventoryReleasedAt.toISOString()
                    : null,
            };

            let inventoryChanged = false;
            const inventoryAction = input.inventoryAction ?? 'NONE';
            let nextInventoryReleasedAt: Date | null | undefined = undefined;

            if (inventoryAction === 'RELEASE' && existing.inventoryReleasedAt === null) {
                inventoryChanged = await this.inventoryService.releaseOrderReservationInTx(
                    tx,
                    orderId,
                    `ADMIN override release: ${input.overrideReason}`.slice(0, 255),
                    actorUserId,
                );
            } else if (inventoryAction === 'RESERVE' && existing.inventoryReleasedAt !== null) {
                for (const item of existing.items) {
                    if (!item.productId) continue;
                    const reserved = await this.inventoryService.reserveStockInTx(
                        tx,
                        item.productId,
                        item.quantity,
                    );
                    await tx.inventoryTransaction.create({
                        data: {
                            productId: item.productId,
                            orderId,
                            actorUserId,
                            type: InventoryTxTypeEnum.RESERVE,
                            quantityDelta: -item.quantity,
                            balanceAfter: reserved.quantity,
                            note: `ADMIN override re-reserve: ${input.overrideReason}`.slice(
                                0,
                                255,
                            ),
                        },
                    });
                }
                nextInventoryReleasedAt = null;
                inventoryChanged = true;
            }

            const nextOrderStatus = (input.orderStatus ??
                existing.orderStatus) as unknown as OrderStatusEnum;
            const nextPaymentStatus = (input.paymentStatus ??
                existing.paymentStatus) as unknown as PaymentStatusEnum;

            const subtotalDecimal =
                existing.subtotalAmount ?? existing.totalAmount.sub(existing.shippingFeeUsd);
            const nextShippingFeeDecimal =
                input.shippingFeeUsd !== undefined
                    ? new Prisma.Decimal(input.shippingFeeUsd)
                    : existing.shippingFeeUsd;
            const nextTotalDecimal =
                input.totalAmount !== undefined
                    ? new Prisma.Decimal(input.totalAmount)
                    : input.shippingFeeUsd !== undefined
                      ? subtotalDecimal.add(nextShippingFeeDecimal)
                      : existing.totalAmount;

            const nextVnpayTxn =
                input.vnpayTransactionId !== undefined
                    ? input.vnpayTransactionId?.trim() || null
                    : existing.vnpayTransactionId;

            const orderUpdateData: Prisma.OrderUpdateInput = {
                ...(input.address !== undefined ? { address: input.address.trim() } : {}),
                ...(input.country !== undefined ? { country: input.country.trim() } : {}),
                ...(input.postalCode !== undefined ? { postalCode: input.postalCode.trim() } : {}),
                orderStatus: nextOrderStatus,
                paymentStatus: nextPaymentStatus,
                shippingFeeUsd: nextShippingFeeDecimal,
                totalAmount: nextTotalDecimal,
                vnpayTransactionId: nextVnpayTxn,
                ...(nextInventoryReleasedAt !== undefined
                    ? { inventoryReleasedAt: nextInventoryReleasedAt }
                    : {}),
            };

            if (nextOrderStatus === OrderStatusEnum.CANCELLED) {
                orderUpdateData.reservationExpiresAt = null;
                orderUpdateData.cancelReason =
                    input.cancelReason !== undefined
                        ? (input.cancelReason as unknown as OrderCancelReasonEnum | null)
                        : (existing.cancelReason ?? OrderCancelReasonEnum.STAFF_CANCELLED);
                orderUpdateData.cancelledAt = existing.cancelledAt ?? new Date();
                orderUpdateData.cancelledByUserId = existing.cancelledByUserId ?? actorUserId;
            } else {
                if (existing.orderStatus === OrderStatusEnum.CANCELLED) {
                    orderUpdateData.cancelReason = null;
                    orderUpdateData.cancelledAt = null;
                    orderUpdateData.cancelledByUserId = null;
                } else if (input.cancelReason !== undefined) {
                    orderUpdateData.cancelReason =
                        input.cancelReason as unknown as OrderCancelReasonEnum | null;
                }
                if (nextOrderStatus !== OrderStatusEnum.PENDING) {
                    orderUpdateData.reservationExpiresAt = null;
                }
            }

            // Sync latest Payment record so Order & Payment views remain consistent
            const latestPayment = existing.payments[0];
            if (
                latestPayment &&
                (input.paymentStatus !== undefined ||
                    input.vnpayTransactionId !== undefined ||
                    input.totalAmount !== undefined ||
                    input.shippingFeeUsd !== undefined)
            ) {
                const effectiveRate = latestPayment.exchangeRateUsdToVnd
                    ? Number(latestPayment.exchangeRateUsdToVnd.toFixed(2))
                    : env.VNPAY_EXCHANGE_RATE_USD_TO_VND;
                const { amountVnd } = convertUsdToVnpayAmounts(
                    nextTotalDecimal.toFixed(2),
                    effectiveRate,
                );

                await tx.payment.update({
                    where: { id: latestPayment.id },
                    data: {
                        status: nextPaymentStatus,
                        externalTransactionId: nextVnpayTxn,
                        amountUsd: nextTotalDecimal,
                        amountVnd: new Prisma.Decimal(amountVnd),
                        ...(nextPaymentStatus === PaymentStatusEnum.PAID && !latestPayment.paidAt
                            ? { paidAt: new Date() }
                            : {}),
                        ...(nextPaymentStatus === PaymentStatusEnum.REFUND_PENDING
                            ? {
                                  refundRequestId:
                                      latestPayment.refundRequestId ??
                                      generateRefundRequestId(existing.orderCode),
                                  refundRequestedAt: latestPayment.refundRequestedAt ?? new Date(),
                                  refundReason: `ADMIN override: ${input.overrideReason}`.slice(
                                      0,
                                      255,
                                  ),
                              }
                            : {}),
                        ...(nextPaymentStatus === PaymentStatusEnum.REFUNDED
                            ? {
                                  refundRequestId:
                                      latestPayment.refundRequestId ??
                                      generateRefundRequestId(existing.orderCode),
                                  refundTransactionId:
                                      latestPayment.refundTransactionId ??
                                      nextVnpayTxn ??
                                      `ADMIN-RFD-${Date.now()}`,
                                  refundRequestedAt: latestPayment.refundRequestedAt ?? new Date(),
                                  refundedAt: latestPayment.refundedAt ?? new Date(),
                                  refundReason: `ADMIN override: ${input.overrideReason}`.slice(
                                      0,
                                      255,
                                  ),
                              }
                            : {}),
                    },
                });
            }

            const updated = await tx.order.update({
                where: { id: orderId },
                data: orderUpdateData,
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: { orderBy: { createdAt: 'desc' } },
                },
            });

            const after = {
                address: updated.address,
                country: updated.country,
                postalCode: updated.postalCode,
                orderStatus: updated.orderStatus,
                paymentStatus: updated.paymentStatus,
                cancelReason: updated.cancelReason,
                vnpayTransactionId: updated.vnpayTransactionId,
                shippingFeeUsd: updated.shippingFeeUsd.toFixed(2),
                totalAmount: updated.totalAmount.toFixed(2),
                inventoryReleasedAt: updated.inventoryReleasedAt
                    ? updated.inventoryReleasedAt.toISOString()
                    : null,
            };

            return {
                order: toOrderDto(updated),
                before,
                after,
                inventoryChanged,
            };
        });

        return txResult;
    }

    async updateSupportNote(
        orderId: number,
        input: { trackingCode?: string | null; internalNote?: string | null },
    ): Promise<OrderDto> {
        const existing = await this.prisma.order.findUnique({ where: { id: orderId } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy đơn hàng.');
        }

        const updated = await this.prisma.order.update({
            where: { id: orderId },
            data: {
                ...(input.trackingCode !== undefined
                    ? { trackingCode: input.trackingCode?.trim() || null }
                    : {}),
                ...(input.internalNote !== undefined
                    ? { internalNote: input.internalNote?.trim() || null }
                    : {}),
            },
            include: {
                user: { select: { id: true, username: true, fullname: true, email: true } },
                items: true,
                payments: { orderBy: { createdAt: 'desc' } },
            },
        });

        return toOrderDto(updated);
    }

    async getValidContinuationContext(orderId: number): Promise<PendingOrderContinuationContext> {
        return this.prisma.$transaction(async (tx) => {
            const lockedOrders = await tx.$queryRaw<
                Array<{
                    id: number;
                    order_status: string;
                    payment_status: string;
                    inventory_released_at: Date | null;
                    reservation_expires_at: Date | null;
                }>
            >`
                SELECT "id", "order_status"::text, "payment_status"::text,
                       "inventory_released_at", "reservation_expires_at"
                FROM "orders"
                WHERE "id" = ${orderId}
                FOR UPDATE
            `;

            if (!lockedOrders || lockedOrders.length === 0) {
                throw new NotFoundException('Không tìm thấy đơn hàng.');
            }

            await tx.$queryRaw<Array<{ id: string; status: string }>>`
                SELECT "id"::text, "status"::text
                FROM "payments"
                WHERE "order_id" = ${orderId}
                ORDER BY "created_at" ASC
                FOR UPDATE
            `;

            const order = await tx.order.findUniqueOrThrow({
                where: { id: orderId },
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: { orderBy: { createdAt: 'desc' } },
                },
            });

            if (
                order.orderStatus !== OrderStatusEnum.PENDING ||
                order.paymentStatus !== PaymentStatusEnum.PENDING ||
                order.inventoryReleasedAt !== null
            ) {
                throw new BadRequestException(
                    `Đơn hàng hiện ở trạng thái ${order.orderStatus} / ${order.paymentStatus}, không thể tiếp tục thanh toán.`,
                );
            }

            if (!order.reservationExpiresAt || order.reservationExpiresAt.getTime() <= Date.now()) {
                throw new BadRequestException(
                    'Đơn hàng đã hết thời gian giữ hàng và không còn hiệu lực thanh toán.',
                );
            }

            const pendingPay = order.payments.find((p) => p.status === PaymentStatusEnum.PENDING);
            if (!pendingPay) {
                throw new BadRequestException('Không tìm thấy giao dịch chờ thanh toán hợp lệ.');
            }

            const env = loadAppEnv();
            const amountUsd = pendingPay.amountUsd.toFixed(2);
            const amountVnd = pendingPay.amountVnd
                ? Number(pendingPay.amountVnd.toFixed(0))
                : convertUsdToVnpayAmounts(amountUsd, env.VNPAY_EXCHANGE_RATE_USD_TO_VND).amountVnd;

            return {
                order: toOrderDto(order),
                paymentId: pendingPay.id,
                transactionRef: pendingPay.transactionRef,
                provider: pendingPay.provider as unknown as PaymentProviderCode,
                amountUsd,
                amountVnd,
                reservationExpiresAt: order.reservationExpiresAt,
            };
        });
    }

    async cancelPendingOrderByCustomer(orderId: number, userId: number): Promise<OrderDto> {
        const updated = await this.prisma.$transaction(async (tx) => {
            const lockedOrders = await tx.$queryRaw<
                Array<{
                    id: number;
                    user_id: number;
                    order_status: string;
                    payment_status: string;
                    coupon_code: string | null;
                }>
            >`
                SELECT "id", "user_id", "order_status"::text, "payment_status"::text, "coupon_code"
                FROM "orders"
                WHERE "id" = ${orderId}
                FOR UPDATE
            `;

            if (!lockedOrders || lockedOrders.length === 0) {
                throw new NotFoundException('Không tìm thấy đơn hàng.');
            }

            const current = lockedOrders[0];
            if (current.user_id !== userId) {
                throw new ForbiddenException(
                    'Bạn không có quyền hủy đơn hàng của khách hàng khác.',
                );
            }

            const latestPay = await tx.payment.findFirst({
                where: { orderId },
                orderBy: { createdAt: 'desc' },
                select: { provider: true },
            });
            const isCancellablePendingOnline =
                current.order_status === OrderStatusEnum.PENDING &&
                current.payment_status === PaymentStatusEnum.PENDING;
            const isCancellableCodBeforeProcessing =
                latestPay?.provider === PaymentProviderEnum.COD &&
                current.order_status === OrderStatusEnum.CONFIRMED &&
                current.payment_status === PaymentStatusEnum.PENDING;

            if (!isCancellablePendingOnline && !isCancellableCodBeforeProcessing) {
                throw new BadRequestException(
                    'Chỉ có thể tự hủy đơn hàng đang chờ thanh toán (PENDING) hoặc đơn COD trước khi xử lý giao hàng. Vui lòng liên hệ cửa hàng để được hỗ trợ.',
                );
            }

            await tx.payment.updateMany({
                where: { orderId, status: PaymentStatusEnum.PENDING },
                data: { status: PaymentStatusEnum.CANCELLED },
            });

            await this.inventoryService.releaseOrderReservationInTx(
                tx,
                orderId,
                `Unpaid order cancelled by customer #${userId}`,
                userId,
            );

            if (current.coupon_code) {
                await tx.$executeRaw`
                    UPDATE "coupons"
                    SET "used_count" = GREATEST("used_count" - 1, 0), "updated_at" = NOW()
                    WHERE "code" = ${current.coupon_code}
                `;
            }

            return tx.order.update({
                where: { id: orderId },
                data: {
                    orderStatus: OrderStatusEnum.CANCELLED,
                    paymentStatus: PaymentStatusEnum.CANCELLED,
                    reservationExpiresAt: null,
                    cancelReason: OrderCancelReasonEnum.CUSTOMER_CANCELLED,
                    cancelledByUserId: userId,
                    cancelledAt: new Date(),
                },
                include: {
                    user: { select: { id: true, username: true, fullname: true, email: true } },
                    items: true,
                    payments: true,
                },
            });
        });

        return toOrderDto(updated);
    }

    async findByCodeAndEmailForTracking(
        orderCode: string,
        email: string,
    ): Promise<PublicOrderTrackingDto | null> {
        const normalizedCode = orderCode.trim();
        const normalizedEmail = email.trim().toLowerCase();
        if (!normalizedCode || !normalizedEmail) {
            return null;
        }

        const order = await this.prisma.order.findFirst({
            where: {
                orderCode: { equals: normalizedCode, mode: 'insensitive' },
                user: { email: { equals: normalizedEmail, mode: 'insensitive' } },
            },
            include: {
                items: true,
                payments: { orderBy: { createdAt: 'desc' }, take: 1 },
            },
        });

        if (!order) {
            return null;
        }

        const primaryPay = order.payments[0];
        const env = loadAppEnv();
        const totalUsd = order.totalAmount.toFixed(2);
        const totalVnd = primaryPay?.amountVnd
            ? primaryPay.amountVnd.toFixed(0)
            : String(
                  convertUsdToVnpayAmounts(totalUsd, env.VNPAY_EXCHANGE_RATE_USD_TO_VND).amountVnd,
              );

        return {
            orderCode: order.orderCode,
            orderStatus: order.orderStatus as unknown as OrderStatus,
            paymentStatus: order.paymentStatus as unknown as PaymentStatus,
            trackingCode: order.trackingCode ?? null,
            country: order.country ?? null,
            totalAmountUsd: totalUsd,
            totalAmountVnd: totalVnd,
            itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
            createdAt: order.createdAt.toISOString(),
            reservationExpiresAt: order.reservationExpiresAt
                ? order.reservationExpiresAt.toISOString()
                : null,
            cancelReason: (order.cancelReason as unknown as OrderCancelReason) ?? null,
            items: order.items.map((item) => ({
                productName: item.productNameSnapshot,
                quantity: item.quantity,
                unitPriceUsd: item.unitPrice.toFixed(2),
            })),
        };
    }
}
