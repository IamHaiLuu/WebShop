import { BadRequestException, ConflictException } from '@nestjs/common';
import {
    InventoryTxTypeEnum,
    OrderCancelReasonEnum,
    OrderStatusEnum,
    PaymentProviderEnum,
    PaymentStatusEnum,
    Prisma,
} from '@prisma/client';
import {
    OrderCancelReason,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
    RoleCode,
} from '@webshop/contracts';
import { PrismaOrdersRepository } from '../src/modules/orders/infrastructure/repositories/prisma-orders.repository';
import { InventoryService } from '../src/modules/inventory/inventory.module';
import { PaymentsService } from '../src/modules/payments/payments.module';
import { VerifiedPaymentCallback } from '../src/modules/payments/infrastructure/payment.providers';
import type { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import type { ProductsService } from '../src/modules/products/products.module';
import type { RedisService } from '../src/infrastructure/redis/redis.service';
import type { AuditLogsService } from '../src/modules/audit-logs/audit-logs.module';
import type { AuthenticatedSessionUser } from '../src/common/decorators/auth.decorators';

class RowLockManager {
    private readonly queues = new Map<string, Promise<void>>();

    async acquire(key: string): Promise<() => void> {
        const previous = this.queues.get(key) ?? Promise.resolve();
        let releaseFn!: () => void;
        const current = new Promise<void>((resolve) => {
            releaseFn = resolve;
        });
        const chained = previous.then(() => current);
        this.queues.set(key, chained);

        await previous;
        return () => {
            releaseFn();
            if (this.queues.get(key) === chained) {
                this.queues.delete(key);
            }
        };
    }
}

interface UserRow {
    id: number;
    username: string;
    fullname: string;
    email: string;
}

interface ProductRow {
    id: number;
    name: string;
    price: Prisma.Decimal;
    quantity: number;
    available: boolean;
    deletedAt: Date | null;
    primaryMediaId: string | null;
    legacyImageUrl: string | null;
}

interface CartRow {
    id: string;
    userId: number;
}

interface CartItemRow {
    id: string;
    cartId: string;
    productId: number;
    quantity: number;
    unitPrice: Prisma.Decimal;
}

interface OrderRow {
    id: number;
    orderCode: string;
    idempotencyKey: string | null;
    userId: number;
    address: string;
    country: string | null;
    postalCode: string | null;
    orderStatus: OrderStatusEnum;
    paymentStatus: PaymentStatusEnum;
    currency: string;
    subtotalAmount: Prisma.Decimal | null;
    shippingFeeUsd: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    vnpayTransactionId: string | null;
    reservationExpiresAt: Date | null;
    inventoryReleasedAt: Date | null;
    cancelReason: OrderCancelReasonEnum | null;
    cancelledByUserId: number | null;
    cancelledAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
}

interface OrderItemRow {
    id: string;
    orderId: number;
    productId: number | null;
    productNameSnapshot: string;
    productImageSnapshot: string;
    unitPrice: Prisma.Decimal;
    quantity: number;
    lineTotal: Prisma.Decimal;
}

interface PaymentRow {
    id: string;
    orderId: number;
    provider: PaymentProviderEnum;
    status: PaymentStatusEnum;
    transactionRef: string;
    externalTransactionId: string | null;
    refundRequestId: string | null;
    refundTransactionId: string | null;
    refundReason: string | null;
    refundRequestedAt: Date | null;
    refundedAt: Date | null;
    amountUsd: Prisma.Decimal;
    exchangeRateUsdToVnd: Prisma.Decimal | null;
    amountVnd: Prisma.Decimal | null;
    responseCode: string | null;
    callbackPayload: unknown;
    paidAt: Date | null;
    createdAt: Date;
}

interface InventoryTxRow {
    id: string;
    productId: number;
    orderId: number | null;
    actorUserId: number | null;
    type: InventoryTxTypeEnum;
    quantityDelta: number;
    balanceAfter: number;
    note: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class LockingInMemoryPrismaHarness {
    readonly locks = new RowLockManager();
    readonly users = new Map<number, UserRow>();
    readonly products = new Map<number, ProductRow>();
    readonly carts = new Map<string, CartRow>();
    readonly cartItems = new Map<string, CartItemRow>();
    readonly orders = new Map<number, OrderRow>();
    readonly orderItems = new Map<string, OrderItemRow>();
    readonly payments = new Map<string, PaymentRow>();
    readonly inventoryTxs: InventoryTxRow[] = [];

    private nextOrderId = 100;
    private nextSeq = 1;

    onBeforeReserveStock?: (productId: number) => Promise<void> | void;

    private makeUuid(seq: number): string {
        return `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
    }

    seedUser(user: UserRow): void {
        this.users.set(user.id, { ...user });
    }

    seedProduct(prod: {
        id: number;
        name: string;
        price: string;
        quantity: number;
        available?: boolean;
    }): void {
        this.products.set(prod.id, {
            id: prod.id,
            name: prod.name,
            price: new Prisma.Decimal(prod.price),
            quantity: prod.quantity,
            available: prod.available ?? true,
            deletedAt: null,
            primaryMediaId: null,
            legacyImageUrl: '/assets/img/logo.png',
        });
    }

    seedCart(
        userId: number,
        items: Array<{ productId: number; quantity: number; unitPrice: string }>,
    ): string {
        const cartId = this.makeUuid(9000 + userId);
        this.carts.set(cartId, { id: cartId, userId });
        for (const [k, v] of this.cartItems.entries()) {
            if (v.cartId === cartId) this.cartItems.delete(k);
        }
        for (const it of items) {
            const id = `ci-${userId}-${it.productId}`;
            this.cartItems.set(id, {
                id,
                cartId,
                productId: it.productId,
                quantity: it.quantity,
                unitPrice: new Prisma.Decimal(it.unitPrice),
            });
        }
        return cartId;
    }

    private hydrateOrder(order: OrderRow) {
        const user = this.users.get(order.userId)!;
        const items = [...this.orderItems.values()]
            .filter((i) => i.orderId === order.id)
            .sort((a, b) => (a.productId ?? 0) - (b.productId ?? 0));
        const payments = [...this.payments.values()]
            .filter((p) => p.orderId === order.id)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return {
            ...order,
            user: {
                id: user.id,
                username: user.username,
                fullname: user.fullname,
                email: user.email,
            },
            items,
            payments,
        };
    }

    private createClient(
        acquireTxLock?: (key: string) => Promise<void>,
        recordUndo?: (fn: () => void) => void,
    ) {
        const lock = acquireTxLock ?? (async () => {});
        const undo = recordUndo ?? (() => {});

        return {
            $queryRaw: async (strings: TemplateStringsArray, ...values: unknown[]) => {
                const sql = strings.join('?').replace(/\s+/g, ' ').trim();

                if (sql.includes('FROM "carts"') && sql.includes('FOR UPDATE')) {
                    const userId = Number(values[0]);
                    await lock(`cart:${userId}`);
                    const found = [...this.carts.values()].filter((c) => c.userId === userId);
                    return found.map((c) => ({ id: c.id }));
                }

                if (sql.includes('FROM "products"') && sql.includes('FOR UPDATE')) {
                    const productId = Number(values[0]);
                    await lock(`product:${productId}`);
                    const p = this.products.get(productId);
                    if (!p) return [];
                    return [
                        {
                            id: p.id,
                            name: p.name,
                            price: p.price,
                            quantity: p.quantity,
                            available: p.available,
                            deleted_at: p.deletedAt,
                        },
                    ];
                }

                if (sql.startsWith('UPDATE "products" SET "quantity" = "quantity" -')) {
                    const decQty = Number(values[0]);
                    const productId = Number(values[1]);
                    const minQty = Number(values[2]);
                    await lock(`product:${productId}`);

                    if (this.onBeforeReserveStock) {
                        await this.onBeforeReserveStock(productId);
                    }

                    const p = this.products.get(productId);
                    if (!p || p.deletedAt !== null || !p.available || p.quantity < minQty) {
                        return [];
                    }
                    const prevQty = p.quantity;
                    p.quantity -= decQty;
                    undo(() => {
                        p.quantity = prevQty;
                    });
                    return [
                        {
                            id: p.id,
                            name: p.name,
                            price: p.price,
                            quantity: p.quantity,
                            primary_media_id: p.primaryMediaId,
                            legacy_image_url: p.legacyImageUrl,
                        },
                    ];
                }

                if (sql.includes('FROM "orders"') && sql.includes('FOR UPDATE')) {
                    const orderId = Number(values[0]);
                    await lock(`order:${orderId}`);
                    const o = this.orders.get(orderId);
                    if (!o) return [];
                    return [
                        {
                            id: o.id,
                            order_code: o.orderCode,
                            order_status: o.orderStatus,
                            payment_status: o.paymentStatus,
                            inventory_released_at: o.inventoryReleasedAt,
                            reservation_expires_at: o.reservationExpiresAt,
                            cancel_reason: o.cancelReason,
                        },
                    ];
                }

                if (
                    sql.includes('FROM "payments"') &&
                    sql.includes('WHERE "order_id" =') &&
                    sql.includes('FOR UPDATE')
                ) {
                    const orderId = Number(values[0]);
                    const list = [...this.payments.values()]
                        .filter((p) => p.orderId === orderId)
                        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
                    for (const p of list) {
                        await lock(`payment:${p.id}`);
                    }
                    return list.map((p) => ({
                        id: p.id,
                        status: p.status,
                        refund_request_id: p.refundRequestId,
                    }));
                }

                if (
                    sql.includes('FROM "payments"') &&
                    sql.includes('WHERE "id" =') &&
                    sql.includes('FOR UPDATE')
                ) {
                    // Enforce PostgreSQL `uuid = text` strict rule in unit harness too!
                    if (!sql.includes('?::uuid')) {
                        throw new Error(
                            'ERROR: operator does not exist: uuid = text (missing ::uuid cast on payments.id)',
                        );
                    }
                    const paymentId = String(values[0]);
                    if (!UUID_REGEX.test(paymentId)) {
                        throw new Error(
                            `ERROR: invalid input syntax for type uuid: "${paymentId}"`,
                        );
                    }
                    await lock(`payment:${paymentId}`);
                    const p = this.payments.get(paymentId);
                    if (!p) return [];
                    return [
                        {
                            id: p.id,
                            order_id: p.orderId,
                            status: p.status,
                            amount_vnd: p.amountVnd ? p.amountVnd.toFixed(0) : null,
                            amount_usd: p.amountUsd.toFixed(2),
                            external_transaction_id: p.externalTransactionId,
                            refund_request_id: p.refundRequestId,
                        },
                    ];
                }

                if (sql.startsWith('UPDATE "orders" SET "inventory_released_at" = NOW()')) {
                    const orderId = Number(values[0]);
                    await lock(`order:${orderId}`);
                    const o = this.orders.get(orderId);
                    if (!o || o.inventoryReleasedAt !== null) {
                        return [];
                    }
                    o.inventoryReleasedAt = new Date();
                    undo(() => {
                        o.inventoryReleasedAt = null;
                    });
                    return [{ id: o.id }];
                }

                throw new Error(`Unhandled $queryRaw SQL in test harness: ${sql}`);
            },

            cartItem: {
                findMany: async ({ where }: { where: { cartId: string } }) => {
                    return [...this.cartItems.values()]
                        .filter((ci) => ci.cartId === where.cartId)
                        .sort((a, b) => a.productId - b.productId)
                        .map((ci) => ({ ...ci }));
                },
                update: async ({
                    where,
                    data,
                }: {
                    where: { id: string };
                    data: { unitPrice: Prisma.Decimal };
                }) => {
                    const existing = this.cartItems.get(where.id)!;
                    const prev = existing.unitPrice;
                    existing.unitPrice = data.unitPrice;
                    undo(() => {
                        existing.unitPrice = prev;
                    });
                    return { ...existing };
                },
                deleteMany: async ({ where }: { where: { cartId: string } }) => {
                    const removed: CartItemRow[] = [];
                    for (const [id, ci] of this.cartItems.entries()) {
                        if (ci.cartId === where.cartId) {
                            removed.push(ci);
                            this.cartItems.delete(id);
                        }
                    }
                    undo(() => {
                        for (const ci of removed) {
                            this.cartItems.set(ci.id, ci);
                        }
                    });
                    return { count: removed.length };
                },
            },

            product: {
                findUnique: async ({ where }: { where: { id: number } }) => {
                    const p = this.products.get(where.id);
                    return p ? { ...p } : null;
                },
                update: async ({
                    where,
                    data,
                }: {
                    where: { id: number };
                    data: { quantity: { increment: number } };
                }) => {
                    await lock(`product:${where.id}`);
                    const p = this.products.get(where.id)!;
                    const prevQty = p.quantity;
                    p.quantity += data.quantity.increment;
                    undo(() => {
                        p.quantity = prevQty;
                    });
                    return { quantity: p.quantity };
                },
            },

            order: {
                findUnique: async ({
                    where,
                }: {
                    where: {
                        id?: number;
                        userId_idempotencyKey?: { userId: number; idempotencyKey: string };
                    };
                }) => {
                    if (where.id !== undefined) {
                        const o = this.orders.get(where.id);
                        return o ? this.hydrateOrder(o) : null;
                    }
                    if (where.userId_idempotencyKey) {
                        const { userId, idempotencyKey } = where.userId_idempotencyKey;
                        const o = [...this.orders.values()].find(
                            (ord) => ord.userId === userId && ord.idempotencyKey === idempotencyKey,
                        );
                        return o ? this.hydrateOrder(o) : null;
                    }
                    return null;
                },
                findUniqueOrThrow: async ({ where }: { where: { id: number } }) => {
                    const o = this.orders.get(where.id);
                    if (!o) throw new Error(`Order ${where.id} not found`);
                    return this.hydrateOrder(o);
                },
                findMany: async ({
                    where,
                }: {
                    where?: {
                        orderStatus?: OrderStatusEnum;
                        paymentStatus?: PaymentStatusEnum;
                        inventoryReleasedAt?: null;
                        reservationExpiresAt?: { lt: Date };
                    };
                }) => {
                    return [...this.orders.values()]
                        .filter((o) => {
                            if (!where) return true;
                            if (where.orderStatus && o.orderStatus !== where.orderStatus) {
                                return false;
                            }
                            if (where.paymentStatus && o.paymentStatus !== where.paymentStatus) {
                                return false;
                            }
                            if (
                                where.inventoryReleasedAt === null &&
                                o.inventoryReleasedAt !== null
                            ) {
                                return false;
                            }
                            if (
                                where.reservationExpiresAt?.lt &&
                                (!o.reservationExpiresAt ||
                                    o.reservationExpiresAt >= where.reservationExpiresAt.lt)
                            ) {
                                return false;
                            }
                            return true;
                        })
                        .map((o) => this.hydrateOrder(o));
                },
                create: async ({ data }: { data: Record<string, unknown> }) => {
                    const userId = data.userId as number;
                    const idempotencyKey = (data.idempotencyKey as string | null) ?? null;
                    if (idempotencyKey) {
                        const dup = [...this.orders.values()].find(
                            (o) => o.userId === userId && o.idempotencyKey === idempotencyKey,
                        );
                        if (dup) {
                            throw new Error(
                                'Unique constraint failed on (user_id, idempotency_key)',
                            );
                        }
                    }

                    const id = ++this.nextOrderId;
                    const now = new Date();
                    const row: OrderRow = {
                        id,
                        orderCode: data.orderCode as string,
                        idempotencyKey,
                        userId,
                        address: data.address as string,
                        country: (data.country as string | null) ?? 'Vietnam',
                        postalCode: (data.postalCode as string | null) ?? '',
                        orderStatus: data.orderStatus as OrderStatusEnum,
                        paymentStatus: data.paymentStatus as PaymentStatusEnum,
                        currency: (data.currency as string) ?? 'USD',
                        subtotalAmount: (data.subtotalAmount as Prisma.Decimal | null) ?? null,
                        shippingFeeUsd:
                            (data.shippingFeeUsd as Prisma.Decimal) ?? new Prisma.Decimal(0),
                        totalAmount: data.totalAmount as Prisma.Decimal,
                        vnpayTransactionId: null,
                        reservationExpiresAt: (data.reservationExpiresAt as Date | null) ?? null,
                        inventoryReleasedAt: null,
                        cancelReason: null,
                        cancelledByUserId: null,
                        cancelledAt: null,
                        createdAt: now,
                        updatedAt: now,
                    };
                    this.orders.set(id, row);

                    const createdItemIds: string[] = [];
                    const itemsCreate =
                        (data.items as { create: Array<Record<string, unknown>> } | undefined)
                            ?.create ?? [];
                    for (const ic of itemsCreate) {
                        const itemId = this.makeUuid(++this.nextSeq);
                        createdItemIds.push(itemId);
                        this.orderItems.set(itemId, {
                            id: itemId,
                            orderId: id,
                            productId: ic.productId as number,
                            productNameSnapshot: ic.productNameSnapshot as string,
                            productImageSnapshot: ic.productImageSnapshot as string,
                            unitPrice: ic.unitPrice as Prisma.Decimal,
                            quantity: ic.quantity as number,
                            lineTotal: ic.lineTotal as Prisma.Decimal,
                        });
                    }

                    const createdPaymentIds: string[] = [];
                    const paymentsCreate =
                        (data.payments as { create: Array<Record<string, unknown>> } | undefined)
                            ?.create ?? [];
                    for (const pc of paymentsCreate) {
                        const payId = this.makeUuid(++this.nextSeq);
                        createdPaymentIds.push(payId);
                        this.payments.set(payId, {
                            id: payId,
                            orderId: id,
                            provider: pc.provider as PaymentProviderEnum,
                            status: pc.status as PaymentStatusEnum,
                            transactionRef: pc.transactionRef as string,
                            externalTransactionId: null,
                            refundRequestId: null,
                            refundTransactionId: null,
                            refundReason: null,
                            refundRequestedAt: null,
                            refundedAt: null,
                            amountUsd: pc.amountUsd as Prisma.Decimal,
                            exchangeRateUsdToVnd:
                                (pc.exchangeRateUsdToVnd as Prisma.Decimal | null) ?? null,
                            amountVnd: (pc.amountVnd as Prisma.Decimal | null) ?? null,
                            responseCode: null,
                            callbackPayload: null,
                            paidAt: null,
                            createdAt: now,
                        });
                    }

                    undo(() => {
                        this.orders.delete(id);
                        for (const itemId of createdItemIds) this.orderItems.delete(itemId);
                        for (const payId of createdPaymentIds) this.payments.delete(payId);
                    });

                    return this.hydrateOrder(row);
                },
                update: async ({
                    where,
                    data,
                }: {
                    where: { id: number };
                    data: Partial<OrderRow>;
                }) => {
                    const o = this.orders.get(where.id)!;
                    const snapshot = { ...o };
                    Object.assign(o, data, { updatedAt: new Date() });
                    undo(() => {
                        Object.assign(o, snapshot);
                    });
                    return this.hydrateOrder(o);
                },
            },

            orderItem: {
                findMany: async ({ where }: { where: { orderId: number } }) => {
                    return [...this.orderItems.values()]
                        .filter((i) => i.orderId === where.orderId)
                        .sort((a, b) => (a.productId ?? 0) - (b.productId ?? 0));
                },
            },

            payment: {
                findUnique: async ({
                    where,
                }: {
                    where: { transactionRef?: string; id?: string };
                }) => {
                    const p = [...this.payments.values()].find(
                        (row) =>
                            (where.transactionRef && row.transactionRef === where.transactionRef) ||
                            (where.id && row.id === where.id),
                    );
                    if (!p) return null;
                    return {
                        ...p,
                        order: this.hydrateOrder(this.orders.get(p.orderId)!),
                    };
                },
                update: async ({
                    where,
                    data,
                }: {
                    where: { id: string };
                    data: Partial<PaymentRow>;
                }) => {
                    const p = this.payments.get(where.id)!;
                    const snapshot = { ...p };
                    Object.assign(p, data);
                    undo(() => {
                        Object.assign(p, snapshot);
                    });
                    return { ...p };
                },
                updateMany: async ({
                    where,
                    data,
                }: {
                    where: { orderId: number; status?: PaymentStatusEnum };
                    data: Partial<PaymentRow>;
                }) => {
                    const matched = [...this.payments.values()].filter(
                        (p) =>
                            p.orderId === where.orderId &&
                            (!where.status || p.status === where.status),
                    );
                    const snapshots = matched.map((p) => ({ ref: p, snap: { ...p } }));
                    for (const p of matched) {
                        Object.assign(p, data);
                    }
                    undo(() => {
                        for (const { ref, snap } of snapshots) {
                            Object.assign(ref, snap);
                        }
                    });
                    return { count: matched.length };
                },
            },

            inventoryTransaction: {
                create: async ({ data }: { data: Omit<InventoryTxRow, 'id'> }) => {
                    const entry: InventoryTxRow = {
                        id: this.makeUuid(++this.nextSeq),
                        ...data,
                    };
                    this.inventoryTxs.push(entry);
                    undo(() => {
                        const idx = this.inventoryTxs.indexOf(entry);
                        if (idx >= 0) this.inventoryTxs.splice(idx, 1);
                    });
                    return entry;
                },
                createMany: async ({ data }: { data: Array<Omit<InventoryTxRow, 'id'>> }) => {
                    const added: InventoryTxRow[] = [];
                    for (const d of data) {
                        const entry: InventoryTxRow = {
                            id: this.makeUuid(++this.nextSeq),
                            ...d,
                        };
                        this.inventoryTxs.push(entry);
                        added.push(entry);
                    }
                    undo(() => {
                        for (const entry of added) {
                            const idx = this.inventoryTxs.indexOf(entry);
                            if (idx >= 0) this.inventoryTxs.splice(idx, 1);
                        }
                    });
                    return { count: added.length };
                },
            },
        };
    }

    asPrismaService(): PrismaService {
        const rootClient = this.createClient();
        const txRunner = {
            ...rootClient,
            $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
                const heldLocks = new Map<string, () => void>();
                const undoStack: Array<() => void> = [];

                const acquireTxLock = async (key: string) => {
                    if (heldLocks.has(key)) return;
                    const release = await this.locks.acquire(key);
                    heldLocks.set(key, release);
                };

                const recordUndo = (undoFn: () => void) => {
                    undoStack.push(undoFn);
                };

                const txClient = this.createClient(acquireTxLock, recordUndo);
                try {
                    return await fn(txClient);
                } catch (err) {
                    for (let i = undoStack.length - 1; i >= 0; i--) {
                        undoStack[i]();
                    }
                    throw err;
                } finally {
                    const releases = [...heldLocks.values()].reverse();
                    for (const release of releases) {
                        release();
                    }
                }
            },
        };
        return txRunner as unknown as PrismaService;
    }
}

describe('Orders, Checkout Concurrency, Refund Lifecycle & Late Callback Distinction', () => {
    let db: LockingInMemoryPrismaHarness;
    let inventoryService: InventoryService;
    let ordersRepo: PrismaOrdersRepository;
    let paymentsService: PaymentsService;

    const adminActor: AuthenticatedSessionUser = {
        sessionId: 'sess-admin',
        csrfToken: 'csrf-admin',
        userId: 1,
        username: 'admin',
        email: 'admin@webshop.local',
        fullname: 'Admin',
        roles: [RoleCode.ADMIN, RoleCode.STAFF, RoleCode.CUSTOMER],
    };

    beforeEach(() => {
        process.env.NODE_ENV = 'test';
        db = new LockingInMemoryPrismaHarness();
        const prisma = db.asPrismaService();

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

        db.seedUser({
            id: 3,
            username: 'user',
            fullname: 'Nguyễn Văn Tèo',
            email: 'user@webshop.local',
        });
        db.seedUser({
            id: 4,
            username: 'anatr',
            fullname: 'Ana Trujillo',
            email: 'anatr@demo.local',
        });
    });

    it('prevents duplicate orders when two concurrent checkout requests read the same cart', async () => {
        db.seedProduct({ id: 1001, name: 'Julie Watch', price: '10.00', quantity: 5 });
        db.seedCart(3, [{ productId: 1001, quantity: 2, unitPrice: '10.00' }]);

        const [res1, res2] = await Promise.allSettled([
            ordersRepo.createCheckoutOrderAtomically({
                userId: 3,
                orderCode: 'WS-CONCURRENT-A1',
                address: '10 Nguyen Trai, Ha Dong',
                country: 'Vietnam',
                postalCode: '100000',
                provider: PaymentProviderCode.MOCK,
                exchangeRateUsdToVnd: 25000,
                reservationTtlMinutes: 15,
                allowPriceSync: false,
            }),
            ordersRepo.createCheckoutOrderAtomically({
                userId: 3,
                orderCode: 'WS-CONCURRENT-A2',
                address: '10 Nguyen Trai, Ha Dong',
                country: 'Vietnam',
                postalCode: '100000',
                provider: PaymentProviderCode.MOCK,
                exchangeRateUsdToVnd: 25000,
                reservationTtlMinutes: 15,
                allowPriceSync: false,
            }),
        ]);

        const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
        const rejected = [res1, res2].filter((r) => r.status === 'rejected');

        expect(fulfilled).toHaveLength(1);
        expect(rejected).toHaveLength(1);
        expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(BadRequestException);
        expect(db.orders.size).toBe(1);
        expect(db.products.get(1001)!.quantity).toBe(3);
    });

    it('returns the exact same order safely when concurrent retries share an Idempotency-Key', async () => {
        db.seedProduct({ id: 1001, name: 'Julie Watch', price: '10.00', quantity: 5 });
        db.seedCart(3, [{ productId: 1001, quantity: 1, unitPrice: '10.00' }]);

        const [first, second] = await Promise.all([
            ordersRepo.createCheckoutOrderAtomically({
                userId: 3,
                orderCode: 'WS-IDEMP-001',
                idempotencyKey: 'idem-checkout-key-0001',
                address: '10 Nguyen Trai, Ha Dong',
                country: 'Vietnam',
                postalCode: '100000',
                provider: PaymentProviderCode.MOCK,
                exchangeRateUsdToVnd: 25000,
                reservationTtlMinutes: 15,
                allowPriceSync: false,
            }),
            ordersRepo.createCheckoutOrderAtomically({
                userId: 3,
                orderCode: 'WS-IDEMP-002',
                idempotencyKey: 'idem-checkout-key-0001',
                address: '10 Nguyen Trai, Ha Dong',
                country: 'Vietnam',
                postalCode: '100000',
                provider: PaymentProviderCode.MOCK,
                exchangeRateUsdToVnd: 25000,
                reservationTtlMinutes: 15,
                allowPriceSync: false,
            }),
        ]);

        expect(first.order.id).toBe(second.order.id);
        expect(first.transactionRef).toBe(second.transactionRef);
        expect([first.reusedIdempotentOrder, second.reusedIdempotentOrder]).toContain(true);
        expect(db.orders.size).toBe(1);
        expect(db.products.get(1001)!.quantity).toBe(4);
    });

    it('blocks checkout with 409 Conflict if price changes from $10 to $20 before stock reservation without customer confirmation', async () => {
        db.seedProduct({ id: 1001, name: 'Julie Perfume', price: '10.00', quantity: 5 });
        db.seedCart(3, [{ productId: 1001, quantity: 1, unitPrice: '10.00' }]);

        db.products.get(1001)!.price = new Prisma.Decimal('20.00');

        await expect(
            ordersRepo.createCheckoutOrderAtomically({
                userId: 3,
                orderCode: 'WS-PRICE-RACE-1',
                address: '10 Nguyen Trai, Ha Dong',
                country: 'Vietnam',
                postalCode: '100000',
                provider: PaymentProviderCode.MOCK,
                exchangeRateUsdToVnd: 25000,
                reservationTtlMinutes: 15,
                allowPriceSync: false,
                expectedTotalUsd: '10.00',
            }),
        ).rejects.toThrow(ConflictException);

        expect(db.orders.size).toBe(0);
        expect(db.products.get(1001)!.quantity).toBe(5);

        const confirmed = await ordersRepo.createCheckoutOrderAtomically({
            userId: 3,
            orderCode: 'WS-PRICE-CONFIRMED',
            address: '10 Nguyen Trai, Ha Dong',
            country: 'Vietnam',
            postalCode: '100000',
            provider: PaymentProviderCode.MOCK,
            exchangeRateUsdToVnd: 25000,
            reservationTtlMinutes: 15,
            allowPriceSync: true,
            expectedTotalUsd: '20.00',
        });

        expect(confirmed.order.totalAmount).toBe('20.00');
        expect(confirmed.order.totalAmountVnd).toBe('500000');
        expect(db.products.get(1001)!.quantity).toBe(4);
    });

    it('sets REFUND_PENDING with refundRequestId when cancelling a PAID order, and only sets REFUNDED after gateway confirms refund', async () => {
        db.seedProduct({ id: 1001, name: 'Julie Camera', price: '100.00', quantity: 5 });
        db.seedCart(3, [{ productId: 1001, quantity: 2, unitPrice: '100.00' }]);

        const created = await ordersRepo.createCheckoutOrderAtomically({
            userId: 3,
            orderCode: 'WS-PAID-CANCEL-1',
            address: '10 Nguyen Trai, Ha Dong',
            country: 'Vietnam',
            postalCode: '100000',
            provider: PaymentProviderCode.MOCK,
            exchangeRateUsdToVnd: 25000,
            reservationTtlMinutes: 15,
            allowPriceSync: false,
        });

        const callback: VerifiedPaymentCallback = {
            signatureValid: true,
            isSuccess: true,
            transactionRef: created.transactionRef,
            externalTransactionId: 'VNP-TXN-999',
            amountMinor: 500_000_000,
            currency: 'VND',
            responseCode: '00',
            message: 'Success',
        };
        await paymentsService.processVerifiedCallback(
            PaymentProviderCode.MOCK,
            callback,
            '127.0.0.1',
        );

        // 1. Staff cancels PAID order -> MUST enter REFUND_PENDING (NOT REFUNDED!) and restore stock
        const cancelled = await ordersRepo.updateOrderStatus(
            created.order.id,
            OrderStatus.CANCELLED,
            1,
        );

        expect(cancelled.orderStatus).toBe(OrderStatus.CANCELLED);
        expect(cancelled.cancelReason).toBe(OrderCancelReason.STAFF_CANCELLED);
        expect(cancelled.paymentStatus).toBe(PaymentStatus.REFUND_PENDING);
        expect(cancelled.payments?.[0]?.status).toBe(PaymentStatus.REFUND_PENDING);
        expect(cancelled.payments?.[0]?.refundRequestId).toMatch(/^RFD-WS-PAID-CANCEL-1-/);
        expect(cancelled.payments?.[0]?.refundTransactionId).toBeNull();
        expect(db.products.get(1001)!.quantity).toBe(5);

        // 2. If gateway refund call fails, status MUST stay REFUND_PENDING (never falsely REFUNDED)
        const mockGateway = paymentsService.getGatewayProvider(PaymentProviderCode.MOCK)!;
        const refundSpy = jest.spyOn(mockGateway, 'requestRefund').mockResolvedValueOnce({
            isConfirmed: false,
            refundTransactionId: null,
            responseCode: '91',
            message: 'VNPay gateway timeout',
        });

        await expect(
            paymentsService.executeOrConfirmOrderRefund({
                orderId: created.order.id,
                actor: adminActor,
                clientIp: '127.0.0.1',
            }),
        ).rejects.toThrow(BadRequestException);

        expect(db.orders.get(created.order.id)!.paymentStatus).toBe(
            PaymentStatusEnum.REFUND_PENDING,
        );
        refundSpy.mockRestore();

        // 3. Once gateway confirms refund (`00`), BOTH order & payment move to REFUNDED with refundTransactionId saved
        const refundConfirmed = await paymentsService.executeOrConfirmOrderRefund({
            orderId: created.order.id,
            actor: adminActor,
            clientIp: '127.0.0.1',
        });

        expect(refundConfirmed.refundTransactionId).toMatch(/^MOCK-RFD-RFD-/);
        const finalOrder = await ordersRepo.findById(created.order.id);
        expect(finalOrder!.paymentStatus).toBe(PaymentStatus.REFUNDED);
        expect(finalOrder!.payments?.[0]?.status).toBe(PaymentStatus.REFUNDED);
        expect(finalOrder!.payments?.[0]?.refundTransactionId).toBe(
            refundConfirmed.refundTransactionId,
        );
    });

    it('distinguishes RESERVATION_EXPIRED (recovers order if stock available) vs STAFF_CANCELLED (never resurrects, marks REFUND_PENDING)', async () => {
        // Case A: Auto-expired (`RESERVATION_EXPIRED`) with available stock -> re-reserves & confirms order
        db.seedProduct({ id: 1003, name: 'Limited Edition Ring', price: '50.00', quantity: 1 });
        db.seedCart(3, [{ productId: 1003, quantity: 1, unitPrice: '50.00' }]);

        const expiredOrder = await ordersRepo.createCheckoutOrderAtomically({
            userId: 3,
            orderCode: 'WS-EXPIRY-RACE-1',
            address: '10 Nguyen Trai, Ha Dong',
            country: 'Vietnam',
            postalCode: '100000',
            provider: PaymentProviderCode.MOCK,
            exchangeRateUsdToVnd: 25000,
            reservationTtlMinutes: 15,
            allowPriceSync: false,
        });

        db.orders.get(expiredOrder.order.id)!.reservationExpiresAt = new Date(Date.now() - 60_000);
        await inventoryService.releaseExpiredReservations();
        expect(db.orders.get(expiredOrder.order.id)!.cancelReason).toBe(
            OrderCancelReasonEnum.RESERVATION_EXPIRED,
        );
        expect(db.products.get(1003)!.quantity).toBe(1);

        const recoveredRes = await paymentsService.processVerifiedCallback(
            PaymentProviderCode.MOCK,
            {
                signatureValid: true,
                isSuccess: true,
                transactionRef: expiredOrder.transactionRef,
                externalTransactionId: 'VNP-RECOVERED-001',
                amountMinor: 125_000_000,
                currency: 'VND',
                responseCode: '00',
                message: 'Success',
            },
            '127.0.0.1',
        );
        expect(recoveredRes.status).toBe('PAID');
        expect(db.orders.get(expiredOrder.order.id)!.orderStatus).toBe(OrderStatusEnum.CONFIRMED);
        expect(db.orders.get(expiredOrder.order.id)!.paymentStatus).toBe(PaymentStatusEnum.PAID);
        expect(db.orders.get(expiredOrder.order.id)!.cancelReason).toBeNull();
        expect(db.products.get(1003)!.quantity).toBe(0);

        // Case B: Actively cancelled by staff (`STAFF_CANCELLED`) while plenty of stock exists (quantity = 5)
        // Late payment callback MUST NOT resurrect the staff-cancelled order and MUST enter REFUND_PENDING!
        db.seedProduct({ id: 1005, name: 'Staff Cancelled Watch', price: '20.00', quantity: 5 });
        db.seedCart(3, [{ productId: 1005, quantity: 1, unitPrice: '20.00' }]);

        const staffCancelledOrder = await ordersRepo.createCheckoutOrderAtomically({
            userId: 3,
            orderCode: 'WS-STAFF-CANCEL-LATE',
            address: '10 Nguyen Trai, Ha Dong',
            country: 'Vietnam',
            postalCode: '100000',
            provider: PaymentProviderCode.MOCK,
            exchangeRateUsdToVnd: 25000,
            reservationTtlMinutes: 15,
            allowPriceSync: false,
        });

        await ordersRepo.updateOrderStatus(
            staffCancelledOrder.order.id,
            OrderStatus.CANCELLED,
            adminActor.userId,
        );
        expect(db.products.get(1005)!.quantity).toBe(5);

        const lateAfterStaffCancel = await paymentsService.processVerifiedCallback(
            PaymentProviderCode.MOCK,
            {
                signatureValid: true,
                isSuccess: true,
                transactionRef: staffCancelledOrder.transactionRef,
                externalTransactionId: 'VNP-LATE-AFTER-STAFF-CANCEL',
                amountMinor: 50_000_000,
                currency: 'VND',
                responseCode: '00',
                message: 'Success',
            },
            '127.0.0.1',
        );

        expect(lateAfterStaffCancel.status).toBe('FAILED');
        const finalStaffCancelled = db.orders.get(staffCancelledOrder.order.id)!;
        const finalStaffPay = [...db.payments.values()].find(
            (p) => p.orderId === staffCancelledOrder.order.id,
        )!;
        expect(finalStaffCancelled.orderStatus).toBe(OrderStatusEnum.CANCELLED);
        expect(finalStaffCancelled.cancelReason).toBe(OrderCancelReasonEnum.STAFF_CANCELLED);
        expect(finalStaffCancelled.paymentStatus).toBe(PaymentStatusEnum.REFUND_PENDING);
        expect(finalStaffPay.status).toBe(PaymentStatusEnum.REFUND_PENDING);
        expect(finalStaffPay.externalTransactionId).toBe('VNP-LATE-AFTER-STAFF-CANCEL');
        expect(finalStaffPay.refundRequestId).toMatch(/^RFD-WS-STAFF-CANCEL-LATE-/);
        expect(db.products.get(1005)!.quantity).toBe(5); // Stock untouched!
    });

    it('marks late paid callback after expiry as REFUND_PENDING (not REFUNDED) when out of stock, and validates payment continuation window', async () => {
        db.seedProduct({ id: 1004, name: 'One-of-One Necklace', price: '20.00', quantity: 1 });
        db.seedCart(3, [{ productId: 1004, quantity: 1, unitPrice: '20.00' }]);

        const created = await ordersRepo.createCheckoutOrderAtomically({
            userId: 3,
            orderCode: 'WS-LATE-OOS-1',
            address: '10 Nguyen Trai, Ha Dong',
            country: 'Vietnam',
            postalCode: '100000',
            provider: PaymentProviderCode.MOCK,
            exchangeRateUsdToVnd: 25000,
            reservationTtlMinutes: 15,
            allowPriceSync: false,
        });

        // While active before expiry, continuation context succeeds
        const validCont = await ordersRepo.getValidContinuationContext(created.order.id);
        expect(validCont.transactionRef).toBe(created.transactionRef);
        expect(validCont.amountVnd).toBe(500000);

        // Once expired, continuation context rejects
        db.orders.get(created.order.id)!.reservationExpiresAt = new Date(Date.now() - 60_000);
        await expect(ordersRepo.getValidContinuationContext(created.order.id)).rejects.toThrow(
            BadRequestException,
        );

        await inventoryService.releaseExpiredReservations();

        // Buyer #4 takes the last unit
        db.seedCart(4, [{ productId: 1004, quantity: 1, unitPrice: '20.00' }]);
        await ordersRepo.createCheckoutOrderAtomically({
            userId: 4,
            orderCode: 'WS-BUYER4-TOOK-LAST',
            address: '22 Le Loi, HCM',
            country: 'Vietnam',
            postalCode: '700000',
            provider: PaymentProviderCode.MOCK,
            exchangeRateUsdToVnd: 25000,
            reservationTtlMinutes: 15,
            allowPriceSync: false,
        });

        const lateRes = await paymentsService.processVerifiedCallback(
            PaymentProviderCode.MOCK,
            {
                signatureValid: true,
                isSuccess: true,
                transactionRef: created.transactionRef,
                externalTransactionId: 'VNP-LATE-OOS',
                amountMinor: 50_000_000,
                currency: 'VND',
                responseCode: '00',
                message: 'Success',
            },
            '127.0.0.1',
        );

        expect(lateRes.status).toBe('FAILED');
        const finalOrder = db.orders.get(created.order.id)!;
        const finalPay = [...db.payments.values()].find((p) => p.orderId === created.order.id)!;
        expect(finalOrder.orderStatus).toBe(OrderStatusEnum.CANCELLED);
        expect(finalOrder.paymentStatus).toBe(PaymentStatusEnum.REFUND_PENDING);
        expect(finalPay.status).toBe(PaymentStatusEnum.REFUND_PENDING);
        expect(finalPay.refundRequestId).toMatch(/^RFD-WS-LATE-OOS-1-/);
        expect(db.products.get(1004)!.quantity).toBe(0);
    });
});
