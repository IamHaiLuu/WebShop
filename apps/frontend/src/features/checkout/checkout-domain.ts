import { CheckoutRequestPayload, CheckoutResultDto } from '@webshop/contracts';
import { ApiClientError } from '../../lib/api-client';

export function createCheckoutIdempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `ws-chk-${crypto.randomUUID()}`;
    }
    return `ws-chk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export function buildCheckoutFingerprint(params: {
    address: string;
    country: string;
    postalCode: string;
    couponCode?: string;
    customerNote?: string;
    paymentMethod?: string;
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
        (params.couponCode ?? '').trim().toUpperCase(),
        (params.customerNote ?? '').trim(),
        params.paymentMethod ?? 'ONLINE',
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
    shouldRefreshQuote: boolean;
}

export function classifyCheckoutError(err: unknown): ClassifiedCheckoutError {
    if (err instanceof ApiClientError) {
        if (err.statusCode === 409) {
            return {
                kind: 'PRICE_CHANGED',
                message: err.message,
                shouldRotateIdempotencyKey: true,
                shouldRefreshQuote: true,
            };
        }
        if (err.statusCode >= 500 || err.statusCode === 408) {
            return {
                kind: 'NETWORK_OR_TIMEOUT',
                message:
                    err.message ||
                    'Máy chủ thanh toán phản hồi chậm. Bạn có thể bấm thanh toán lại an toàn (không tạo trùng đơn).',
                shouldRotateIdempotencyKey: false,
                shouldRefreshQuote: false,
            };
        }
        return {
            kind: 'CLIENT_REJECTED',
            message: err.message || 'Thông tin đơn hàng chưa hợp lệ.',
            shouldRotateIdempotencyKey: true,
            shouldRefreshQuote: false,
        };
    }

    return {
        kind: 'NETWORK_OR_TIMEOUT',
        message:
            'Kết nối mạng bị gián đoạn khi gửi đơn hàng. Bạn có thể bấm thanh toán lại an toàn mà không lo bị tạo trùng đơn.',
        shouldRotateIdempotencyKey: false,
        shouldRefreshQuote: false,
    };
}

export type CheckoutSubmitExecutor = (
    payload: CheckoutRequestPayload,
    idempotencyKey: string,
) => Promise<CheckoutResultDto>;
