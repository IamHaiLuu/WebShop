import {
    CartDto,
    CheckoutResultDto,
    ContinuePaymentResultDto,
    OrderDto,
    PaymentProviderCode,
    WishlistDto,
} from '@webshop/contracts';
import { apiFetch } from '../lib/api-client';

export interface MockPaymentContextDto {
    paymentId: string;
    transactionRef: string;
    status: string;
    orderId: number;
    orderCode: string;
    amountUsd: string;
    amountVnd: string;
    exchangeRateUsdToVnd: number;
}

export const shoppingApi = {
    getCart: () => apiFetch<CartDto>('/cart', { cache: 'no-store' }),

    addToCart: (productId: number, quantity = 1) =>
        apiFetch<CartDto>('/cart/items', {
            method: 'POST',
            body: { productId, quantity },
        }),

    updateCartQuantity: (productId: number, quantity: number) =>
        apiFetch<CartDto>(`/cart/items/${productId}`, {
            method: 'PATCH',
            body: { quantity },
        }),

    removeFromCart: (productId: number) =>
        apiFetch<CartDto>(`/cart/items/${productId}`, {
            method: 'DELETE',
        }),

    clearCart: () =>
        apiFetch<CartDto>('/cart', {
            method: 'DELETE',
        }),

    getWishlist: () => apiFetch<WishlistDto>('/wishlist', { cache: 'no-store' }),

    toggleWishlist: (productId: number) =>
        apiFetch<{ isFavorite: boolean; message: string }>(`/wishlist/${productId}/toggle`, {
            method: 'POST',
        }),

    removeWishlist: (productId: number) =>
        apiFetch<{ isFavorite: boolean; message: string }>(`/wishlist/${productId}`, {
            method: 'DELETE',
        }),

    checkout: (
        payload: {
            address: string;
            country?: string;
            postalCode?: string;
            provider?: PaymentProviderCode;
            confirmPriceChange?: boolean;
            expectedTotalUsd?: string;
            idempotencyKey?: string;
        },
        idempotencyKey?: string,
    ) => {
        const effectiveKey = idempotencyKey ?? payload.idempotencyKey;
        return apiFetch<CheckoutResultDto>('/orders/checkout', {
            method: 'POST',
            headers: effectiveKey ? { 'Idempotency-Key': effectiveKey } : undefined,
            body: payload,
        });
    },

    getMyOrders: (cookieHeader?: string) =>
        apiFetch<OrderDto[]>('/orders/my', { cache: 'no-store', cookieHeader }),

    getOrderDetail: (id: number | string, cookieHeader?: string) =>
        apiFetch<OrderDto>(`/orders/${encodeURIComponent(String(id))}`, {
            cache: 'no-store',
            cookieHeader,
        }),

    continueOrderPayment: (id: number | string) =>
        apiFetch<ContinuePaymentResultDto>(`/orders/${encodeURIComponent(String(id))}/pay`, {
            method: 'POST',
        }),

    getMockPaymentContext: (transactionRef: string) =>
        apiFetch<MockPaymentContextDto>(`/payments/mock/${encodeURIComponent(transactionRef)}`, {
            cache: 'no-store',
        }),

    completeMockPayment: (transactionRef: string, outcome: 'SUCCESS' | 'FAILED') =>
        apiFetch<{ status: string; redirectUrl: string; message: string }>(
            `/payments/mock/${encodeURIComponent(transactionRef)}/complete`,
            {
                method: 'POST',
                body: { outcome },
            },
        ),
};
