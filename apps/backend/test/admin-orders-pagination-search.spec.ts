import { OrderDto, OrderStatus, PaymentProviderCode, PaymentStatus } from '@webshop/contracts';
import { removeVietnameseAccents } from '@webshop/shared-utils';
import { OrdersController } from '../src/modules/orders/presentation/orders.controller';
import { OrdersService } from '../src/modules/orders/application/services/orders.service';
import type { OrdersRepository } from '../src/modules/orders/domain/repositories/orders.repository';
import type { PaymentsService } from '../src/modules/payments/payments.module';
import type { ProductsService } from '../src/modules/products/products.module';
import type { RedisService } from '../src/infrastructure/redis/redis.service';
import type { AuditLogsService } from '../src/modules/audit-logs/audit-logs.module';

function buildMockOrder(index: number, overrides: Partial<OrderDto> = {}): OrderDto {
    const padded = String(index).padStart(4, '0');
    const createdAt = new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString();
    return {
        id: index,
        orderCode: `WS-20260101-${padded}`,
        userId: 100 + index,
        username: `customer_${padded}`,
        customerFullname: `Khách hàng ${padded}`,
        customerEmail: `customer_${padded}@example.com`,
        address: `${index} Nguyễn Trãi, Hà Nội`,
        country: 'Vietnam',
        postalCode: '100000',
        orderStatus: index % 3 === 0 ? OrderStatus.COMPLETED : OrderStatus.PENDING,
        paymentStatus: index % 3 === 0 ? PaymentStatus.PAID : PaymentStatus.PENDING,
        currency: 'USD',
        subtotalAmount: '50.00',
        shippingFeeUsd: '0.00',
        totalAmount: '50.00',
        totalAmountNumber: 50,
        exchangeRateUsdToVnd: 25000,
        totalAmountVnd: '1250000',
        vnpayTransactionId: null,
        reservationExpiresAt: null,
        cancelReason: null,
        canContinuePayment: false,
        createDate: createdAt.slice(0, 10),
        createdAt,
        items: [
            {
                id: `item-${padded}`,
                productId: 1001,
                productNameSnapshot: 'Aniseed Syrup',
                productImageSnapshot: '/assets/img/logo.png',
                unitPrice: '50.00',
                unitPriceNumber: 50,
                quantity: 1,
                lineTotal: '50.00',
                lineTotalNumber: 50,
            },
        ],
        payments: [
            {
                id: `pay-${padded}`,
                provider: PaymentProviderCode.MOCK,
                status: index % 3 === 0 ? PaymentStatus.PAID : PaymentStatus.PENDING,
                transactionRef: `WS-20260101-${padded}-TX`,
                externalTransactionId: null,
                amountUsd: '50.00',
                exchangeRateUsdToVnd: 25000,
                amountVnd: '1250000',
                responseCode: null,
                paidAt: null,
                createdAt,
            },
        ],
        ...overrides,
    };
}

describe('Admin Orders server-side search, filters, and pagination (>100 orders)', () => {
    const dataset: OrderDto[] = Array.from({ length: 125 }, (_, i) => {
        const idx = i + 1;
        if (idx === 1) {
            return buildMockOrder(1, {
                orderCode: 'WS-20250101-OLD001',
                username: 'legacy_buyer',
                customerFullname: 'Đặng Thị Hồng Nhung',
                customerEmail: 'hongnhung.legacy@example.com',
                orderStatus: OrderStatus.COMPLETED,
                paymentStatus: PaymentStatus.PAID,
            });
        }
        if (idx === 2) {
            return buildMockOrder(2, {
                orderCode: 'WS-20250102-OLD002',
                username: 'tran_minh_khoi',
                customerFullname: 'Trần Minh Khôi',
                orderStatus: OrderStatus.CANCELLED,
                paymentStatus: PaymentStatus.CANCELLED,
            });
        }
        return buildMockOrder(idx);
    });

    let controller: OrdersController;

    beforeEach(() => {
        const repoMock: Partial<OrdersRepository> = {
            findAllPaginated: jest.fn(
                async ({ page, limit, orderStatus, paymentStatus, search }) => {
                    const sorted = [...dataset].sort((a, b) => b.id - a.id);
                    const filtered = sorted.filter((o) => {
                        if (orderStatus && o.orderStatus !== orderStatus) return false;
                        if (paymentStatus && o.paymentStatus !== paymentStatus) return false;
                        if (search && search.trim()) {
                            const raw = search.trim().toLowerCase();
                            const norm = removeVietnameseAccents(raw);
                            const strippedId = raw.replace(/^#/, '');
                            const matchesDirect =
                                o.orderCode.toLowerCase().includes(raw) ||
                                o.username.toLowerCase().includes(raw) ||
                                o.customerFullname.toLowerCase().includes(raw) ||
                                o.customerEmail.toLowerCase().includes(raw) ||
                                o.address.toLowerCase().includes(raw) ||
                                (/^\d+$/.test(strippedId) && o.id === Number(strippedId));
                            const matchesAccentInsensitive =
                                norm.length > 0 &&
                                removeVietnameseAccents(
                                    `${o.customerFullname} ${o.address}`,
                                ).includes(norm);
                            if (!matchesDirect && !matchesAccentInsensitive) return false;
                        }
                        return true;
                    });

                    const start = (page - 1) * limit;
                    return {
                        items: filtered.slice(start, start + limit),
                        totalItems: filtered.length,
                    };
                },
            ),
        };

        const service = new OrdersService(
            repoMock as OrdersRepository,
            {} as PaymentsService,
            {} as ProductsService,
            {} as RedisService,
            {} as AuditLogsService,
        );
        controller = new OrdersController(service);
    });

    it('paginates beyond 100 orders and reaches the oldest page accurately', async () => {
        const page1 = await controller.listAll('1', '10');
        expect(page1.totalItems).toBe(125);
        expect(page1.totalPages).toBe(13);
        expect(page1.items).toHaveLength(10);
        expect(page1.items[0].id).toBe(125);

        const page13 = await controller.listAll('13', '10');
        expect(page13.page).toBe(13);
        expect(page13.items).toHaveLength(5);
        expect(page13.items.map((o) => o.id)).toEqual([5, 4, 3, 2, 1]);
    });

    it('finds an old order beyond the newest 100 orders by order code', async () => {
        const res = await controller.listAll('1', '10', undefined, undefined, 'OLD001');
        expect(res.totalItems).toBe(1);
        expect(res.items[0].id).toBe(1);
        expect(res.items[0].orderCode).toBe('WS-20250101-OLD001');
    });

    it('finds an old order beyond the newest 100 orders by customer name with or without Vietnamese accents', async () => {
        const withAccents = await controller.listAll(
            '1',
            '10',
            undefined,
            undefined,
            'Đặng Thị Hồng Nhung',
        );
        expect(withAccents.totalItems).toBe(1);
        expect(withAccents.items[0].orderCode).toBe('WS-20250101-OLD001');

        const withoutAccents = await controller.listAll(
            '1',
            '10',
            undefined,
            undefined,
            'Dang Thi Hong Nhung',
        );
        expect(withoutAccents.totalItems).toBe(1);
        expect(withoutAccents.items[0].orderCode).toBe('WS-20250101-OLD001');
    });

    it('combines status filters with keyword search across all 125 orders', async () => {
        const matchPaidCompleted = await controller.listAll(
            '1',
            '10',
            PaymentStatus.PAID,
            OrderStatus.COMPLETED,
            'OLD001',
        );
        expect(matchPaidCompleted.totalItems).toBe(1);

        const mismatchStatus = await controller.listAll(
            '1',
            '10',
            PaymentStatus.PENDING,
            OrderStatus.PENDING,
            'OLD001',
        );
        expect(mismatchStatus.totalItems).toBe(0);
    });
});
