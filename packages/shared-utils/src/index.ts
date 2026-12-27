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
 * Formats VND integer amount for VNPay display (e.g. "4,750,000 VND").
 */
export function formatVndAmount(amountVnd: number | string): string {
    const numeric = typeof amountVnd === 'string' ? Number(amountVnd) : amountVnd;
    const safeValue = Number.isFinite(numeric) ? Math.round(numeric) : 0;
    return `${safeValue.toLocaleString('en-US')} VND`;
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
