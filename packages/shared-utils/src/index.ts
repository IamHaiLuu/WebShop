export function removeVietnameseAccents(input: string): string {
    if (!input) {
        return '';
    }
    return input
        .normalize('NFD')
        .replace(/[\u0300-\u036f]+/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .trim();
}

export function matchesIgnoringAccents(
    text: string | null | undefined,
    keyword: string | null | undefined,
): boolean {
    if (!keyword || !keyword.trim()) {
        return true;
    }
    if (!text) {
        return false;
    }
    const normalizedText = removeVietnameseAccents(text);
    const normalizedKeyword = removeVietnameseAccents(keyword);
    if (normalizedText.includes(normalizedKeyword)) {
        return true;
    }
    return normalizedText.replace(/\s+/g, '').includes(normalizedKeyword.replace(/\s+/g, ''));
}

/**
 * Formats USD decimal string or number into legacy display style "$1,234.56" or "1,234.56".
 */
export function formatUsdPrice(amount: string | number, includeSymbol = true): string {
    const numeric = typeof amount === 'string' ? Number(amount) : amount;
    const safeValue = Number.isFinite(numeric) ? numeric : 0;
    const formatted = safeValue.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return includeSymbol ? `$${formatted}` : formatted;
}

/**
 * Formats VND integer amount for Vietnamese checkout & VNPay display (e.g. "4.750.000 ₫" or "4,750,000 VND").
 */
export function formatVndAmount(amountVnd: number | string): string {
    const numeric = typeof amountVnd === 'string' ? Number(amountVnd) : amountVnd;
    const safeValue = Number.isFinite(numeric) ? Math.round(numeric) : 0;
    return `${safeValue.toLocaleString('vi-VN')} VND`;
}

/**
 * Converts USD decimal string/number to integer cents accurately without binary float drift.
 */
export function usdToCents(amountUsd: string | number): number {
    const str = typeof amountUsd === 'number' ? amountUsd.toFixed(4) : amountUsd.trim();
    const numeric = Number(str);
    if (!Number.isFinite(numeric) || numeric < 0) {
        throw new Error(`Invalid USD amount: ${String(amountUsd)}`);
    }
    return Math.round(numeric * 100);
}

/**
 * Converts USD amount to VND whole units and VNPay minor units (VND * 100) deterministically.
 */
export function convertUsdToVnpayAmounts(
    amountUsd: string | number,
    exchangeRateUsdToVnd: number,
): { amountUsdCents: number; amountVnd: number; vnpAmountMinor: number } {
    if (!Number.isFinite(exchangeRateUsdToVnd) || exchangeRateUsdToVnd <= 0) {
        throw new Error(`Invalid USD->VND exchange rate: ${String(exchangeRateUsdToVnd)}`);
    }
    const amountUsdCents = usdToCents(amountUsd);
    // amountVnd = round((amountUsdCents * exchangeRate) / 100)
    const amountVnd = Math.round((amountUsdCents * exchangeRateUsdToVnd) / 100);
    const vnpAmountMinor = amountVnd * 100;
    return {
        amountUsdCents,
        amountVnd,
        vnpAmountMinor,
    };
}

export interface CheckoutPricingConfig {
    exchangeRateUsdToVnd: number;
    domesticShippingFeeUsd: string | number;
    internationalShippingFeeUsd: string | number;
}

export interface CheckoutPricingBreakdown {
    isDomesticVietnam: boolean;
    subtotalUsd: string;
    discountUsd: string;
    shippingFeeUsd: string;
    totalUsd: string;
    exchangeRateUsdToVnd: number;
    subtotalVnd: number;
    discountVnd: number;
    shippingFeeVnd: number;
    totalVnd: number;
    vnpAmountMinor: number;
}

export function isVietnamCountry(country?: string | null): boolean {
    const normalized = removeVietnameseAccents(country ?? 'Vietnam').replace(/\s+/g, '');
    return normalized === '' || normalized === 'vietnam' || normalized === 'vn';
}

/**
 * Deterministic checkout pricing breakdown shared between Frontend Checkout preview and Backend Order creation.
 */
export function calculateCheckoutPricing(
    subtotalUsdInput: string | number,
    country: string | null | undefined,
    config: CheckoutPricingConfig,
    discountUsdInput: string | number = 0,
): CheckoutPricingBreakdown {
    const domestic = isVietnamCountry(country);
    const subtotalCents = usdToCents(subtotalUsdInput);
    const rawDiscountCents = usdToCents(discountUsdInput);
    const discountCents = Math.min(subtotalCents, Math.max(0, rawDiscountCents));
    const shippingCents = usdToCents(
        domestic ? config.domesticShippingFeeUsd : config.internationalShippingFeeUsd,
    );
    const totalCents = Math.max(0, subtotalCents - discountCents) + shippingCents;

    const subtotalUsd = (subtotalCents / 100).toFixed(2);
    const discountUsd = (discountCents / 100).toFixed(2);
    const shippingFeeUsd = (shippingCents / 100).toFixed(2);
    const totalUsd = (totalCents / 100).toFixed(2);

    const { amountVnd: subtotalVnd } = convertUsdToVnpayAmounts(
        subtotalUsd,
        config.exchangeRateUsdToVnd,
    );
    const { amountVnd: discountVnd } = convertUsdToVnpayAmounts(
        discountUsd,
        config.exchangeRateUsdToVnd,
    );
    const { amountVnd: shippingFeeVnd } = convertUsdToVnpayAmounts(
        shippingFeeUsd,
        config.exchangeRateUsdToVnd,
    );
    const { amountVnd: totalVnd, vnpAmountMinor } = convertUsdToVnpayAmounts(
        totalUsd,
        config.exchangeRateUsdToVnd,
    );

    return {
        isDomesticVietnam: domestic,
        subtotalUsd,
        discountUsd,
        shippingFeeUsd,
        totalUsd,
        exchangeRateUsdToVnd: config.exchangeRateUsdToVnd,
        subtotalVnd,
        discountVnd,
        shippingFeeVnd,
        totalVnd,
        vnpAmountMinor,
    };
}
