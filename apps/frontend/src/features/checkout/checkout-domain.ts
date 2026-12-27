import { AuthSessionDto, CartItemDto, CheckoutResultDto } from '@webshop/contracts';
import {
    calculateCheckoutPricing,
    CheckoutPricingBreakdown,
    convertUsdToVnpayAmounts,
} from '@webshop/shared-utils';
import { ApiClientError } from '../../lib/api-client';

export type CheckoutSessionConfig = AuthSessionDto['checkoutConfig'];

export interface CheckoutQuoteWithLines extends CheckoutPricingBreakdown {
    lineItemsVnd: Array<{
        item: CartItemDto;
        lineAmountVnd: number;
    }>;
}

export function createCheckoutIdempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `ws-chk-${crypto.randomUUID()}`;
    }
    return `ws-chk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function computeCheckoutQuote(
    items: CartItemDto[],
    cartSubtotalUsd: string,
    country: string,
    checkoutConfig?: CheckoutSessionConfig,
): CheckoutQuoteWithLines {
    const pricing = calculateCheckoutPricing(cartSubtotalUsd, country, {
        exchangeRateUsdToVnd: checkoutConfig?.exchangeRateUsdToVnd ?? 25000,
        domesticShippingFeeUsd: checkoutConfig?.domesticShippingFeeUsd ?? '0.00',
        internationalShippingFeeUsd: checkoutConfig?.internationalShippingFeeUsd ?? '15.00',
    });

    const lineItemsVnd = items.map((item) => ({
        item,
        lineAmountVnd: convertUsdToVnpayAmounts(item.subtotal, pricing.exchangeRateUsdToVnd)
            .amountVnd,
    }));

    return {
        ...pricing,
        lineItemsVnd,
    };
}

export function buildCheckoutFingerprint(params: {
    address: string;
    country: string;
    postalCode: string;
    totalUsd: string;
    items: Array<{ productId: number; quantity: number }>;
}): string {
    const itemsSig = params.items
        .map((i) => `${i.productId}x${i.quantity}`)
        .sort()
        .join(',');
    return [
        params.address.trim(),
        params.country.trim(),
        params.postalCode.trim(),
        params.totalUsd,
        itemsSig,
    ].join('|');
}

export function validateCheckoutInput(params: {
    itemCount: number;
    address: string;
}): { valid: true } | { valid: false; warningMessage: string } {
    if (params.itemCount <= 0) {
        return { valid: false, warningMessage: 'Giỏ hàng trống!' };
    }
    if (!params.address.trim() || params.address.trim().length < 3) {
        return { valid: false, warningMessage: 'Vui lòng nhập địa chỉ giao hàng!' };
    }
    return { valid: true };
}

export interface ClassifiedCheckoutError {
    kind: 'PRICE_CHANGED' | 'NETWORK_OR_TIMEOUT' | 'CLIENT_REJECTED';
    message: string;
    shouldRotateIdempotencyKey: boolean;
    shouldRefreshCart: boolean;
}

export function classifyCheckoutError(err: unknown): ClassifiedCheckoutError {
    if (err instanceof ApiClientError) {
        if (err.statusCode === 409) {
            return {
                kind: 'PRICE_CHANGED',
                message: err.message,
                shouldRotateIdempotencyKey: true,
                shouldRefreshCart: true,
            };
        }
        if (err.statusCode >= 500 || err.statusCode === 408) {
            return {
                kind: 'NETWORK_OR_TIMEOUT',
                message:
                    err.message ||
                    'Máy chủ thanh toán phản hồi chậm. Bạn có thể bấm thanh toán lại an toàn (không tạo trùng đơn).',
                shouldRotateIdempotencyKey: false,
                shouldRefreshCart: false,
            };
        }
        return {
            kind: 'CLIENT_REJECTED',
            message: err.message || 'Thông tin đơn hàng chưa hợp lệ.',
            shouldRotateIdempotencyKey: true,
            shouldRefreshCart: false,
        };
    }

    return {
        kind: 'NETWORK_OR_TIMEOUT',
        message:
            'Kết nối mạng bị gián đoạn khi gửi đơn hàng. Bạn có thể bấm thanh toán lại an toàn mà không lo bị tạo trùng đơn.',
        shouldRotateIdempotencyKey: false,
        shouldRefreshCart: false,
    };
}

export interface SubmitCheckoutAttemptParams {
    address: string;
    country: string;
    postalCode: string;
    confirmPriceChange: boolean;
    expectedTotalUsd: string;
    idempotencyKey: string;
}

export type CheckoutSubmitExecutor = (
    payload: SubmitCheckoutAttemptParams,
    idempotencyKey: string,
) => Promise<CheckoutResultDto>;
