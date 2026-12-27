import { OrderDto, OrderStatus, PaymentProviderCode, PaymentStatus } from '@webshop/contracts';

export const ORDERS_REPOSITORY = Symbol('ORDERS_REPOSITORY');

export interface CreateOrderPersistenceInput {
    userId: number;
    orderCode: string;
    address: string;
    country: string;
    postalCode: string;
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
    }): Promise<{ items: OrderDto[]; totalItems: number }>;
    updateOrderStatus(
        orderId: number,
        orderStatus: OrderStatus,
        actorUserId: number,
    ): Promise<OrderDto>;
}
