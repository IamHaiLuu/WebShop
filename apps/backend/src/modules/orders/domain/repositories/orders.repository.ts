import {
    AdminOrderOverrideInventoryAction,
    OrderCancelReason,
    OrderDto,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
    PublicOrderTrackingDto,
} from '@webshop/contracts';

export const ORDERS_REPOSITORY = Symbol('ORDERS_REPOSITORY');

export interface AdminOrderOverrideInput {
    address?: string;
    country?: string;
    postalCode?: string;
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    cancelReason?: OrderCancelReason | null;
    vnpayTransactionId?: string | null;
    shippingFeeUsd?: string;
    totalAmount?: string;
    inventoryAction?: AdminOrderOverrideInventoryAction;
    overrideReason: string;
}

export interface AdminOrderOverrideResult {
    order: OrderDto;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    inventoryChanged: boolean;
}

export interface CreateOrderPersistenceInput {
    userId: number;
    orderCode: string;
    address: string;
    country: string;
    postalCode: string;
    shippingFeeUsd?: string;
    couponCode?: string;
    customerNote?: string;
    provider: PaymentProviderCode;
    exchangeRateUsdToVnd: number;
    reservationTtlMinutes: number;
    allowPriceSync?: boolean;
    expectedTotalUsd?: string;
    idempotencyKey?: string;
}

export interface CreatedOrderAndPayment {
    order: OrderDto;
    paymentId: string;
    transactionRef: string;
    provider: PaymentProviderCode;
    reusedIdempotentOrder?: boolean;
}

export interface PendingOrderContinuationContext {
    order: OrderDto;
    paymentId: string;
    transactionRef: string;
    provider: PaymentProviderCode;
    amountUsd: string;
    amountVnd: number;
    reservationExpiresAt: Date;
}

export interface OrdersRepository {
    createCheckoutOrderAtomically(
        input: CreateOrderPersistenceInput,
    ): Promise<CreatedOrderAndPayment>;
    findByUserId(userId: number): Promise<OrderDto[]>;
    findById(orderId: number): Promise<OrderDto | null>;
    findAllPaginated(params: {
        page: number;
        limit: number;
        paymentStatus?: PaymentStatus;
        orderStatus?: OrderStatus;
        search?: string;
    }): Promise<{ items: OrderDto[]; totalItems: number }>;
    updateOrderStatus(
        orderId: number,
        orderStatus: OrderStatus,
        actorUserId: number,
    ): Promise<OrderDto>;
    adminOverrideOrder(
        orderId: number,
        input: AdminOrderOverrideInput,
        actorUserId: number,
    ): Promise<AdminOrderOverrideResult>;
    updateSupportNote(
        orderId: number,
        input: { trackingCode?: string | null; internalNote?: string | null },
    ): Promise<OrderDto>;
    getValidContinuationContext(orderId: number): Promise<PendingOrderContinuationContext>;
    cancelPendingOrderByCustomer(orderId: number, userId: number): Promise<OrderDto>;
    findByCodeAndEmailForTracking(
        orderCode: string,
        email: string,
    ): Promise<PublicOrderTrackingDto | null>;
}
