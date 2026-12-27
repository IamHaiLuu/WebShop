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
    expiresAt?: Date;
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

export interface GatewayRefundInput {
    refundRequestId: string;
    transactionRef: string;
    externalTransactionId: string | null;
    amountVnd: number;
    vnpAmountMinor: number;
    originalPaidAt: Date;
    actorUsername: string;
    clientIp: string;
    reason: string;
}

export interface GatewayRefundResult {
    isConfirmed: boolean;
    refundTransactionId: string | null;
    responseCode: string;
    message: string;
    rawPayload?: Record<string, unknown>;
}

export interface PaymentGatewayProvider {
    readonly providerCode: PaymentProviderCode;
    isEnabled(): boolean;
    buildPaymentUrl(input: BuildPaymentUrlInput): string;
    verifyCallback(params: Record<string, string>): VerifiedPaymentCallback;
    requestRefund(input: GatewayRefundInput): Promise<GatewayRefundResult>;
}

function encodeVnpayValue(val: string): string {
    return encodeURIComponent(val).replace(/%20/g, '+');
}

export function formatGmt7Timestamp(date: Date): string {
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
        const defaultExpire = new Date(
            now.getTime() + env.ORDER_RESERVATION_TTL_MINUTES * 60 * 1000,
        );
        const expire =
            input.expiresAt && input.expiresAt.getTime() > now.getTime()
                ? input.expiresAt
                : defaultExpire;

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

    /**
     * Calls VNPay official Refund API v2.1.0 (`vnp_Command = refund`, `vnp_TransactionType = 02` full refund).
     * Only marks `isConfirmed = true` if VNPay explicitly responds with `vnp_ResponseCode === '00'`.
     */
    async requestRefund(input: GatewayRefundInput): Promise<GatewayRefundResult> {
        const env = loadAppEnv();
        if (!this.isEnabled()) {
            return {
                isConfirmed: false,
                refundTransactionId: null,
                responseCode: '99',
                message:
                    'VNPay chưa được cấu hình khóa kết nối để gọi API hoàn tiền tự động. Vui lòng hoàn tiền trên VNPay Merchant Portal rồi nhập mã giao dịch hoàn tiền để đối soát.',
            };
        }

        const vnpRequestId = input.refundRequestId;
        const vnpVersion = '2.1.0';
        const vnpCommand = 'refund';
        const vnpTmnCode = env.VNPAY_TMN_CODE;
        const vnpTransactionType = '02'; // Full refund
        const vnpTxnRef = input.transactionRef;
        const vnpAmount = String(input.vnpAmountMinor);
        const vnpTransactionNo = input.externalTransactionId ?? '';
        const vnpTransactionDate = formatGmt7Timestamp(input.originalPaidAt);
        const vnpCreateBy = input.actorUsername || 'admin';
        const vnpCreateDate = formatGmt7Timestamp(new Date());
        const vnpIpAddr = input.clientIp || '127.0.0.1';
        const vnpOrderInfo = (input.reason || `Hoan tien giao dich ${vnpTxnRef}`).slice(0, 240);

        // VNPay v2.1.0 refund checksum uses pipe-delimited fields in strict order
        const signRaw = [
            vnpRequestId,
            vnpVersion,
            vnpCommand,
            vnpTmnCode,
            vnpTransactionType,
            vnpTxnRef,
            vnpAmount,
            vnpTransactionNo,
            vnpTransactionDate,
            vnpCreateBy,
            vnpCreateDate,
            vnpIpAddr,
            vnpOrderInfo,
        ].join('|');

        const vnpSecureHash = createHmac('sha512', env.VNPAY_HASH_SECRET)
            .update(Buffer.from(signRaw, 'utf8'))
            .digest('hex');

        const requestBody = {
            vnp_RequestId: vnpRequestId,
            vnp_Version: vnpVersion,
            vnp_Command: vnpCommand,
            vnp_TmnCode: vnpTmnCode,
            vnp_TransactionType: vnpTransactionType,
            vnp_TxnRef: vnpTxnRef,
            vnp_Amount: vnpAmount,
            vnp_OrderInfo: vnpOrderInfo,
            ...(vnpTransactionNo ? { vnp_TransactionNo: vnpTransactionNo } : {}),
            vnp_TransactionDate: vnpTransactionDate,
            vnp_CreateBy: vnpCreateBy,
            vnp_CreateDate: vnpCreateDate,
            vnp_IpAddr: vnpIpAddr,
            vnp_SecureHash: vnpSecureHash,
        };

        try {
            const response = await fetch(env.VNPAY_API_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(requestBody),
                signal: AbortSignal.timeout(15_000),
            });

            const payload = (await response.json()) as Record<string, string | undefined>;
            const rspCode = payload.vnp_ResponseCode ?? '99';
            const rspMsg = payload.vnp_Message ?? `HTTP ${response.status}`;

            if (payload.vnp_SecureHash) {
                const verifySignRaw = [
                    payload.vnp_ResponseId ?? '',
                    payload.vnp_Command ?? '',
                    payload.vnp_ResponseCode ?? '',
                    payload.vnp_Message ?? '',
                    payload.vnp_TmnCode ?? '',
                    payload.vnp_TxnRef ?? '',
                    payload.vnp_Amount ?? '',
                    payload.vnp_BankCode ?? '',
                    payload.vnp_PayDate ?? '',
                    payload.vnp_TransactionNo ?? '',
                    payload.vnp_TransactionType ?? '',
                    payload.vnp_TransactionStatus ?? '',
                    payload.vnp_OrderInfo ?? '',
                ].join('|');
                const expectedRspHash = createHmac('sha512', env.VNPAY_HASH_SECRET)
                    .update(Buffer.from(verifySignRaw, 'utf8'))
                    .digest('hex')
                    .toLowerCase();
                const receivedRspHash = payload.vnp_SecureHash.toLowerCase();
                if (
                    receivedRspHash.length !== expectedRspHash.length ||
                    !timingSafeEqual(
                        Buffer.from(receivedRspHash, 'utf8'),
                        Buffer.from(expectedRspHash, 'utf8'),
                    )
                ) {
                    return {
                        isConfirmed: false,
                        refundTransactionId: null,
                        responseCode: '97',
                        message: 'Chữ ký phản hồi hoàn tiền từ VNPay không hợp lệ.',
                        rawPayload: payload as Record<string, unknown>,
                    };
                }
            }

            if (response.ok && rspCode === '00') {
                return {
                    isConfirmed: true,
                    refundTransactionId:
                        payload.vnp_TransactionNo ||
                        payload.vnp_ResponseId ||
                        `VNP-RFD-${vnpRequestId}`,
                    responseCode: '00',
                    message: rspMsg || 'VNPay đã xác nhận hoàn tiền thành công.',
                    rawPayload: payload as Record<string, unknown>,
                };
            }

            return {
                isConfirmed: false,
                refundTransactionId: null,
                responseCode: rspCode,
                message: `VNPay chưa xác nhận hoàn tiền (mã ${rspCode}: ${rspMsg}). Đơn vẫn giữ trạng thái REFUND_PENDING.`,
                rawPayload: payload as Record<string, unknown>,
            };
        } catch (err) {
            return {
                isConfirmed: false,
                refundTransactionId: null,
                responseCode: '99',
                message: `Không thể kết nối API hoàn tiền VNPay (${(err as Error).message}). Đơn vẫn giữ trạng thái REFUND_PENDING.`,
            };
        }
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

    async requestRefund(input: GatewayRefundInput): Promise<GatewayRefundResult> {
        if (!this.isEnabled()) {
            return {
                isConfirmed: false,
                refundTransactionId: null,
                responseCode: '99',
                message: 'Mock Payment đang tắt trong môi trường hiện tại.',
            };
        }
        return {
            isConfirmed: true,
            refundTransactionId: `MOCK-RFD-${input.refundRequestId}`,
            responseCode: '00',
            message: 'Mock Payment đã xác nhận hoàn tiền thành công.',
        };
    }
}
