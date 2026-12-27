import { PaymentStatusEnum } from '@prisma/client';
import { PaymentProviderCode } from '@webshop/contracts';
import { resetCachedEnvForTests } from '../../config/env.config';
import {
  buildVnpaySortedQueryAndHash,
  VNPayPaymentProvider,
} from './infrastructure/payment.providers';
import { PaymentsService } from './payments.module';

describe('PaymentsService & VNPayPaymentProvider (Unit)', () => {
  beforeEach(() => {
    process.env.VNPAY_ENABLED = 'true';
    process.env.VNPAY_TMN_CODE = 'TESTTMN1';
    process.env.VNPAY_HASH_SECRET = 'SUPER_SECRET_VNPAY_HMAC_KEY_123456';
    resetCachedEnvForTests();
  });

  it('generates and verifies authentic VNPay HMAC-SHA512 signatures and rejects tampered amounts', () => {
    const provider = new VNPayPaymentProvider();
    const url = provider.buildPaymentUrl({
      orderId: 10,
      orderCode: 'WS-10',
      paymentId: 'p10',
      transactionRef: 'WS-10-REF',
      amountUsd: '100.00',
      amountVnd: 2500000,
      vnpAmountMinor: 250000000,
      clientIp: '127.0.0.1',
      description: 'Thanh toan don hang WS-10',
    });

    const parsed = new URL(url);
    const params: Record<string, string> = {};
    parsed.searchParams.forEach((v, k) => {
      params[k] = v;
    });

    // Simulate VNPay adding vnp_ResponseCode=00 & re-signing with the shared secret
    delete params.vnp_SecureHash;
    params.vnp_ResponseCode = '00';
    params.vnp_TransactionStatus = '00';
    params.vnp_TransactionNo = '14999888';
    const { secureHash } = buildVnpaySortedQueryAndHash(
      params,
      process.env.VNPAY_HASH_SECRET!,
    );
    params.vnp_SecureHash = secureHash;

    const validResult = provider.verifyCallback(params);
    expect(validResult.signatureValid).toBe(true);
    expect(validResult.isSuccess).toBe(true);
    expect(validResult.amountMinor).toBe(250000000);

    // Tamper with vnp_Amount without valid hash -> rejected!
    const tampered = { ...params, vnp_Amount: '1000' };
    const invalidResult = provider.verifyCallback(tampered);
    expect(invalidResult.signatureValid).toBe(false);
    expect(invalidResult.isSuccess).toBe(false);
  });

  it('handles duplicate callbacks idempotently and rejects mismatched amounts while releasing stock', async () => {
    const releaseMock = jest.fn().mockResolvedValue(true);
    let simulatedStatus: string = PaymentStatusEnum.PENDING;
    const orderUpdateMock = jest.fn();
    const paymentUpdateMock = jest.fn().mockImplementation(async ({ data }) => {
      simulatedStatus = data.status;
    });

    const txMock = {
      $queryRaw: jest.fn().mockImplementation(async () => [
        {
          id: 'pay-1',
          order_id: 10,
          status: simulatedStatus,
          amount_vnd: '2500000',
          amount_usd: '100.00',
          external_transaction_id: 'VNP-1',
        },
      ]),
      order: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: 10,
          orderCode: 'WS-10',
          userId: 3,
          items: [{ productId: 1001, quantity: 1 }],
        }),
        update: orderUpdateMock,
      },
      payment: { update: paymentUpdateMock },
      product: { findUnique: jest.fn().mockResolvedValue({ quantity: 14 }) },
      inventoryTransaction: { create: jest.fn() },
    };

    const prismaMock = {
      $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) => cb(txMock)),
    };

    const service = new PaymentsService(
      prismaMock as never,
      { invalidateByPrefix: jest.fn().mockResolvedValue(0) } as never,
      { releaseOrderReservationInTx: releaseMock } as never,
      { invalidateProductCaches: jest.fn().mockResolvedValue(undefined) } as never,
      { record: jest.fn().mockResolvedValue(undefined) } as never,
    );

    // 1. First callback with WRONG amount -> marks FAILED & releases reserved stock!
    const badAmountRes = await service.processVerifiedCallback(PaymentProviderCode.VNPAY, {
      signatureValid: true,
      isSuccess: true,
      transactionRef: 'WS-10-REF',
      externalTransactionId: 'VNP-TAMPER',
      amountMinor: 100000, // expected 250,000,000!
      currency: 'VND',
      responseCode: '00',
      message: 'OK',
    });
    expect(badAmountRes.rspCode).toBe('04');
    expect(badAmountRes.status).toBe('FAILED');
    expect(releaseMock).toHaveBeenCalledTimes(1);

    // Reset simulatedStatus to PENDING to test PAID + duplicate callback idempotency
    simulatedStatus = PaymentStatusEnum.PENDING;
    orderUpdateMock.mockClear();

    const firstSuccess = await service.processVerifiedCallback(PaymentProviderCode.VNPAY, {
      signatureValid: true,
      isSuccess: true,
      transactionRef: 'WS-10-REF',
      externalTransactionId: 'VNP-OK-1',
      amountMinor: 250000000,
      currency: 'VND',
      responseCode: '00',
      message: 'OK',
    });
    expect(firstSuccess.status).toBe('PAID');
    expect(firstSuccess.alreadyProcessed).toBe(false);
    expect(orderUpdateMock).toHaveBeenCalledTimes(1);

    // 2. Duplicate IPN callback for already-PAID payment -> idempotent no-op!
    const duplicateCallback = await service.processVerifiedCallback(PaymentProviderCode.VNPAY, {
      signatureValid: true,
      isSuccess: true,
      transactionRef: 'WS-10-REF',
      externalTransactionId: 'VNP-OK-1',
      amountMinor: 250000000,
      currency: 'VND',
      responseCode: '00',
      message: 'OK',
    });
    expect(duplicateCallback.alreadyProcessed).toBe(true);
    expect(duplicateCallback.rspCode).toBe('02');
    // Order update was NOT called a second time!
    expect(orderUpdateMock).toHaveBeenCalledTimes(1);
  });
});
