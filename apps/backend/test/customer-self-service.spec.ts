import 'reflect-metadata';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { OrderStatus, PaymentStatus, RoleCode } from '@webshop/contracts';
import { UsersService } from '../src/modules/users/application/services/users.service';
import { ProductsService } from '../src/modules/products/application/services/products.service';
import { OrdersService } from '../src/modules/orders/application/services/orders.service';

describe('Customer Self-Service APIs (Address Book, Product Reviews, Self-Cancel, Tracking)', () => {
    const customerActor = {
        userId: 10,
        username: 'customer10',
        email: 'customer10@julie.local',
        fullname: 'Nguyễn Văn Khách',
        roles: [RoleCode.CUSTOMER],
        sessionId: 'sess-10',
        csrfToken: 'csrf-10',
    };

    it('UsersService.createMyAddress enforces max 10 addresses and marks first address default', async () => {
        const txMock = {
            userAddress: {
                updateMany: jest.fn().mockResolvedValue({ count: 0 }),
                create: jest.fn().mockImplementation(async ({ data }) => ({
                    id: 'addr-1',
                    ...data,
                    createdAt: new Date('2026-12-27T10:00:00.000Z'),
                    updatedAt: new Date('2026-12-27T10:00:00.000Z'),
                })),
            },
        };
        const prismaMock = {
            userAddress: {
                count: jest.fn().mockResolvedValueOnce(10).mockResolvedValueOnce(0),
            },
            $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
                cb(txMock),
            ),
        };

        const service = new UsersService(
            prismaMock as never,
            {} as never,
            {} as never,
            { record: jest.fn() } as never,
        );

        await expect(
            service.createMyAddress(10, {
                recipientName: 'Khách',
                address: '10 Nguyễn Trãi, Hà Nội',
            }),
        ).rejects.toThrow(BadRequestException);

        const created = await service.createMyAddress(10, {
            recipientName: 'Nguyễn Văn Khách',
            address: '10 Nguyễn Trãi, Hà Nội',
            country: 'Vietnam',
            phone: '0901234567',
        });

        expect(created.isDefault).toBe(true);
        expect(created.label).toBe('Nhà riêng');
        expect(txMock.userAddress.updateMany).toHaveBeenCalledTimes(1);
    });

    it('ProductsService reviews detect verified purchases and enforce author ownership on delete', async () => {
        const prismaMock = {
            product: {
                findFirst: jest.fn().mockResolvedValue({ id: 1001 }),
            },
            orderItem: {
                findFirst: jest.fn().mockResolvedValue({ id: 'oi-1' }),
            },
            productReview: {
                upsert: jest.fn().mockResolvedValue({
                    id: 'rev-1',
                    productId: 1001,
                    userId: 10,
                    rating: 5,
                    comment: 'Đồng hồ rất đẹp và giao hàng nhanh!',
                    verifiedPurchase: true,
                    createdAt: new Date('2026-12-27T12:00:00.000Z'),
                    updatedAt: new Date('2026-12-27T12:00:00.000Z'),
                    user: {
                        id: 10,
                        username: 'customer10',
                        fullname: 'Nguyễn Văn Khách',
                        avatarMediaId: null,
                        legacyPhotoUrl: null,
                    },
                }),
                findFirst: jest.fn().mockResolvedValue({
                    id: 'rev-1',
                    productId: 1001,
                    userId: 99,
                }),
                delete: jest.fn().mockResolvedValue({ id: 'rev-1' }),
            },
        };
        const auditLogs = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new ProductsService(
            prismaMock as never,
            {
                getJson: jest.fn(),
                setJson: jest.fn(),
                invalidateByPrefix: jest.fn(),
                del: jest.fn(),
            } as never,
            auditLogs as never,
        );

        const created = await service.upsertReview(
            1001,
            { rating: 5, comment: 'Đồng hồ rất đẹp và giao hàng nhanh!' },
            customerActor,
            '127.0.0.1',
        );
        expect(created.verifiedPurchase).toBe(true);
        expect(created.rating).toBe(5);
        expect(auditLogs.record).toHaveBeenCalledWith(
            expect.objectContaining({ action: 'PRODUCT_REVIEW_SUBMITTED' }),
        );

        // Customer #10 cannot delete customer #99's review
        await expect(
            service.deleteReview(1001, 'rev-1', customerActor, '127.0.0.1'),
        ).rejects.toThrow(ForbiddenException);
    });

    it('OrdersService.cancelPendingOrderByCustomer & trackOrderPublic enforce rules and audit log', async () => {
        const ordersRepo = {
            cancelPendingOrderByCustomer: jest.fn().mockResolvedValue({
                id: 55,
                orderCode: 'WS-20261227-CUST01',
                orderStatus: OrderStatus.CANCELLED,
                paymentStatus: PaymentStatus.CANCELLED,
                cancelReason: 'CUSTOMER_CANCELLED',
            }),
            findByCodeAndEmailForTracking: jest
                .fn()
                .mockResolvedValueOnce(null)
                .mockResolvedValueOnce({
                    orderCode: 'WS-20261227-CUST01',
                    orderStatus: OrderStatus.PROCESSING,
                    paymentStatus: PaymentStatus.PAID,
                    trackingCode: 'GHN-998877',
                    country: 'Vietnam',
                    totalAmountUsd: '190.00',
                    totalAmountVnd: '4750000',
                    itemCount: 1,
                    createdAt: '2026-12-27T12:00:00.000Z',
                    reservationExpiresAt: null,
                    cancelReason: null,
                    items: [{ productName: 'Aniseed Syrup', quantity: 1, unitPriceUsd: '190.00' }],
                }),
        };
        const productsService = { invalidateProductCaches: jest.fn().mockResolvedValue(undefined) };
        const redis = { invalidateByPrefix: jest.fn().mockResolvedValue(undefined) };
        const auditLogs = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new OrdersService(
            ordersRepo as never,
            {} as never,
            productsService as never,
            redis as never,
            auditLogs as never,
        );

        const cancelled = await service.cancelPendingOrderByCustomer(
            55,
            customerActor,
            '127.0.0.1',
        );
        expect(cancelled.orderStatus).toBe(OrderStatus.CANCELLED);
        expect(productsService.invalidateProductCaches).toHaveBeenCalledTimes(1);
        expect(auditLogs.record).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'CUSTOMER_ORDER_CANCELLED',
                entityId: 55,
            }),
        );

        await expect(service.trackOrderPublic('WS-MISSING', 'nobody@julie.local')).rejects.toThrow(
            NotFoundException,
        );

        const tracked = await service.trackOrderPublic(
            'WS-20261227-CUST01',
            'customer10@julie.local',
        );
        expect(tracked.trackingCode).toBe('GHN-998877');
        expect(tracked.orderStatus).toBe(OrderStatus.PROCESSING);
    });
});
