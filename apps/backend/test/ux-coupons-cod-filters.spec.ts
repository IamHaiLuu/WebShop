import { CouponDiscountTypeEnum, Prisma } from '@prisma/client';
import {
    getAllowedNextOrderStatuses,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
    RoleCode,
} from '@webshop/contracts';
import { calculateCheckoutPricing } from '@webshop/shared-utils';
import { evaluateCouponEntity } from '../src/modules/coupons/coupons.module';
import { OrdersService } from '../src/modules/orders/application/services/orders.service';
import { ProductsService } from '../src/modules/products/application/services/products.service';

describe('UX Enhancements: Coupons, COD, Price Range Filter & Review Summaries', () => {
    it('evaluates PERCENT coupon with maxDiscountUsd cap and rejects under minOrderUsd or expired', () => {
        const baseCoupon = {
            code: 'SAVE20',
            description: 'Giảm 20% tối đa $15',
            discountType: CouponDiscountTypeEnum.PERCENT,
            discountValue: new Prisma.Decimal('20.00'),
            minOrderUsd: new Prisma.Decimal('30.00'),
            maxDiscountUsd: new Prisma.Decimal('15.00'),
            usageLimit: 10,
            usedCount: 2,
            isActive: true,
            startsAt: null,
            expiresAt: new Date(Date.now() + 86_400_000),
        };

        const okCapped = evaluateCouponEntity(baseCoupon, '100.00');
        expect(okCapped.valid).toBe(true);
        expect(okCapped.discountUsd).toBe('15.00');

        const okUncapped = evaluateCouponEntity(baseCoupon, '50.00');
        expect(okUncapped.valid).toBe(true);
        expect(okUncapped.discountUsd).toBe('10.00');

        const underMin = evaluateCouponEntity(baseCoupon, '25.00');
        expect(underMin.valid).toBe(false);
        expect(underMin.discountUsd).toBe('0.00');

        const exhausted = evaluateCouponEntity({ ...baseCoupon, usedCount: 10 }, '100.00');
        expect(exhausted.valid).toBe(false);

        const expired = evaluateCouponEntity(
            { ...baseCoupon, expiresAt: new Date(Date.now() - 1000) },
            '100.00',
        );
        expect(expired.valid).toBe(false);
    });

    it('calculates checkout pricing deterministically with coupon discount and clamps to subtotal', () => {
        const breakdown = calculateCheckoutPricing(
            '50.00',
            'Singapore',
            {
                exchangeRateUsdToVnd: 25000,
                domesticShippingFeeUsd: '0.00',
                internationalShippingFeeUsd: '15.00',
            },
            '10.00',
        );

        expect(breakdown.subtotalUsd).toBe('50.00');
        expect(breakdown.discountUsd).toBe('10.00');
        expect(breakdown.shippingFeeUsd).toBe('15.00');
        expect(breakdown.totalUsd).toBe('55.00');
        expect(breakdown.discountVnd).toBe(250000);
        expect(breakdown.totalVnd).toBe(1375000);

        // Discount larger than subtotal never makes product total negative or eats shipping
        const clamped = calculateCheckoutPricing(
            '10.00',
            'Singapore',
            {
                exchangeRateUsdToVnd: 25000,
                domesticShippingFeeUsd: '0.00',
                internationalShippingFeeUsd: '15.00',
            },
            '99.00',
        );
        expect(clamped.discountUsd).toBe('10.00');
        expect(clamped.totalUsd).toBe('15.00');
    });

    it('allows COD orders to progress through fulfillment while paymentStatus is PENDING', () => {
        expect(
            getAllowedNextOrderStatuses(
                OrderStatus.CONFIRMED,
                PaymentStatus.PENDING,
                PaymentProviderCode.COD,
            ),
        ).toEqual([OrderStatus.PROCESSING, OrderStatus.COMPLETED, OrderStatus.CANCELLED]);

        expect(
            getAllowedNextOrderStatuses(
                OrderStatus.CONFIRMED,
                PaymentStatus.PENDING,
                PaymentProviderCode.VNPAY,
            ),
        ).toEqual([OrderStatus.CANCELLED]);
    });

    it('applies minPrice/maxPrice filters and attaches batched review aggregates in ProductsService.findAll', async () => {
        const now = new Date();
        const prismaMock = {
            product: {
                count: jest.fn().mockResolvedValue(1),
                findMany: jest.fn().mockResolvedValue([
                    {
                        id: 1003,
                        name: 'Aniseed Syrup',
                        price: new Prisma.Decimal('10.00'),
                        currency: 'USD',
                        quantity: 5,
                        available: true,
                        categoryId: '1000',
                        primaryMediaId: null,
                        legacyImageUrl: '/assets/img/logo.png',
                        createDate: now,
                        deletedAt: null,
                        createdAt: now,
                        updatedAt: now,
                        category: { id: '1000', name: 'Laptop', note: '', description: '' },
                    },
                ]),
            },
            productReview: {
                groupBy: jest
                    .fn()
                    .mockResolvedValue([
                        { productId: 1003, _avg: { rating: 4.5 }, _count: { _all: 2 } },
                    ]),
            },
        };
        const redisMock = {
            getJson: jest.fn().mockResolvedValue(null),
            setJson: jest.fn().mockResolvedValue(undefined),
        };
        const auditMock = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new ProductsService(
            prismaMock as never,
            redisMock as never,
            auditMock as never,
        );

        const res = await service.findAll({ minPrice: 5, maxPrice: 25, page: 1, limit: 10 });
        expect(prismaMock.product.count).toHaveBeenCalledWith(
            expect.objectContaining({
                where: expect.objectContaining({
                    price: {
                        gte: new Prisma.Decimal('5.00'),
                        lte: new Prisma.Decimal('25.00'),
                    },
                }),
            }),
        );
        expect(res.items[0].averageRating).toBe(4.5);
        expect(res.items[0].reviewCount).toBe(2);
    });

    it('creates COD checkout order without calling external payment gateway URL builder', async () => {
        const ordersRepoMock = {
            createCheckoutOrderAtomically: jest.fn().mockResolvedValue({
                order: {
                    id: 77,
                    orderCode: 'WS-20261227-COD777',
                    couponCode: 'SAVE10',
                    discountAmount: '5.00',
                    totalAmount: '45.00',
                    totalAmountVnd: '1125000',
                    paymentMethod: PaymentProviderCode.COD,
                },
                paymentId: 'pay-cod-1',
                transactionRef: 'WS-20261227-COD777-AAA',
                provider: PaymentProviderCode.COD,
                reusedIdempotentOrder: false,
            }),
        };
        const paymentsMock = {
            resolveProvider: jest.fn(),
            buildPaymentUrlForOrder: jest.fn(),
        };
        const productsMock = { invalidateProductCaches: jest.fn().mockResolvedValue(undefined) };
        const redisMock = { invalidateByPrefix: jest.fn().mockResolvedValue(undefined) };
        const auditMock = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new OrdersService(
            ordersRepoMock as never,
            paymentsMock as never,
            productsMock as never,
            redisMock as never,
            auditMock as never,
        );

        const result = await service.checkout(
            {
                userId: 5,
                username: 'khach',
                email: 'khach@example.com',
                fullname: 'Khach Hang',
                roles: [RoleCode.CUSTOMER],
                sessionId: 'sess-test-1',
                csrfToken: 'csrf-test-1',
            },
            {
                address: '123 Nguyễn Trãi, Hà Nội',
                country: 'Vietnam',
                provider: PaymentProviderCode.COD,
                couponCode: 'SAVE10',
                customerNote: 'Gọi trước khi giao 15 phút',
            },
            '127.0.0.1',
            'idem-cod-12345678',
        );

        expect(paymentsMock.resolveProvider).not.toHaveBeenCalled();
        expect(paymentsMock.buildPaymentUrlForOrder).not.toHaveBeenCalled();
        expect(result.provider).toBe(PaymentProviderCode.COD);
        expect(result.paymentUrl).toBe('/order/detail/77?placed=cod');
        expect(ordersRepoMock.createCheckoutOrderAtomically).toHaveBeenCalledWith(
            expect.objectContaining({
                provider: PaymentProviderCode.COD,
                couponCode: 'SAVE10',
                customerNote: 'Gọi trước khi giao 15 phút',
            }),
        );
    });
});
