import {
    ForbiddenException,
    Inject,
    Injectable,
    NotFoundException,
    Optional,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import {
    CheckoutQuoteDto,
    CheckoutResultDto,
    ContinuePaymentResultDto,
    OrderDto,
    OrderStatus,
    PaginatedData,
    PaymentProviderCode,
    PaymentStatus,
    PublicOrderTrackingDto,
    RoleCode,
} from '@webshop/contracts';
import {
    calculateCheckoutPricing,
    convertUsdToVnpayAmounts,
    isVietnamCountry,
} from '@webshop/shared-utils';
import { loadAppEnv } from '../../../../config/env.config';
import type { AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import { AppSettingsService } from '../../../app-settings/app-settings.module';
import { CartService } from '../../../cart/cart.module';
import { CouponsService } from '../../../coupons/coupons.module';
import { PaymentsService } from '../../../payments/payments.module';
import { ProductsService } from '../../../products/products.module';
import {
    ORDERS_REPOSITORY,
    type OrdersRepository,
} from '../../domain/repositories/orders.repository';
import {
    AdminOverrideOrderDto,
    ConfirmOrderRefundDto,
    CreateCheckoutDto,
    UpdateOrderSupportNoteDto,
} from '../dto/orders.dto';

@Injectable()
export class OrdersService {
    constructor(
        @Inject(ORDERS_REPOSITORY) private readonly ordersRepo: OrdersRepository,
        private readonly paymentsService: PaymentsService,
        private readonly productsService: ProductsService,
        private readonly redis: RedisService,
        private readonly auditLogs: AuditLogsService,
        @Optional() private readonly appSettings?: AppSettingsService,
        @Optional() private readonly cartService?: CartService,
        @Optional() private readonly couponsService?: CouponsService,
    ) {}

    private async getRuntimeCheckoutConfig() {
        const env = loadAppEnv();
        return this.appSettings
            ? this.appSettings.getRuntimeBusinessConfig()
            : {
                  domesticShippingFeeUsd: env.SHIPPING_FEE_VN_USD,
                  internationalShippingFeeUsd: env.SHIPPING_FEE_INTL_USD,
                  exchangeRateUsdToVnd: env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
                  orderReservationTtlMinutes: env.ORDER_RESERVATION_TTL_MINUTES,
                  lowStockThreshold: 5,
              };
    }

    async getCheckoutQuote(
        userId: number,
        countryInput?: string,
        couponCodeInput?: string,
    ): Promise<CheckoutQuoteDto> {
        const country = countryInput?.trim() || 'Vietnam';
        const [cart, runtimeCfg] = await Promise.all([
            this.cartService
                ? this.cartService.getCart(userId)
                : Promise.resolve({
                      items: [],
                      totalQuantity: 0,
                      totalAmount: '0.00',
                      totalAmountNumber: 0,
                      currency: 'USD',
                  }),
            this.getRuntimeCheckoutConfig(),
        ]);

        let appliedCouponCode: string | null = null;
        let couponDiscountUsd = '0.00';
        let couponMessage: string | null = null;

        const trimmedCoupon = couponCodeInput?.trim();
        if (trimmedCoupon && this.couponsService && cart.items.length > 0) {
            const evalRes = await this.couponsService.validateForSubtotal(
                trimmedCoupon,
                cart.totalAmount,
            );
            couponMessage = evalRes.message;
            if (evalRes.valid) {
                appliedCouponCode = evalRes.code;
                couponDiscountUsd = evalRes.discountUsd;
            }
        }

        const pricing = calculateCheckoutPricing(
            cart.totalAmount,
            country,
            {
                exchangeRateUsdToVnd: runtimeCfg.exchangeRateUsdToVnd,
                domesticShippingFeeUsd: runtimeCfg.domesticShippingFeeUsd,
                internationalShippingFeeUsd: runtimeCfg.internationalShippingFeeUsd,
            },
            couponDiscountUsd,
        );

        return {
            country,
            isDomesticVietnam: pricing.isDomesticVietnam,
            currency: cart.currency,
            subtotalUsd: pricing.subtotalUsd,
            discountUsd: pricing.discountUsd,
            couponCode: appliedCouponCode,
            couponMessage,
            shippingFeeUsd: pricing.shippingFeeUsd,
            totalUsd: pricing.totalUsd,
            exchangeRateUsdToVnd: pricing.exchangeRateUsdToVnd,
            subtotalVnd: pricing.subtotalVnd,
            discountVnd: pricing.discountVnd,
            shippingFeeVnd: pricing.shippingFeeVnd,
            totalVnd: pricing.totalVnd,
            vnpAmountMinor: pricing.vnpAmountMinor,
            totalQuantity: cart.totalQuantity,
            items: cart.items.map((item) => ({
                productId: item.productId,
                productName: item.product.name,
                imageUrl: item.product.imageUrl,
                thumbnailUrl: item.product.thumbnailUrl,
                quantity: item.quantity,
                unitPriceUsd: item.unitPrice,
                subtotalUsd: item.subtotal,
                lineAmountVnd: convertUsdToVnpayAmounts(item.subtotal, pricing.exchangeRateUsdToVnd)
                    .amountVnd,
                liveStock: item.product.quantity,
                available: item.product.available,
            })),
        };
    }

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
        const runtimeCfg = await this.getRuntimeCheckoutConfig();
        const effectiveProvider = dto.provider ?? loadAppEnv().PAYMENT_DEFAULT_PROVIDER;
        const isCod = effectiveProvider === PaymentProviderCode.COD;
        const providerCode = isCod
            ? PaymentProviderCode.COD
            : this.paymentsService.resolveProvider(dto.provider).providerCode;
        const orderCode = this.generateOrderCode();
        const country = dto.country?.trim() || 'Vietnam';
        const shippingFeeUsd = (
            isVietnamCountry(country)
                ? runtimeCfg.domesticShippingFeeUsd
                : runtimeCfg.internationalShippingFeeUsd
        ).toFixed(2);

        const created = await this.ordersRepo.createCheckoutOrderAtomically({
            userId: user.userId,
            orderCode,
            address: dto.address.trim(),
            country,
            postalCode: dto.postalCode?.trim() || '',
            shippingFeeUsd,
            couponCode: dto.couponCode?.trim() || undefined,
            customerNote: dto.customerNote?.trim() || undefined,
            provider: providerCode,
            exchangeRateUsdToVnd: runtimeCfg.exchangeRateUsdToVnd,
            reservationTtlMinutes: runtimeCfg.orderReservationTtlMinutes,
            allowPriceSync: Boolean(dto.confirmPriceChange),
            expectedTotalUsd: dto.expectedTotalUsd?.trim() || undefined,
            idempotencyKey,
        });

        const paymentUrl =
            created.provider === PaymentProviderCode.COD
                ? `/order/detail/${created.order.id}?placed=cod`
                : this.paymentsService.buildPaymentUrlForOrder({
                      providerCode: created.provider,
                      orderId: created.order.id,
                      orderCode: created.order.orderCode,
                      paymentId: created.paymentId,
                      transactionRef: created.transactionRef,
                      amountUsd: created.order.totalAmount,
                      expiresAt: created.order.reservationExpiresAt
                          ? new Date(created.order.reservationExpiresAt)
                          : undefined,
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
                    shippingFeeUsd,
                    couponCode: created.order.couponCode ?? null,
                    discountAmount: created.order.discountAmount ?? '0.00',
                    totalAmountUsd: created.order.totalAmount,
                    totalAmountVnd: created.order.totalAmountVnd,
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

    async continuePayment(
        orderId: number,
        requester: AuthenticatedSessionUser,
        clientIp: string,
    ): Promise<ContinuePaymentResultDto> {
        const existing = await this.getOrderById(orderId, requester);
        const ctx = await this.ordersRepo.getValidContinuationContext(existing.id);

        const paymentUrl = this.paymentsService.buildPaymentUrlForOrder({
            providerCode: ctx.provider,
            orderId: ctx.order.id,
            orderCode: ctx.order.orderCode,
            paymentId: ctx.paymentId,
            transactionRef: ctx.transactionRef,
            amountUsd: ctx.amountUsd,
            amountVndOverride: ctx.amountVnd,
            expiresAt: ctx.reservationExpiresAt,
            clientIp,
        });

        return {
            orderId: ctx.order.id,
            orderCode: ctx.order.orderCode,
            paymentId: ctx.paymentId,
            provider: ctx.provider,
            amountUsd: ctx.amountUsd,
            amountVnd: String(ctx.amountVnd),
            reservationExpiresAt: ctx.reservationExpiresAt.toISOString(),
            paymentUrl,
        };
    }

    async confirmOrderRefund(
        orderId: number,
        dto: ConfirmOrderRefundDto,
        actor: AuthenticatedSessionUser,
        clientIp?: string,
    ): Promise<OrderDto> {
        await this.paymentsService.executeOrConfirmOrderRefund({
            orderId,
            actor,
            externalRefundTransactionId: dto.externalRefundTransactionId,
            reason: dto.reason,
            clientIp,
        });
        const refreshed = await this.ordersRepo.findById(orderId);
        if (!refreshed) {
            throw new NotFoundException('Không tìm thấy đơn hàng sau khi xác nhận hoàn tiền.');
        }
        return refreshed;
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
        search?: string;
    }): Promise<PaginatedData<OrderDto>> {
        const page = Math.max(1, Number.isFinite(params.page) ? Number(params.page) : 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.isFinite(params.limit) ? Number(params.limit) : 20),
        );
        const search = params.search?.trim() || undefined;
        const { items, totalItems } = await this.ordersRepo.findAllPaginated({
            page,
            limit,
            paymentStatus: params.paymentStatus,
            orderStatus: params.orderStatus,
            search,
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
                cancelReason: updated.cancelReason ?? null,
            },
            ipAddress,
        });
        return updated;
    }

    async adminOverrideOrder(
        orderId: number,
        dto: AdminOverrideOrderDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<OrderDto> {
        const result = await this.ordersRepo.adminOverrideOrder(orderId, dto, actor.userId);
        await Promise.all([
            this.productsService.invalidateProductCaches(),
            this.redis.invalidateByPrefix('cache:dashboard:'),
        ]);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_ORDER_OVERRIDE',
            entityType: 'Order',
            entityId: orderId,
            metadata: {
                orderCode: result.order.orderCode,
                overrideReason: dto.overrideReason.trim(),
                inventoryAction: dto.inventoryAction ?? 'NONE',
                inventoryChanged: result.inventoryChanged,
                before: result.before,
                after: result.after,
            },
            ipAddress,
        });
        return result.order;
    }

    async updateSupportNote(
        orderId: number,
        dto: UpdateOrderSupportNoteDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<OrderDto> {
        const updated = await this.ordersRepo.updateSupportNote(orderId, dto);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ORDER_SUPPORT_NOTE_UPDATED',
            entityType: 'Order',
            entityId: orderId,
            metadata: {
                orderCode: updated.orderCode,
                trackingCode: updated.trackingCode ?? null,
                hasInternalNote: Boolean(updated.internalNote),
            },
            ipAddress,
        });
        return updated;
    }

    async cancelPendingOrderByCustomer(
        orderId: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<OrderDto> {
        const cancelled = await this.ordersRepo.cancelPendingOrderByCustomer(orderId, actor.userId);
        await Promise.all([
            this.productsService.invalidateProductCaches(),
            this.redis.invalidateByPrefix('cache:dashboard:'),
        ]);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'CUSTOMER_ORDER_CANCELLED',
            entityType: 'Order',
            entityId: orderId,
            metadata: {
                orderCode: cancelled.orderCode,
                cancelReason: cancelled.cancelReason ?? null,
            },
            ipAddress,
        });
        return cancelled;
    }

    async trackOrderPublic(orderCode: string, email: string): Promise<PublicOrderTrackingDto> {
        const result = await this.ordersRepo.findByCodeAndEmailForTracking(orderCode, email);
        if (!result) {
            throw new NotFoundException(
                'Không tìm thấy đơn hàng khớp với mã đơn và email này. Vui lòng kiểm tra lại.',
            );
        }
        return result;
    }
}
