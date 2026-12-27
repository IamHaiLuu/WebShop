import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
    CheckoutResultDto,
    OrderDto,
    OrderStatus,
    PaginatedData,
    PaymentStatus,
    RoleCode,
} from '@webshop/contracts';
import { loadAppEnv } from '../../../../config/env.config';
import type { AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import { PaymentsService } from '../../../payments/payments.module';
import { ProductsService } from '../../../products/products.module';
import {
    ORDERS_REPOSITORY,
    type OrdersRepository,
} from '../../domain/repositories/orders.repository';
import { CreateCheckoutDto } from '../dto/orders.dto';

@Injectable()
export class OrdersService {
    constructor(
        @Inject(ORDERS_REPOSITORY) private readonly ordersRepo: OrdersRepository,
        private readonly paymentsService: PaymentsService,
        private readonly productsService: ProductsService,
        private readonly redis: RedisService,
        private readonly auditLogs: AuditLogsService,
    ) {}

    private generateOrderCode(): string {
        const now = new Date();
        const ymd = now.toISOString().slice(0, 10).replace(/-/g, '');
        const suffix = randomBytes(3).toString('hex').toUpperCase();
        return `WS-${ymd}-${suffix}`;
    }

    async checkout(
        user: AuthenticatedSessionUser,
        dto: CreateCheckoutDto,
        clientIp: string,
        idempotencyKey?: string,
    ): Promise<CheckoutResultDto> {
        const env = loadAppEnv();
        const resolvedProvider = this.paymentsService.resolveProvider(dto.provider);
        const orderCode = this.generateOrderCode();

        const created = await this.ordersRepo.createCheckoutOrderAtomically({
            userId: user.userId,
            orderCode,
            address: dto.address.trim(),
            country: dto.country?.trim() || 'Vietnam',
            postalCode: dto.postalCode?.trim() || '',
            provider: resolvedProvider.providerCode,
            exchangeRateUsdToVnd: env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
            reservationTtlMinutes: env.ORDER_RESERVATION_TTL_MINUTES,
            allowPriceSync: Boolean(dto.confirmPriceChange),
            expectedTotalUsd: dto.expectedTotalUsd?.trim() || undefined,
            idempotencyKey,
        });

        const paymentUrl = this.paymentsService.buildPaymentUrlForOrder({
            providerCode: created.provider,
            orderId: created.order.id,
            orderCode: created.order.orderCode,
            paymentId: created.paymentId,
            transactionRef: created.transactionRef,
            amountUsd: created.order.totalAmount,
            clientIp,
        });

        if (!created.reusedIdempotentOrder) {
            await Promise.all([
                this.productsService.invalidateProductCaches(),
                this.redis.invalidateByPrefix('cache:dashboard:'),
            ]);
            await this.auditLogs.record({
                actorUserId: user.userId,
                action: 'ORDER_CHECKOUT_CREATED',
                entityType: 'Order',
                entityId: created.order.id,
                metadata: {
                    orderCode: created.order.orderCode,
                    totalAmountUsd: created.order.totalAmount,
                    provider: created.provider,
                },
                ipAddress: clientIp,
            });
        }

        return {
            order: created.order,
            paymentId: created.paymentId,
            provider: created.provider,
            paymentUrl,
        };
    }

    async getMyOrders(userId: number): Promise<OrderDto[]> {
        return this.ordersRepo.findByUserId(userId);
    }

    async getOrderById(orderId: number, requester: AuthenticatedSessionUser): Promise<OrderDto> {
        const order = await this.ordersRepo.findById(orderId);
        if (!order) {
            throw new NotFoundException('Không tìm thấy đơn hàng.');
        }

        const isAdminOrStaff =
            requester.roles.includes(RoleCode.ADMIN) || requester.roles.includes(RoleCode.STAFF);
        if (!isAdminOrStaff && order.userId !== requester.userId) {
            throw new ForbiddenException(
                'Bạn không có quyền truy cập đơn hàng của khách hàng khác.',
            );
        }

        return order;
    }

    async listAllOrders(params: {
        page?: number;
        limit?: number;
        paymentStatus?: PaymentStatus;
        orderStatus?: OrderStatus;
    }): Promise<PaginatedData<OrderDto>> {
        const page = Math.max(1, params.page ?? 1);
        const limit = Math.min(100, Math.max(1, params.limit ?? 20));
        const { items, totalItems } = await this.ordersRepo.findAllPaginated({
            page,
            limit,
            paymentStatus: params.paymentStatus,
            orderStatus: params.orderStatus,
        });

        return {
            items,
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }

    async updateStatusByStaff(
        orderId: number,
        orderStatus: OrderStatus,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<OrderDto> {
        const updated = await this.ordersRepo.updateOrderStatus(orderId, orderStatus, actor.userId);
        await Promise.all([
            this.productsService.invalidateProductCaches(),
            this.redis.invalidateByPrefix('cache:dashboard:'),
        ]);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ORDER_STATUS_UPDATED',
            entityType: 'Order',
            entityId: orderId,
            metadata: {
                orderStatus: updated.orderStatus,
                paymentStatus: updated.paymentStatus,
            },
            ipAddress,
        });
        return updated;
    }
}
