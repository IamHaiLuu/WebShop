import { createHmac, timingSafeEqual } from 'node:crypto';
import { PaymentProviderCode } from '@webshop/contracts';
import { loadAppEnv } from '../../../config/env.config';

export interface BuildPaymentUrlInput {
    orderId: number;
    orderCode: string;
    paymentId: string;
    transactionRef: string;
    amountUsd: string;
    amountVnd: number;
    vnpAmountMinor: number;
    clientIp: string;
    description: string;
}

export interface VerifiedPaymentCallback {
    signatureValid: boolean;
    isSuccess: boolean;
    transactionRef: string;
    externalTransactionId: string | null;
    amountMinor: number | null;
    currency: string;
    responseCode: string;
    message: string;
}

export interface PaymentGatewayProvider {
    readonly providerCode: PaymentProviderCode;
    isEnabled(): boolean;
    buildPaymentUrl(input: BuildPaymentUrlInput): string;
    verifyCallback(params: Record<string, string>): VerifiedPaymentCallback;
}

function encodeVnpayValue(val: string): string {
    return encodeURIComponent(val).replace(/%20/g, '+');
}

function formatGmt7Timestamp(date: Date): string {
    // Shift UTC to GMT+7 deterministically regardless of host OS timezone
    const gmt7 = new Date(date.getTime() + 7 * 3600 * 1000);
    const yyyy = gmt7.getUTCFullYear();
    const mm = String(gmt7.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(gmt7.getUTCDate()).padStart(2, '0');
    const hh = String(gmt7.getUTCHours()).padStart(2, '0');
    const mi = String(gmt7.getUTCMinutes()).padStart(2, '0');
    const ss = String(gmt7.getUTCSeconds()).padStart(2, '0');
    return `${yyyy}${mm}${dd}${hh}${mi}${ss}`;
}

export function buildVnpaySortedQueryAndHash(
    fields: Record<string, string>,
    hashSecret: string,
): { queryString: string; secureHash: string } {
    const sortedKeys = Object.keys(fields)
        .filter((k) => fields[k] !== undefined && fields[k] !== null && fields[k].length > 0)
        .sort();

    const pairs = sortedKeys.map(
        (key) => `${encodeURIComponent(key)}=${encodeVnpayValue(fields[key])}`,
    );
    const hashData = pairs.join('&');
    const secureHash = createHmac('sha512', hashSecret)
        .update(Buffer.from(hashData, 'utf8'))
        .digest('hex');

    return {
        queryString: `${hashData}&vnp_SecureHash=${secureHash}`,
        secureHash,
    };
}

export class VNPayPaymentProvider implements PaymentGatewayProvider {
    readonly providerCode = PaymentProviderCode.VNPAY;

    isEnabled(): boolean {
        const env = loadAppEnv();
        return Boolean(env.VNPAY_ENABLED && env.VNPAY_TMN_CODE && env.VNPAY_HASH_SECRET);
    }

    buildPaymentUrl(input: BuildPaymentUrlInput): string {
        const env = loadAppEnv();
        const now = new Date();
        const expire = new Date(now.getTime() + env.ORDER_RESERVATION_TTL_MINUTES * 60 * 1000);

        const params: Record<string, string> = {
            vnp_Version: '2.1.0',
            vnp_Command: 'pay',
            vnp_TmnCode: env.VNPAY_TMN_CODE,
            vnp_Amount: String(input.vnpAmountMinor),
            vnp_CurrCode: 'VND',
            vnp_TxnRef: input.transactionRef,
            vnp_OrderInfo: input.description,
            vnp_OrderType: 'other',
            vnp_Locale: 'vn',
            vnp_ReturnUrl: env.VNPAY_RETURN_URL,
            vnp_IpAddr: input.clientIp || '127.0.0.1',
            vnp_CreateDate: formatGmt7Timestamp(now),
            vnp_ExpireDate: formatGmt7Timestamp(expire),
        };

        const { queryString } = buildVnpaySortedQueryAndHash(params, env.VNPAY_HASH_SECRET);
        return `${env.VNPAY_URL}?${queryString}`;
    }

    verifyCallback(params: Record<string, string>): VerifiedPaymentCallback {
        const env = loadAppEnv();
        const receivedHash = (params.vnp_SecureHash ?? '').toLowerCase();
        const fieldsToHash: Record<string, string> = {};

        for (const [key, val] of Object.entries(params)) {
            if (key === 'vnp_SecureHash' || key === 'vnp_SecureHashType') {
                continue;
            }
            if (key.startsWith('vnp_') && val !== undefined && val !== '') {
                fieldsToHash[key] = val;
            }
        }

        const { secureHash } = buildVnpaySortedQueryAndHash(fieldsToHash, env.VNPAY_HASH_SECRET);
        const expectedLower = secureHash.toLowerCase();

        const signatureValid =
            receivedHash.length === expectedLower.length &&
            timingSafeEqual(Buffer.from(receivedHash, 'utf8'), Buffer.from(expectedLower, 'utf8'));

        const responseCode = params.vnp_ResponseCode ?? '99';
        const txnStatus = params.vnp_TransactionStatus ?? responseCode;
        const rawAmount = params.vnp_Amount ? Number(params.vnp_Amount) : null;
        const currCode = params.vnp_CurrCode ?? 'VND';

        if (!signatureValid) {
            return {
                signatureValid: false,
                isSuccess: false,
                transactionRef: params.vnp_TxnRef ?? '',
                externalTransactionId: params.vnp_TransactionNo ?? null,
                amountMinor: Number.isFinite(rawAmount) ? rawAmount : null,
                currency: currCode,
                responseCode: '97',
                message: 'Chữ ký VNPay không hợp lệ',
            };
        }

        const isSuccess = responseCode === '00' && txnStatus === '00';
        return {
            signatureValid: true,
            isSuccess,
            transactionRef: params.vnp_TxnRef ?? '',
            externalTransactionId: params.vnp_TransactionNo ?? null,
            amountMinor: Number.isFinite(rawAmount) ? rawAmount : null,
            currency: currCode,
            responseCode,
            message: isSuccess
                ? 'Giao dịch thành công'
                : 'Giao dịch không thành công hoặc đã bị hủy',
        };
    }
}

export class MockPaymentProvider implements PaymentGatewayProvider {
    readonly providerCode = PaymentProviderCode.MOCK;

    isEnabled(): boolean {
        return loadAppEnv().PAYMENT_MOCK_ENABLED;
    }

    private computeMockSignature(transactionRef: string, amountMinor: number): string {
        const env = loadAppEnv();
        return createHmac('sha256', env.SESSION_SECRET)
            .update(`mock:${transactionRef}:${amountMinor}`)
            .digest('hex');
    }

    buildPaymentUrl(input: BuildPaymentUrlInput): string {
        const sig = this.computeMockSignature(input.transactionRef, input.vnpAmountMinor);
        const params = new URLSearchParams({
            txnRef: input.transactionRef,
            orderId: String(input.orderId),
            orderCode: input.orderCode,
            amountUsd: input.amountUsd,
            amountVnd: String(input.amountVnd),
            sig,
        });
        return `/payment/mock?${params.toString()}`;
    }

    verifyCallback(params: Record<string, string>): VerifiedPaymentCallback {
        const txnRef = params.txnRef ?? '';
        const amountMinor = params.amountMinor ? Number(params.amountMinor) : null;
        const outcome = (params.outcome ?? 'FAILED').toUpperCase();
        const expectedSig =
            amountMinor !== null ? this.computeMockSignature(txnRef, amountMinor) : '';
        const providedSig = params.sig ?? '';

        const signatureValid =
            Boolean(expectedSig) &&
            providedSig.length === expectedSig.length &&
            timingSafeEqual(Buffer.from(providedSig, 'utf8'), Buffer.from(expectedSig, 'utf8'));

        const isSuccess = signatureValid && outcome === 'SUCCESS';
        return {
            signatureValid,
            isSuccess,
            transactionRef: txnRef,
            externalTransactionId: params.externalTxnId ?? `MOCK-${Date.now()}`,
            amountMinor,
            currency: 'VND',
            responseCode: isSuccess ? '00' : signatureValid ? '24' : '97',
            message: !signatureValid
                ? 'Chữ ký Mock Payment không hợp lệ'
                : isSuccess
                  ? 'Thanh toán thử nghiệm (Mock) thành công'
                  : 'Thanh toán thử nghiệm (Mock) thất bại / hủy giao dịch',
        };
    }
}
