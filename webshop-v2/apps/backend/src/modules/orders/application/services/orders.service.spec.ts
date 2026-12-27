import { ForbiddenException } from '@nestjs/common';
import { OrderStatus, PaymentProviderCode, PaymentStatus, RoleCode } from '@webshop/contracts';
import { OrdersService } from './orders.service';

describe('OrdersService (Unit)', () => {
  function createHarness() {
    const repoMock = {
      createCheckoutOrderAtomically: jest.fn(),
      findByUserId: jest.fn(),
      findById: jest.fn(),
      findAllPaginated: jest.fn(),
      updateOrderStatus: jest.fn(),
    };

    const paymentsMock = {
      resolveProvider: jest.fn().mockReturnValue({ providerCode: PaymentProviderCode.MOCK }),
      buildPaymentUrlForOrder: jest.fn().mockReturnValue('/payment/mock?txnRef=WS-TEST'),
    };

    const productsMock = {
      invalidateProductCaches: jest.fn().mockResolvedValue(undefined),
    };

    const auditMock = {
      record: jest.fn().mockResolvedValue(undefined),
    };

    const service = new OrdersService(
      repoMock,
      paymentsMock as never,
      productsMock as never,
      auditMock as never,
    );

    return { service, repoMock, paymentsMock };
  }

  it('prevents IDOR by blocking a customer from accessing another customer order', async () => {
    const { service, repoMock } = createHarness();
    repoMock.findById.mockResolvedValue({
      id: 1,
      orderCode: 'WS-001',
      userId: 99, // belongs to user 99
      username: 'other',
      customerFullname: 'Other',
      customerEmail: 'other@example.com',
      address: 'Hanoi',
      country: 'Vietnam',
      postalCode: '100000',
      orderStatus: OrderStatus.CONFIRMED,
      paymentStatus: PaymentStatus.PAID,
      currency: 'USD',
      totalAmount: '190.00',
      totalAmountNumber: 190,
      vnpayTransactionId: null,
      createDate: '2025-06-25',
      createdAt: '2025-06-25T00:00:00.000Z',
      items: [],
    });

    await expect(
      service.getOrderById(1, {
        sessionId: 's1',
        userId: 3, // logged in as user 3 (CUSTOMER)
        username: 'user',
        email: 'user@webshop.local',
        fullname: 'User',
        roles: [RoleCode.CUSTOMER],
        csrfToken: 'c',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('creates checkout order atomically then generates payment URL outside DB transaction', async () => {
    const { service, repoMock, paymentsMock } = createHarness();
    repoMock.createCheckoutOrderAtomically.mockResolvedValue({
      order: {
        id: 2,
        orderCode: 'WS-20261227-ABC',
        userId: 3,
        totalAmount: '209.00',
      },
      paymentId: 'pay-1',
      transactionRef: 'WS-20261227-ABC-111',
      provider: PaymentProviderCode.MOCK,
    });

    const result = await service.checkout(
      {
        sessionId: 's1',
        userId: 3,
        username: 'user',
        email: 'user@webshop.local',
        fullname: 'User',
        roles: [RoleCode.CUSTOMER],
        csrfToken: 'c',
      },
      { address: '10 Nguyen Trai, Ha Dong' },
      '127.0.0.1',
    );

    expect(repoMock.createCheckoutOrderAtomically).toHaveBeenCalledTimes(1);
    expect(paymentsMock.buildPaymentUrlForOrder).toHaveBeenCalledTimes(1);
    expect(result.paymentUrl).toBe('/payment/mock?txnRef=WS-TEST');
  });
});
