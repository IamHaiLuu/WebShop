import { Prisma } from '@prisma/client';
import {
    OrderCancelReason,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
    RoleCode,
} from '@webshop/contracts';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { InventoryService } from '../src/modules/inventory/inventory.module';
import { PrismaOrdersRepository } from '../src/modules/orders/infrastructure/repositories/prisma-orders.repository';
import { PaymentsService } from '../src/modules/payments/payments.module';
import type { ProductsService } from '../src/modules/products/products.module';
import type { RedisService } from '../src/infrastructure/redis/redis.service';
import type { AuditLogsService } from '../src/modules/audit-logs/audit-logs.module';
import type { AuthenticatedSessionUser } from '../src/common/decorators/auth.decorators';
import { resetCachedEnvForTests } from '../src/config/env.config';

const pgTestUrl = process.env.TEST_POSTGRES_URL;

// In GitHub Actions CI (`CI=true`), TEST_POSTGRES_URL MUST be provided and executed against real PostgreSQL 16.
if (process.env.CI === 'true' && !pgTestUrl) {
    throw new Error(
        'CI requires TEST_POSTGRES_URL to execute real PostgreSQL integration tests for checkout & payment callbacks.',
    );
}

const describePg = pgTestUrl ? describe : describe.skip;

describePg(
    'Real PostgreSQL Integration: Order Creation, UUID Row-Locked Callback & Idempotency',
    () => {
        let prisma: PrismaService;
        let inventoryService: InventoryService;
        let ordersRepo: PrismaOrdersRepository;
        let paymentsService: PaymentsService;

        const testCategoryId = 'PG_IT_CAT';
        let testUserId = 0;
        let testProductId = 0;

        const adminActor: AuthenticatedSessionUser = {
            sessionId: 'pg-it-sess',
            csrfToken: 'pg-it-csrf',
            userId: 0,
            username: 'pg_it_admin',
            email: 'pg_it_admin@test.local',
            fullname: 'PG Integration Admin',
            roles: [RoleCode.ADMIN, RoleCode.STAFF, RoleCode.CUSTOMER],
        };

        beforeAll(async () => {
            process.env.NODE_ENV = 'test';
            process.env.DATABASE_URL = pgTestUrl;
            resetCachedEnvForTests();

            prisma = new PrismaService();
            await prisma.$connect();

            const productsStub = {
                invalidateProductCaches: jest.fn().mockResolvedValue(undefined),
            } as unknown as ProductsService;
            const redisStub = {
                invalidateByPrefix: jest.fn().mockResolvedValue(undefined),
            } as unknown as RedisService;
            const auditStub = {
                record: jest.fn().mockResolvedValue(undefined),
            } as unknown as AuditLogsService;

            inventoryService = new InventoryService(prisma, productsStub);
            ordersRepo = new PrismaOrdersRepository(prisma, inventoryService);
            paymentsService = new PaymentsService(
                prisma,
                redisStub,
                inventoryService,
                productsStub,
                auditStub,
            );

            await prisma.category.upsert({
                where: { id: testCategoryId },
                update: { name: 'PG Integration Category', note: 'PG', description: 'PG test' },
                create: {
                    id: testCategoryId,
                    name: 'PG Integration Category',
                    note: 'PG',
                    description: 'PG test',
                },
            });

            const uniqueSuffix = Date.now();
            const user = await prisma.user.create({
                data: {
                    username: `pg_it_user_${uniqueSuffix}`,
                    email: `pg_it_user_${uniqueSuffix}@test.local`,
                    fullname: 'PG Integration Buyer',
                    passwordHash: 'argon2-test-hash-not-used-for-login',
                    isActive: true,
                },
            });
            testUserId = user.id;
            adminActor.userId = user.id;

            const product = await prisma.product.create({
                data: {
                    name: `PG Integration Watch ${uniqueSuffix}`,
                    normalizedName: `pg integration watch ${uniqueSuffix}`,
                    price: new Prisma.Decimal('30.00'),
                    currency: 'USD',
                    quantity: 10,
                    available: true,
                    categoryId: testCategoryId,
                },
            });
            testProductId = product.id;
        });

        afterAll(async () => {
            if (prisma) {
                if (testUserId) {
                    const userOrders = await prisma.order.findMany({
                        where: { userId: testUserId },
                        select: { id: true },
                    });
                    const orderIds = userOrders.map((o) => o.id);
                    if (orderIds.length > 0) {
                        await prisma.inventoryTransaction.deleteMany({
                            where: { orderId: { in: orderIds } },
                        });
                        await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
                        await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
                        await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
                    }
                    await prisma.cart.deleteMany({ where: { userId: testUserId } });
                    await prisma.user.deleteMany({ where: { id: testUserId } });
                }
                if (testProductId) {
                    await prisma.inventoryTransaction.deleteMany({
                        where: { productId: testProductId },
                    });
                    await prisma.product.deleteMany({ where: { id: testProductId } });
                }
                await prisma.category.deleteMany({ where: { id: testCategoryId } });
                await prisma.$disconnect();
            }
        });

        it('creates checkout order, processes UUID-locked payment callback, handles duplicate callback idempotently, and reconciles REFUND_PENDING -> REFUNDED on real PostgreSQL', async () => {
            const cart = await prisma.cart.upsert({
                where: { userId: testUserId },
                update: {},
                create: { userId: testUserId },
            });
            await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
            await prisma.cartItem.create({
                data: {
                    cartId: cart.id,
                    productId: testProductId,
                    quantity: 2,
                    unitPrice: new Prisma.Decimal('30.00'),
                },
            });

            // 1. Create order atomically ($30 * 2 = $60.00 -> 1,500,000 VND -> 150,000,000 minor units)
            const created = await ordersRepo.createCheckoutOrderAtomically({
                userId: testUserId,
                orderCode: `WS-PGIT-${Date.now()}`,
                address: 'Km 10 Nguyen Trai, Ha Dong, Ha Noi',
                country: 'Vietnam',
                postalCode: '100000',
                shippingFeeUsd: '0.00',
                provider: PaymentProviderCode.MOCK,
                exchangeRateUsdToVnd: 25000,
                reservationTtlMinutes: 15,
                allowPriceSync: false,
                expectedTotalUsd: '60.00',
                idempotencyKey: `pg-idem-${Date.now()}`,
            });

            expect(created.order.orderStatus).toBe(OrderStatus.PENDING);
            expect(created.order.paymentStatus).toBe(PaymentStatus.PENDING);
            expect(created.order.totalAmount).toBe('60.00');
            expect(created.order.totalAmountVnd).toBe('1500000');

            const afterCheckoutProd = await prisma.product.findUniqueOrThrow({
                where: { id: testProductId },
            });
            expect(afterCheckoutProd.quantity).toBe(8);

            // 2. First payment callback (executes real PostgreSQL `WHERE "id" = $1::uuid FOR UPDATE`)
            const verifiedCallback = {
                signatureValid: true,
                isSuccess: true,
                transactionRef: created.transactionRef,
                externalTransactionId: `VNP-PG-REAL-${Date.now()}`,
                amountMinor: 150_000_000,
                currency: 'VND',
                responseCode: '00',
                message: 'Confirm Success',
            };

            const firstCb = await paymentsService.processVerifiedCallback(
                PaymentProviderCode.MOCK,
                verifiedCallback,
                '127.0.0.1',
            );
            expect(firstCb.status).toBe('PAID');
            expect(firstCb.rspCode).toBe('00');
            expect(firstCb.alreadyProcessed).toBe(false);

            // 3. Receive the EXACT SAME callback again (simulating simultaneous VNPay Return + IPN replay)
            const duplicateCb = await paymentsService.processVerifiedCallback(
                PaymentProviderCode.MOCK,
                verifiedCallback,
                '127.0.0.1',
            );
            expect(duplicateCb.status).toBe('PAID');
            expect(duplicateCb.rspCode).toBe('02');
            expect(duplicateCb.alreadyProcessed).toBe(true);

            const commitTxCount = await prisma.inventoryTransaction.count({
                where: { orderId: created.order.id, type: 'COMMIT' },
            });
            expect(commitTxCount).toBe(1);

            // 4. Cancel PAID order on real PostgreSQL -> transitions to REFUND_PENDING (not REFUNDED) + restores stock
            const cancelled = await ordersRepo.updateOrderStatus(
                created.order.id,
                OrderStatus.CANCELLED,
                testUserId,
            );
            expect(cancelled.orderStatus).toBe(OrderStatus.CANCELLED);
            expect(cancelled.cancelReason).toBe(OrderCancelReason.STAFF_CANCELLED);
            expect(cancelled.paymentStatus).toBe(PaymentStatus.REFUND_PENDING);
            expect(cancelled.payments?.[0]?.status).toBe(PaymentStatus.REFUND_PENDING);
            expect(cancelled.payments?.[0]?.refundRequestId).toBeTruthy();

            const restoredProd = await prisma.product.findUniqueOrThrow({
                where: { id: testProductId },
            });
            expect(restoredProd.quantity).toBe(10);

            // 5. Confirm gateway refund -> transitions REFUND_PENDING -> REFUNDED with reconciliation transaction ID
            const confirmedRefund = await paymentsService.executeOrConfirmOrderRefund({
                orderId: created.order.id,
                actor: adminActor,
                clientIp: '127.0.0.1',
            });
            expect(confirmedRefund.refundTransactionId).toMatch(/^MOCK-RFD-/);

            const finalOrder = await ordersRepo.findById(created.order.id);
            expect(finalOrder!.paymentStatus).toBe(PaymentStatus.REFUNDED);
            expect(finalOrder!.payments?.[0]?.status).toBe(PaymentStatus.REFUNDED);
            expect(finalOrder!.payments?.[0]?.refundTransactionId).toBe(
                confirmedRefund.refundTransactionId,
            );
        });
    },
);
