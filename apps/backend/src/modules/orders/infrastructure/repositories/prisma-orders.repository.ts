import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
    InventoryTxTypeEnum,
    OrderStatusEnum,
    PaymentProviderEnum,
    PaymentStatusEnum,
    Prisma,
} from '@prisma/client';
import {
    getAllowedNextOrderStatuses,
    OrderDto,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
} from '@webshop/contracts';
import { convertUsdToVnpayAmounts } from '@webshop/shared-utils';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { InventoryService } from '../../../inventory/inventory.module';
import { resolveProductImageUrls } from '../../../products/product.mapper';
import {
    CreatedOrderAndPayment,
    CreateOrderPersistenceInput,
    OrdersRepository,
} from '../../domain/repositories/orders.repository';

type OrderFullPayload = Prisma.OrderGetPayload<{
    include: {
        user: { select: { id: true; username: true; fullname: true; email: true } };
        items: true;
        payments: true;
    };
}>;

interface LockedProductCheckRow {
    id: number;
    name: string;
    price: Prisma.Decimal;
    quantity: number;
    available: boolean;
    deleted_at: Date | null;
}

export function toOrderDto(order: OrderFullPayload): OrderDto {
    const totalStr = order.totalAmount.toFixed(2);
    return {
        id: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        username: order.user.username,
        customerFullname: order.user.fullname,
        customerEmail: order.user.email,
        address: order.address,
        country: order.country,
        postalCode: order.postalCode,
        orderStatus: order.orderStatus as unknown as OrderStatus,
        paymentStatus: order.paymentStatus as unknown as PaymentStatus,
        currency: order.currency,
        totalAmount: totalStr,
        totalAmountNumber: Number(totalStr),
        vnpayTransactionId: order.vnpayTransactionId,
        createDate: order.createdAt.toISOString().slice(0, 10),
        createdAt: order.createdAt.toISOString(),
        items: order.items.map((it) => {
            const unitStr = it.unitPrice.toFixed(2);
            const lineStr = it.lineTotal.toFixed(2);
            return {
                id: it.id,
                productId: it.productId,
                productNameSnapshot: it.productNameSnapshot,
                productImageSnapshot: it.productImageSnapshot,
                unitPrice: unitStr,
                unitPriceNumber: Number(unitStr),
                quantity: it.quantity,
                lineTotal: lineStr,
                lineTotalNumber: Number(lineStr),
            };
        }),
        payments: order.payments.map((p) => ({
            id: p.id,
            provider: p.provider as unknown as PaymentProviderCode,
            status: p.status as unknown as PaymentStatus,
            transactionRef: p.transactionRef,
            externalTransactionId: p.externalTransactionId,
            amountUsd: p.amountUsd.toFixed(2),
            exchangeRateUsdToVnd: p.exchangeRateUsdToVnd
                ? Number(p.exchangeRateUsdToVnd.toFixed(2))
                : null,
            amountVnd: p.amountVnd ? p.amountVnd.toFixed(0) : null,
            responseCode: p.responseCode,
            paidAt: p.paidAt ? p.paidAt.toISOString() : null,
            createdAt: p.createdAt.toISOString(),
        })),
    };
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
        // Fast-path idempotency check before entering row lock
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

        const txOutcome = await this.prisma.$transaction(async (tx) => {
            // 1. Lock the user's cart row (`FOR UPDATE`) so concurrent checkout requests for the same user
            //    strictly serialize and CANNOT read the same cart before it is cleared.
            const lockedCarts = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "carts"
        WHERE "user_id" = ${input.userId}
        FOR UPDATE
      `;

            // 2. Re-check idempotency INSIDE the cart lock in case a concurrent identical request just committed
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
                orderBy: { productId: 'asc' }, // Canonical ascending product lock order prevents deadlocks
            });

            if (cartItems.length === 0) {
                throw new BadRequestException('Giỏ hàng đang trống!');
            }

            // 3. Lock target product rows IN-TRANSACTION (`FOR UPDATE`) and re-verify live prices
            //    BEFORE reserving stock or creating any order.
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

            let lockedTotalUsd = new Prisma.Decimal(0);
            const mismatchedCartItems: Array<{ cartItemId: string; newPrice: Prisma.Decimal }> = [];

            for (const ci of cartItems) {
                const prod = lockedProductsById.get(ci.productId)!;
                const livePrice = new Prisma.Decimal(prod.price.toString());
                lockedTotalUsd = lockedTotalUsd.add(livePrice.mul(ci.quantity));
                if (!ci.unitPrice.equals(livePrice)) {
                    mismatchedCartItems.push({ cartItemId: ci.id, newPrice: livePrice });
                }
            }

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

            // 4. Atomically reserve stock and double-check returned price invariant
            let totalAmount = new Prisma.Decimal(0);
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

                // Defense-in-depth invariant: even if price mutated between calls or in a stubbed test,
                // NEVER silently create an order at an unconfirmed price!
                if (!input.allowPriceSync && !unitPrice.equals(item.unitPrice)) {
                    throw new ConflictException(
                        'Giá một số sản phẩm trong giỏ hàng vừa được cập nhật. Vui lòng kiểm tra lại tổng tiền và xác nhận đặt hàng.',
                    );
                }

                const lineTotal = unitPrice.mul(item.quantity);
                totalAmount = totalAmount.add(lineTotal);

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

            if (
                input.expectedTotalUsd !== undefined &&
                !new Prisma.Decimal(input.expectedTotalUsd).equals(totalAmount)
            ) {
                throw new ConflictException(
                    'Tổng tiền đơn hàng vừa thay đổi so với mức giá hiển thị. Vui lòng kiểm tra và xác nhận lại giá mới.',
                );
            }

            const reservationExpiresAt = new Date(
                Date.now() + input.reservationTtlMinutes * 60 * 1000,
            );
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
                    orderStatus: OrderStatusEnum.PENDING,
                    paymentStatus: PaymentStatusEnum.PENDING,
                    currency: 'USD',
                    totalAmount,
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
    }): Promise<{ items: OrderDto[]; totalItems: number }> {
        const skip = (params.page - 1) * params.limit;
        const where: Prisma.OrderWhereInput = {
            ...(params.paymentStatus
                ? { paymentStatus: params.paymentStatus as unknown as PaymentStatusEnum }
                : {}),
            ...(params.orderStatus
                ? { orderStatus: params.orderStatus as unknown as OrderStatusEnum }
                : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.order.count({ where }),
            this.prisma.order.findMany({
                where,
                skip,
                take: params.limit,
                orderBy: { createdAt: 'desc' },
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
            // Canonical lock order: 1. orders FOR UPDATE -> 2. payments FOR UPDATE -> 3. products FOR UPDATE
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
                throw new NotFoundException('Không tìm thấy đơn hàng.');
            }

            await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT "id", "status"::text
        FROM "payments"
        WHERE "order_id" = ${orderId}
        ORDER BY "created_at" ASC
        FOR UPDATE
      `;

            const currentOrder = lockedOrders[0];
            const currentOrderStatus = currentOrder.order_status as OrderStatus;
            const currentPaymentStatus = currentOrder.payment_status as PaymentStatus;

            if (currentOrderStatus === targetStatus) {
                throw new BadRequestException(`Đơn hàng đã ở trạng thái ${targetStatus}.`);
            }

            const allowedNext = getAllowedNextOrderStatuses(
                currentOrderStatus,
                currentPaymentStatus,
            );
            if (!allowedNext.includes(targetStatus)) {
                throw new BadRequestException(
                    `Chuyển trạng thái không hợp lệ: không thể chuyển đơn hàng từ ${currentOrderStatus} (thanh toán: ${currentPaymentStatus}) sang ${targetStatus}.`,
                );
            }

            let nextPaymentStatus: PaymentStatusEnum =
                currentPaymentStatus as unknown as PaymentStatusEnum;

            if (targetStatus === OrderStatus.CANCELLED) {
                if (currentPaymentStatus === PaymentStatus.PAID) {
                    // Paid order cancellation atomically transitions both order.paymentStatus & payments.status to REFUNDED
                    nextPaymentStatus = PaymentStatusEnum.REFUNDED;
                    await tx.payment.updateMany({
                        where: { orderId, status: PaymentStatusEnum.PAID },
                        data: { status: PaymentStatusEnum.REFUNDED },
                    });
                } else if (currentPaymentStatus === PaymentStatus.PENDING) {
                    // Unpaid order cancellation atomically transitions both order.paymentStatus & payments.status to CANCELLED
                    nextPaymentStatus = PaymentStatusEnum.CANCELLED;
                    await tx.payment.updateMany({
                        where: { orderId, status: PaymentStatusEnum.PENDING },
                        data: { status: PaymentStatusEnum.CANCELLED },
                    });
                } else {
                    // Clean up any remaining PENDING payment records defensively
                    await tx.payment.updateMany({
                        where: { orderId, status: PaymentStatusEnum.PENDING },
                        data: { status: PaymentStatusEnum.CANCELLED },
                    });
                }

                await this.inventoryService.releaseOrderReservationInTx(
                    tx,
                    orderId,
                    currentPaymentStatus === PaymentStatus.PAID
                        ? `Paid order cancelled & refunded by staff/admin #${actorUserId}`
                        : `Order cancelled by staff/admin #${actorUserId}`,
                    actorUserId,
                );
            }

            return tx.order.update({
                where: { id: orderId },
                data: {
                    orderStatus: targetStatus as unknown as OrderStatusEnum,
                    paymentStatus: nextPaymentStatus,
                    ...(targetStatus === OrderStatus.CANCELLED
                        ? { reservationExpiresAt: null }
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
}
