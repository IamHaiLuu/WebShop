import {
    CartDto,
    CheckoutQuoteDto,
    CheckoutRequestPayload,
    CheckoutResultDto,
    ContinuePaymentResultDto,
    CouponValidationResultDto,
    MockPaymentContextDto,
    OrderDto,
    PublicOrderTrackingDto,
    WishlistDto,
} from '@webshop/contracts';
import { apiFetch } from '../lib/api-client';

export type { MockPaymentContextDto } from '@webshop/contracts';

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

    getCheckoutQuote: (country: string, couponCode?: string) => {
        const qs = new URLSearchParams({ country });
        if (couponCode?.trim()) {
            qs.set('couponCode', couponCode.trim());
        }
        return apiFetch<CheckoutQuoteDto>(`/orders/quote?${qs.toString()}`, {
            cache: 'no-store',
        });
    },

    validateCoupon: (code: string, subtotalUsd?: string) =>
        apiFetch<CouponValidationResultDto>('/coupons/validate', {
            method: 'POST',
            body: { code, ...(subtotalUsd ? { subtotalUsd } : {}) },
        }),

    checkout: (payload: CheckoutRequestPayload, idempotencyKey?: string) => {
        const effectiveKey = idempotencyKey ?? payload.idempotencyKey;
        return apiFetch<CheckoutResultDto>('/orders/checkout', {
            method: 'POST',
            headers: effectiveKey ? { 'Idempotency-Key': effectiveKey } : undefined,
            body: payload,
        });
    },

    getMyOrders: () => apiFetch<OrderDto[]>('/orders/my', { cache: 'no-store' }),

    getOrderDetail: (id: number | string) =>
        apiFetch<OrderDto>(`/orders/${encodeURIComponent(String(id))}`, {
            cache: 'no-store',
        }),

    continueOrderPayment: (id: number | string) =>
        apiFetch<ContinuePaymentResultDto>(`/orders/${encodeURIComponent(String(id))}/pay`, {
            method: 'POST',
        }),

    cancelMyPendingOrder: (id: number | string) =>
        apiFetch<OrderDto>(`/orders/${encodeURIComponent(String(id))}/cancel`, {
            method: 'POST',
        }),

    trackOrderPublic: (orderCode: string, email: string) =>
        apiFetch<PublicOrderTrackingDto>(
            `/orders/track?orderCode=${encodeURIComponent(orderCode.trim())}&email=${encodeURIComponent(email.trim())}`,
            { cache: 'no-store' },
        ),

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
