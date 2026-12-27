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
import { OrderDto, OrderStatus, PaymentProviderCode, PaymentStatus } from '@webshop/contracts';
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

    async createCheckoutOrderAtomically(
        input: CreateOrderPersistenceInput,
    ): Promise<CreatedOrderAndPayment> {
        // Pre-flight check for price change BEFORE starting stock-reservation transaction
        // so if a product price changed while sitting in the cart, we synchronize cart_items.unit_price
        // and alert the customer with 409 Conflict instead of charging an unexpected amount!
        const preCart = await this.prisma.cart.findUnique({
            where: { userId: input.userId },
            include: {
                items: {
                    include: { product: true },
                },
            },
        });

        if (!preCart || preCart.items.length === 0) {
            throw new BadRequestException('Giỏ hàng đang trống!');
        }

        if (!input.allowPriceSync) {
            const changedPriceItems = preCart.items.filter(
                (ci) => !ci.product.deletedAt && !ci.unitPrice.equals(ci.product.price),
            );
            if (changedPriceItems.length > 0) {
                await Promise.all(
                    changedPriceItems.map((ci) =>
                        this.prisma.cartItem.update({
                            where: { id: ci.id },
                            data: { unitPrice: ci.product.price },
                        }),
                    ),
                );
                throw new ConflictException(
                    'Giá một số sản phẩm trong giỏ hàng vừa được cập nhật. Vui lòng kiểm tra lại tổng tiền và xác nhận đặt hàng.',
                );
            }
        }

        return this.prisma.$transaction(async (tx) => {
            const cart = await tx.cart.findUnique({
                where: { userId: input.userId },
                include: {
                    items: {
                        orderBy: { productId: 'asc' }, // Deterministic lock ordering avoids deadlocks
                    },
                },
            });

            if (!cart || cart.items.length === 0) {
                throw new BadRequestException('Giỏ hàng đang trống!');
            }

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

            for (const item of cart.items) {
                const reserved = await this.inventoryService.reserveStockInTx(
                    tx,
                    item.productId,
                    item.quantity,
                );
                const unitPrice = new Prisma.Decimal(reserved.price.toString());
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

            // Clear purchased cart items inside the same atomic transaction
            await tx.cartItem.deleteMany({
                where: { cartId: cart.id },
            });

            const createdPayment = createdOrder.payments[0];
            return {
                order: toOrderDto(createdOrder),
                paymentId: createdPayment.id,
                transactionRef: createdPayment.transactionRef,
                provider: input.provider,
            };
        });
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
        orderStatus: OrderStatus,
        actorUserId: number,
    ): Promise<OrderDto> {
        const updated = await this.prisma.$transaction(async (tx) => {
            const existing = await tx.order.findUnique({ where: { id: orderId } });
            if (!existing) {
                throw new NotFoundException('Không tìm thấy đơn hàng.');
            }

            if (orderStatus === OrderStatus.CANCELLED) {
                await this.inventoryService.releaseOrderReservationInTx(
                    tx,
                    orderId,
                    `Order cancelled by staff/admin #${actorUserId}`,
                    actorUserId,
                );
            }

            return tx.order.update({
                where: { id: orderId },
                data: {
                    orderStatus: orderStatus as unknown as OrderStatusEnum,
                    ...(orderStatus === OrderStatus.CANCELLED &&
                    existing.paymentStatus === PaymentStatusEnum.PENDING
                        ? { paymentStatus: PaymentStatusEnum.CANCELLED }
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
