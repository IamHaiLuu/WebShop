import 'reflect-metadata';
import { BadRequestException } from '@nestjs/common';
import { OrderStatus, PaymentStatus, RoleCode } from '@webshop/contracts';
import { ROLES_KEY } from '../src/common/decorators/auth.decorators';
import { OrdersController } from '../src/modules/orders/presentation/orders.controller';
import { OrdersService } from '../src/modules/orders/application/services/orders.service';
import { InventoryController, InventoryService } from '../src/modules/inventory/inventory.module';
import { ProductsController } from '../src/modules/products/products.module';
import { CategoriesController } from '../src/modules/categories/categories.module';
import { UsersController } from '../src/modules/users/users.module';
import { DashboardController } from '../src/modules/dashboard/dashboard.module';
import { NotificationsController } from '../src/modules/notifications/notifications.module';

describe('Admin Exception Controls, Inventory Adjustment & Strict ADMIN RBAC', () => {
    it('restricts all direct exception override and recovery endpoints strictly to RoleCode.ADMIN', () => {
        const adminOnlyMethods: Array<[object, string]> = [
            [OrdersController.prototype, 'adminOverride'],
            [InventoryController.prototype, 'adjustStock'],
            [ProductsController.prototype, 'restore'],
            [CategoriesController.prototype, 'restore'],
            [UsersController.prototype, 'restore'],
            [UsersController.prototype, 'revokeSessions'],
            [DashboardController.prototype, 'clearCache'],
            [NotificationsController.prototype, 'deleteContact'],
            [NotificationsController.prototype, 'updateSubscriber'],
        ];

        for (const [proto, methodName] of adminOnlyMethods) {
            const roles = Reflect.getMetadata(
                ROLES_KEY,
                (proto as Record<string, unknown>)[methodName] as object,
            );
            expect(roles).toEqual([RoleCode.ADMIN]);
        }
    });

    it('OrdersService.adminOverrideOrder records full before/after audit log and invalidates caches', async () => {
        const fakeOrder = {
            id: 42,
            orderCode: 'WS-20261227-EXC001',
            orderStatus: OrderStatus.CONFIRMED,
            paymentStatus: PaymentStatus.PAID,
            address: '99 Trần Duy Hưng, Hà Nội',
        };
        const ordersRepo = {
            adminOverrideOrder: jest.fn().mockResolvedValue({
                order: fakeOrder,
                before: { orderStatus: 'PENDING', paymentStatus: 'PENDING' },
                after: { orderStatus: 'CONFIRMED', paymentStatus: 'PAID' },
                inventoryChanged: false,
            }),
        };
        const paymentsService = {};
        const productsService = { invalidateProductCaches: jest.fn().mockResolvedValue(undefined) };
        const redis = { invalidateByPrefix: jest.fn().mockResolvedValue(undefined) };
        const auditLogs = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new OrdersService(
            ordersRepo as never,
            paymentsService as never,
            productsService as never,
            redis as never,
            auditLogs as never,
        );

        const updated = await service.adminOverrideOrder(
            42,
            {
                address: '99 Trần Duy Hưng, Hà Nội',
                orderStatus: OrderStatus.CONFIRMED,
                paymentStatus: PaymentStatus.PAID,
                vnpayTransactionId: 'MANUAL-BANK-001',
                overrideReason: 'Đã xác nhận sao kê chuyển khoản thủ công',
                inventoryAction: 'NONE',
            },
            {
                userId: 1,
                username: 'admin',
                email: 'admin@julie.local',
                fullname: 'Administrator',
                roles: [RoleCode.ADMIN],
                sessionId: 'sess-1',
                csrfToken: 'csrf-test',
            },
            '127.0.0.1',
        );

        expect(updated.orderStatus).toBe(OrderStatus.CONFIRMED);
        expect(ordersRepo.adminOverrideOrder).toHaveBeenCalledTimes(1);
        expect(productsService.invalidateProductCaches).toHaveBeenCalledTimes(1);
        expect(redis.invalidateByPrefix).toHaveBeenCalledWith('cache:dashboard:');
        expect(auditLogs.record).toHaveBeenCalledWith(
            expect.objectContaining({
                actorUserId: 1,
                action: 'ADMIN_ORDER_OVERRIDE',
                entityType: 'Order',
                entityId: 42,
                metadata: expect.objectContaining({
                    overrideReason: 'Đã xác nhận sao kê chuyển khoản thủ công',
                    before: { orderStatus: 'PENDING', paymentStatus: 'PENDING' },
                    after: { orderStatus: 'CONFIRMED', paymentStatus: 'PAID' },
                }),
            }),
        );
    });

    it('InventoryService.adjustStockByAdmin blocks negative final balance and logs valid adjustments', async () => {
        const txMock = {
            $queryRaw: jest.fn().mockResolvedValue([
                {
                    id: 1001,
                    name: 'Aniseed Syrup',
                    quantity: 5,
                    available: true,
                    deleted_at: null,
                },
            ]),
            product: {
                update: jest.fn().mockResolvedValue({
                    id: 1001,
                    name: 'Aniseed Syrup',
                    price: { toFixed: () => '190.00' },
                    currency: 'USD',
                    quantity: 12,
                    available: true,
                    primaryMediaId: null,
                    legacyImageUrl: '/assets/img/logo.png',
                    categoryId: '1000',
                    category: { id: '1000', name: 'Đồng hồ', note: '', description: '' },
                    createDate: new Date('2025-06-20'),
                    deletedAt: null,
                    createdAt: new Date('2025-06-20'),
                    updatedAt: new Date('2025-06-20'),
                }),
            },
            inventoryTransaction: {
                create: jest.fn().mockResolvedValue({ id: 'tx-1' }),
            },
        };

        const prismaMock = {
            $transaction: jest.fn(async (cb: (tx: typeof txMock) => Promise<unknown>) =>
                cb(txMock),
            ),
        };
        const productsService = { invalidateProductCaches: jest.fn().mockResolvedValue(undefined) };
        const redisMock = { invalidateByPrefix: jest.fn().mockResolvedValue(undefined) };
        const auditLogs = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new InventoryService(
            prismaMock as never,
            productsService as never,
            redisMock as never,
            auditLogs as never,
        );

        const adminActor = {
            userId: 1,
            username: 'admin',
            email: 'admin@julie.local',
            fullname: 'Administrator',
            roles: [RoleCode.ADMIN],
            sessionId: 'sess-1',
            csrfToken: 'csrf-test',
        };

        // Reject negative resulting quantity
        await expect(
            service.adjustStockByAdmin(
                { productId: 1001, mode: 'DELTA', quantity: -10, note: 'Test negative stock' },
                adminActor,
            ),
        ).rejects.toThrow(BadRequestException);

        // Allow SET mode to 12 (+7 delta)
        const updated = await service.adjustStockByAdmin(
            { productId: 1001, mode: 'SET', quantity: 12, note: 'Kiểm kê kho định kỳ tháng 12' },
            adminActor,
            '127.0.0.1',
        );

        expect(updated.quantity).toBe(12);
        expect(txMock.inventoryTransaction.create).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({
                    productId: 1001,
                    quantityDelta: 7,
                    balanceAfter: 12,
                    note: 'Kiểm kê kho định kỳ tháng 12',
                }),
            }),
        );
        expect(auditLogs.record).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'ADMIN_INVENTORY_ADJUSTED',
                entityType: 'Product',
                entityId: 1001,
            }),
        );
    });
});
