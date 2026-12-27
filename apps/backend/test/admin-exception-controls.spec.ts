import 'reflect-metadata';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { OrderStatus, PaymentStatus, RoleCode } from '@webshop/contracts';
import { ROLES_KEY } from '../src/common/decorators/auth.decorators';
import { OrdersController } from '../src/modules/orders/presentation/orders.controller';
import { OrdersService } from '../src/modules/orders/application/services/orders.service';
import { InventoryController, InventoryService } from '../src/modules/inventory/inventory.module';
import { ProductsController } from '../src/modules/products/products.module';
import { CategoriesController } from '../src/modules/categories/categories.module';
import { UsersController, UsersService } from '../src/modules/users/users.module';
import { DashboardController } from '../src/modules/dashboard/dashboard.module';
import { NotificationsController } from '../src/modules/notifications/notifications.module';
import {
    AppSettingsController,
    AppSettingsService,
} from '../src/modules/app-settings/app-settings.module';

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
            [AppSettingsController.prototype, 'updateSettings'],
            [AppSettingsController.prototype, 'resetSettings'],
        ];

        for (const [proto, methodName] of adminOnlyMethods) {
            const roles = Reflect.getMetadata(
                ROLES_KEY,
                (proto as Record<string, unknown>)[methodName] as object,
            );
            expect(roles).toEqual([RoleCode.ADMIN]);
        }

        const staffAndAdminMethods: Array<[object, string]> = [
            [OrdersController.prototype, 'updateSupportNote'],
            [UsersController.prototype, 'getSupportSummary'],
            [UsersController.prototype, 'sendPasswordReset'],
            [NotificationsController.prototype, 'updateContact'],
            [AppSettingsController.prototype, 'getAdminSettings'],
        ];

        for (const [proto, methodName] of staffAndAdminMethods) {
            const roles = Reflect.getMetadata(
                ROLES_KEY,
                (proto as Record<string, unknown>)[methodName] as object,
            );
            expect(roles).toEqual([RoleCode.ADMIN, RoleCode.STAFF]);
        }
    });

    it('AppSettingsService rejects unsafe URLs/colors and persists valid no-code settings with audit log', async () => {
        const prismaMock = {
            appSetting: {
                findUnique: jest.fn().mockResolvedValue(null),
                upsert: jest.fn().mockImplementation(async ({ create }) => ({
                    key: create.key,
                    value: create.value,
                    updatedAt: new Date('2026-12-27T14:00:00.000Z'),
                })),
            },
        };
        const redisMock = {
            getJson: jest.fn().mockResolvedValue(null),
            setJson: jest.fn().mockResolvedValue(undefined),
            invalidateByPrefix: jest.fn().mockResolvedValue(undefined),
        };
        const auditLogs = { record: jest.fn().mockResolvedValue(undefined) };

        const service = new AppSettingsService(
            prismaMock as never,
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

        await expect(
            service.updateSiteSettings({ logoUrl: 'javascript:alert(1)' }, adminActor),
        ).rejects.toThrow(BadRequestException);

        await expect(
            service.updateSiteSettings({ brandAccentColor: 'red' }, adminActor),
        ).rejects.toThrow(BadRequestException);

        const updated = await service.updateSiteSettings(
            {
                storeName: 'Julie Boutique',
                domesticShippingFeeUsd: '2.5',
                exchangeRateUsdToVnd: 25500,
                announcementEnabled: true,
                announcementText: 'Khuyến mãi cuối năm!',
            },
            adminActor,
            '127.0.0.1',
        );

        expect(updated.storeName).toBe('Julie Boutique');
        expect(updated.domesticShippingFeeUsd).toBe('2.50');
        expect(updated.exchangeRateUsdToVnd).toBe(25500);
        expect(updated.announcementEnabled).toBe(true);
        expect(prismaMock.appSetting.upsert).toHaveBeenCalledTimes(1);
        expect(redisMock.invalidateByPrefix).toHaveBeenCalledWith('cache:settings:');
        expect(auditLogs.record).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'ADMIN_SITE_SETTINGS_UPDATED',
                entityType: 'AppSetting',
                entityId: 'site_settings',
            }),
        );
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

    it('UsersService.issuePasswordResetForCustomer blocks STAFF from resetting ADMIN accounts but allows CUSTOMER', async () => {
        const prismaMock = {
            user: {
                findFirst: jest
                    .fn()
                    .mockResolvedValueOnce({
                        id: 1,
                        username: 'admin',
                        email: 'admin@julie.local',
                        userRoles: [{ role: { code: 'ADMIN' } }],
                    })
                    .mockResolvedValueOnce({
                        id: 5,
                        username: 'customer1',
                        email: 'customer1@julie.local',
                        userRoles: [{ role: { code: 'CUSTOMER' } }],
                    }),
            },
            passwordResetToken: {
                updateMany: jest.fn().mockResolvedValue({ count: 0 }),
                create: jest.fn().mockResolvedValue({ id: 'tok-1' }),
            },
            $transaction: jest.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
        };
        const auditLogs = { record: jest.fn().mockResolvedValue(undefined) };
        const notifications = {
            sendPasswordResetEmail: jest.fn().mockResolvedValue({ deliveryMode: 'console' }),
        };

        const service = new UsersService(
            prismaMock as never,
            {} as never,
            {} as never,
            auditLogs as never,
            undefined,
            notifications as never,
        );

        const staffActor = {
            userId: 2,
            username: 'staff',
            email: 'staff@julie.local',
            fullname: 'Staff Member',
            roles: [RoleCode.STAFF],
            sessionId: 'sess-staff',
            csrfToken: 'csrf-staff',
        };

        await expect(
            service.issuePasswordResetForCustomer(1, staffActor, '127.0.0.1'),
        ).rejects.toThrow(ForbiddenException);

        const res = await service.issuePasswordResetForCustomer(5, staffActor, '127.0.0.1');
        expect(res.email).toBe('customer1@julie.local');
        expect(res.resetLink).toContain('/auth/reset-password?token=');
        expect(auditLogs.record).toHaveBeenCalledWith(
            expect.objectContaining({
                action: 'STAFF_PASSWORD_RESET_ISSUED',
                entityType: 'User',
                entityId: 5,
            }),
        );
    });

    it('OrdersService.getCheckoutQuote computes authoritative live shipping, FX rate and line VND totals from backend services', async () => {
        const cartService = {
            getCart: jest.fn().mockResolvedValue({
                items: [
                    {
                        productId: 1001,
                        quantity: 2,
                        unitPrice: '50.00',
                        unitPriceNumber: 50,
                        subtotal: '100.00',
                        subtotalNumber: 100,
                        addedAt: '2026-12-27T00:00:00.000Z',
                        product: {
                            id: 1001,
                            name: 'Aniseed Syrup',
                            imageUrl: '/assets/img/logo.png',
                            thumbnailUrl: '/assets/img/logo.png',
                            price: '50.00',
                            priceNumber: 50,
                            quantity: 10,
                            available: true,
                        },
                    },
                ],
                totalQuantity: 2,
                totalAmount: '100.00',
                totalAmountNumber: 100,
                currency: 'USD',
            }),
        };
        const appSettings = {
            getRuntimeBusinessConfig: jest.fn().mockResolvedValue({
                domesticShippingFeeUsd: 2.5,
                internationalShippingFeeUsd: 18,
                exchangeRateUsdToVnd: 25500,
                orderReservationTtlMinutes: 15,
                lowStockThreshold: 5,
            }),
        };

        const service = new OrdersService(
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            {} as never,
            appSettings as never,
            cartService as never,
        );

        const vnQuote = await service.getCheckoutQuote(7, 'Vietnam');
        expect(vnQuote.isDomesticVietnam).toBe(true);
        expect(vnQuote.subtotalUsd).toBe('100.00');
        expect(vnQuote.shippingFeeUsd).toBe('2.50');
        expect(vnQuote.totalUsd).toBe('102.50');
        expect(vnQuote.totalVnd).toBe(2613750);
        expect(vnQuote.items[0].lineAmountVnd).toBe(2550000);

        const intlQuote = await service.getCheckoutQuote(7, 'Singapore');
        expect(intlQuote.isDomesticVietnam).toBe(false);
        expect(intlQuote.shippingFeeUsd).toBe('18.00');
        expect(intlQuote.totalUsd).toBe('118.00');
        expect(intlQuote.totalVnd).toBe(3009000);
    });
});
