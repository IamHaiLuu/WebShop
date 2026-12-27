import {
    BadRequestException,
    Body,
    Controller,
    ForbiddenException,
    Get,
    HttpCode,
    HttpStatus,
    Injectable,
    Logger,
    Module,
    NotFoundException,
    Param,
    Post,
    Query,
    Req,
    Res,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional } from 'class-validator';
import type { Response } from 'express';
import {
    InventoryTxTypeEnum,
    OrderCancelReasonEnum,
    OrderStatusEnum,
    PaymentProviderEnum,
    PaymentStatusEnum,
    Prisma,
} from '@prisma/client';
import { PaymentProviderCode, RoleCode } from '@webshop/contracts';
import { convertUsdToVnpayAmounts } from '@webshop/shared-utils';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { loadAppEnv } from '../../config/env.config';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    RawResponse,
    type RequestWithAuth,
    SkipCsrf,
} from '../../common/decorators/auth.decorators';
import { AuditLogsService } from '../audit-logs/audit-logs.module';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';
import { ProductsModule, ProductsService } from '../products/products.module';
import {
    MockPaymentProvider,
    PaymentGatewayProvider,
    VerifiedPaymentCallback,
    VNPayPaymentProvider,
} from './infrastructure/payment.providers';

export class CompleteMockPaymentDto {
    @IsIn(['SUCCESS', 'FAILED'])
    outcome: 'SUCCESS' | 'FAILED';

    @IsOptional()
    @IsNumber()
    simulatedAmountVnd?: number;
}

export function generateRefundRequestId(orderCode: string): string {
    return `RFD-${orderCode}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

@Injectable()
export class PaymentsService {
    private readonly logger = new Logger(PaymentsService.name);
    private readonly providers: Map<PaymentProviderCode, PaymentGatewayProvider>;

    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
        private readonly inventoryService: InventoryService,
        private readonly productsService: ProductsService,
        private readonly auditLogs: AuditLogsService,
    ) {
        const vnpay = new VNPayPaymentProvider();
        const mock = new MockPaymentProvider();
        this.providers = new Map<PaymentProviderCode, PaymentGatewayProvider>([
            [PaymentProviderCode.VNPAY, vnpay],
            [PaymentProviderCode.MOCK, mock],
        ]);
    }

    getGatewayProvider(code: PaymentProviderCode): PaymentGatewayProvider | undefined {
        return this.providers.get(code);
    }

    resolveProvider(requested?: PaymentProviderCode): PaymentGatewayProvider {
        const env = loadAppEnv();
        const code = requested ?? env.PAYMENT_DEFAULT_PROVIDER;
        const provider = this.providers.get(code);
        if (!provider || !provider.isEnabled()) {
            const mock = this.providers.get(PaymentProviderCode.MOCK);
            if (!requested && mock && mock.isEnabled()) {
                return mock;
            }
            throw new BadRequestException(
                `Phương thức thanh toán "${code}" hiện chưa được bật hoặc thiếu cấu hình credentials.`,
            );
        }
        return provider;
    }

    buildPaymentUrlForOrder(params: {
        providerCode: PaymentProviderCode;
        orderId: number;
        orderCode: string;
        paymentId: string;
        transactionRef: string;
        amountUsd: string;
        amountVndOverride?: number;
        expiresAt?: Date;
        clientIp: string;
    }): string {
        const env = loadAppEnv();
        const provider = this.resolveProvider(params.providerCode);
        const converted = convertUsdToVnpayAmounts(
            params.amountUsd,
            env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
        );
        const amountVnd = params.amountVndOverride ?? converted.amountVnd;
        const vnpAmountMinor = amountVnd * 100;

        return provider.buildPaymentUrl({
            orderId: params.orderId,
            orderCode: params.orderCode,
            paymentId: params.paymentId,
            transactionRef: params.transactionRef,
            amountUsd: params.amountUsd,
            amountVnd,
            vnpAmountMinor,
            clientIp: params.clientIp,
            description: `Thanh toan don hang ${params.orderCode}`,
            expiresAt: params.expiresAt,
        });
    }

    async getMockPaymentContext(transactionRef: string, requester: AuthenticatedSessionUser) {
        const env = loadAppEnv();
        if (!env.PAYMENT_MOCK_ENABLED) {
            throw new ForbiddenException('Mock Payment không khả dụng trong môi trường này.');
        }

        const payment = await this.prisma.payment.findUnique({
            where: { transactionRef },
            include: { order: { include: { items: true } } },
        });
        if (!payment) {
            throw new NotFoundException('Không tìm thấy giao dịch thanh toán.');
        }

        const isAdminOrStaff =
            requester.roles.includes(RoleCode.ADMIN) || requester.roles.includes(RoleCode.STAFF);
        if (!isAdminOrStaff && payment.order.userId !== requester.userId) {
            throw new ForbiddenException('Bạn không có quyền truy cập giao dịch này.');
        }

        return {
            paymentId: payment.id,
            transactionRef: payment.transactionRef,
            status: payment.status,
            orderId: payment.orderId,
            orderCode: payment.order.orderCode,
            amountUsd: payment.amountUsd.toFixed(2),
            amountVnd: payment.amountVnd ? payment.amountVnd.toFixed(0) : '0',
            exchangeRateUsdToVnd: payment.exchangeRateUsdToVnd
                ? Number(payment.exchangeRateUsdToVnd.toFixed(2))
                : env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
        };
    }

    /**
     * Idempotent, row-locked payment callback processor shared by VNPay Return, VNPay IPN, and Mock Payment.
     * - Casts `payments.id` parameter explicitly to `::uuid` for PostgreSQL strict type compatibility.
     * - Distinguishes auto-expired orders (`RESERVATION_EXPIRED`) from staff-cancelled orders (`STAFF_CANCELLED`).
     * - Never writes `REFUNDED` prematurely before VNPay/gateway confirms the refund (`REFUND_PENDING` + `refundRequestId`).
     */
    async processVerifiedCallback(
        providerCode: PaymentProviderCode,
        verified: VerifiedPaymentCallback,
        ipAddress?: string,
    ): Promise<{
        rspCode: string;
        message: string;
        orderId: number | null;
        orderCode: string | null;
        status: 'PAID' | 'FAILED' | 'INVALID';
        amountVnd: string | null;
        transactionId: string | null;
        responseCode: string;
        alreadyProcessed: boolean;
    }> {
        if (!verified.signatureValid || !verified.transactionRef) {
            await this.auditLogs.record({
                action: 'PAYMENT_INVALID_SIGNATURE',
                entityType: 'Payment',
                entityId: verified.transactionRef || 'unknown',
                metadata: { provider: providerCode, responseCode: verified.responseCode },
                ipAddress,
            });
            return {
                rspCode: '97',
                message: 'Invalid Checksum',
                orderId: null,
                orderCode: null,
                status: 'INVALID',
                amountVnd: null,
                transactionId: verified.externalTransactionId,
                responseCode: '97',
                alreadyProcessed: false,
            };
        }

        const txOutcome = await this.prisma.$transaction(async (tx) => {
            const paymentRef = await tx.payment.findUnique({
                where: { transactionRef: verified.transactionRef },
                select: { id: true, orderId: true },
            });

            if (!paymentRef) {
                return { kind: 'NOT_FOUND' as const };
            }

            // Canonical lock order: 1. orders FOR UPDATE -> 2. payments FOR UPDATE (::uuid) -> 3. products FOR UPDATE (id ASC)
            const lockedOrders = await tx.$queryRaw<
                Array<{
                    id: number;
                    order_code: string;
                    order_status: string;
                    payment_status: string;
                    inventory_released_at: Date | null;
                    cancel_reason: string | null;
                }>
            >`
                SELECT "id", "order_code", "order_status"::text, "payment_status"::text,
                       "inventory_released_at", "cancel_reason"::text
                FROM "orders"
                WHERE "id" = ${paymentRef.orderId}
                FOR UPDATE
            `;

            if (!lockedOrders || lockedOrders.length === 0) {
                return { kind: 'NOT_FOUND' as const };
            }

            const lockedRows = await tx.$queryRaw<
                Array<{
                    id: string;
                    order_id: number;
                    status: string;
                    amount_vnd: string | null;
                    amount_usd: string;
                    external_transaction_id: string | null;
                    refund_request_id: string | null;
                }>
            >`
                SELECT "id"::text, "order_id", "status"::text, "amount_vnd"::text, "amount_usd"::text,
                       "external_transaction_id", "refund_request_id"
                FROM "payments"
                WHERE "id" = ${paymentRef.id}::uuid
                FOR UPDATE
            `;

            if (!lockedRows || lockedRows.length === 0) {
                return { kind: 'NOT_FOUND' as const };
            }

            const lockedOrder = lockedOrders[0];
            const payRow = lockedRows[0];
            const order = await tx.order.findUniqueOrThrow({
                where: { id: payRow.order_id },
                include: { items: { orderBy: { productId: 'asc' } } },
            });

            // Idempotent short-circuit if already finalized
            if (payRow.status === PaymentStatusEnum.PAID) {
                return {
                    kind: 'ALREADY_PAID' as const,
                    order,
                    amountVnd: payRow.amount_vnd,
                    transactionId: payRow.external_transaction_id,
                };
            }
            if (
                payRow.status === PaymentStatusEnum.REFUND_PENDING ||
                payRow.status === PaymentStatusEnum.REFUNDED
            ) {
                return {
                    kind: 'ALREADY_REFUND_FLOW' as const,
                    order,
                    amountVnd: payRow.amount_vnd,
                    transactionId: payRow.external_transaction_id,
                };
            }
            if (
                payRow.status === PaymentStatusEnum.FAILED ||
                (payRow.status === PaymentStatusEnum.CANCELLED && !verified.isSuccess)
            ) {
                return {
                    kind: 'ALREADY_FAILED' as const,
                    order,
                    amountVnd: payRow.amount_vnd,
                    transactionId: payRow.external_transaction_id,
                };
            }

            // Verify currency & exact minor amount
            const expectedAmountVnd = Number(payRow.amount_vnd ?? 0);
            const expectedMinor = Math.round(expectedAmountVnd * 100);
            if (
                verified.currency !== 'VND' ||
                verified.amountMinor === null ||
                Math.round(verified.amountMinor) !== expectedMinor
            ) {
                await tx.payment.update({
                    where: { id: payRow.id },
                    data: {
                        status: PaymentStatusEnum.FAILED,
                        responseCode: '04',
                        callbackPayload: {
                            reason: 'AMOUNT_OR_CURRENCY_MISMATCH',
                            expectedMinor,
                            receivedMinor: verified.amountMinor,
                            receivedCurrency: verified.currency,
                        } as Prisma.InputJsonValue,
                    },
                });
                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        paymentStatus: PaymentStatusEnum.FAILED,
                        orderStatus: OrderStatusEnum.CANCELLED,
                        cancelReason: OrderCancelReasonEnum.PAYMENT_AMOUNT_MISMATCH,
                        cancelledAt: new Date(),
                        reservationExpiresAt: null,
                    },
                });
                await this.inventoryService.releaseOrderReservationInTx(
                    tx,
                    order.id,
                    `Payment amount mismatch on ${verified.transactionRef}`,
                );
                return {
                    kind: 'AMOUNT_MISMATCH' as const,
                    order,
                    amountVnd: payRow.amount_vnd,
                };
            }

            if (verified.isSuccess) {
                const extTxn = verified.externalTransactionId ?? `TXN-${Date.now()}`;
                const wasCancelledOrReleased =
                    lockedOrder.order_status === OrderStatusEnum.CANCELLED ||
                    lockedOrder.inventory_released_at !== null;

                if (wasCancelledOrReleased) {
                    const wasActivelyCancelledByStaffOrCustomer =
                        lockedOrder.cancel_reason === OrderCancelReasonEnum.STAFF_CANCELLED ||
                        lockedOrder.cancel_reason === OrderCancelReasonEnum.CUSTOMER_CANCELLED;

                    // Case A: Order was actively cancelled by staff/customer before payment callback arrived.
                    // Do NOT resurrect the cancelled order even if stock is available; record externalTransactionId
                    // and mark REFUND_PENDING for VNPay refund reconciliation.
                    if (wasActivelyCancelledByStaffOrCustomer) {
                        const refundReqId =
                            payRow.refund_request_id ??
                            generateRefundRequestId(lockedOrder.order_code);

                        await this.inventoryService.releaseOrderReservationInTx(
                            tx,
                            order.id,
                            `Late payment arrived after staff/customer cancellation (${extTxn})`,
                        );
                        await tx.payment.update({
                            where: { id: payRow.id },
                            data: {
                                status: PaymentStatusEnum.REFUND_PENDING,
                                externalTransactionId: extTxn,
                                refundRequestId: refundReqId,
                                refundRequestedAt: new Date(),
                                refundReason: `Late payment received after ${lockedOrder.cancel_reason} (${extTxn})`,
                                responseCode: verified.responseCode,
                                paidAt: new Date(),
                                callbackPayload: {
                                    provider: providerCode,
                                    responseCode: verified.responseCode,
                                    lateCallbackAfterManualCancel: true,
                                    cancelReason: lockedOrder.cancel_reason,
                                    refundRequestId: refundReqId,
                                    verifiedAt: new Date().toISOString(),
                                } as Prisma.InputJsonValue,
                            },
                        });
                        await tx.order.update({
                            where: { id: order.id },
                            data: {
                                orderStatus: OrderStatusEnum.CANCELLED,
                                paymentStatus: PaymentStatusEnum.REFUND_PENDING,
                                reservationExpiresAt: null,
                                vnpayTransactionId: extTxn,
                            },
                        });
                        return {
                            kind: 'LATE_PAID_STAFF_CANCELLED_REFUND_PENDING' as const,
                            order,
                            amountVnd: payRow.amount_vnd,
                            transactionId: extTxn,
                            refundRequestId: refundReqId,
                        };
                    }

                    // Case B: Order auto-expired (`RESERVATION_EXPIRED`). Re-reserve stock if still available;
                    // otherwise mark REFUND_PENDING (never REFUNDED until gateway confirms!).
                    const neededByProduct = new Map<number, number>();
                    for (const item of order.items) {
                        if (!item.productId) continue;
                        neededByProduct.set(
                            item.productId,
                            (neededByProduct.get(item.productId) ?? 0) + item.quantity,
                        );
                    }

                    const sortedProductIds = [...neededByProduct.keys()].sort((a, b) => a - b);
                    let canReReserveAll = true;

                    if (lockedOrder.inventory_released_at !== null) {
                        for (const pid of sortedProductIds) {
                            const prodRows = await tx.$queryRaw<
                                Array<{
                                    id: number;
                                    quantity: number;
                                    available: boolean;
                                    deleted_at: Date | null;
                                }>
                            >`
                                SELECT "id", "quantity", "available", "deleted_at"
                                FROM "products"
                                WHERE "id" = ${pid}
                                FOR UPDATE
                            `;
                            const p = prodRows?.[0];
                            const neededQty = neededByProduct.get(pid) ?? 0;
                            if (
                                !p ||
                                p.deleted_at !== null ||
                                !p.available ||
                                p.quantity < neededQty
                            ) {
                                canReReserveAll = false;
                            }
                        }
                    }

                    if (!canReReserveAll) {
                        const refundReqId =
                            payRow.refund_request_id ??
                            generateRefundRequestId(lockedOrder.order_code);

                        await this.inventoryService.releaseOrderReservationInTx(
                            tx,
                            order.id,
                            `Late payment arrived after expiry with insufficient stock (${extTxn})`,
                        );
                        await tx.payment.update({
                            where: { id: payRow.id },
                            data: {
                                status: PaymentStatusEnum.REFUND_PENDING,
                                externalTransactionId: extTxn,
                                refundRequestId: refundReqId,
                                refundRequestedAt: new Date(),
                                refundReason: `Late payment after reservation expiry — out of stock (${extTxn})`,
                                responseCode: verified.responseCode,
                                paidAt: new Date(),
                                callbackPayload: {
                                    provider: providerCode,
                                    responseCode: verified.responseCode,
                                    lateCallbackAfterExpiryOutOfStock: true,
                                    refundRequestId: refundReqId,
                                    verifiedAt: new Date().toISOString(),
                                } as Prisma.InputJsonValue,
                            },
                        });
                        await tx.order.update({
                            where: { id: order.id },
                            data: {
                                orderStatus: OrderStatusEnum.CANCELLED,
                                paymentStatus: PaymentStatusEnum.REFUND_PENDING,
                                reservationExpiresAt: null,
                                vnpayTransactionId: extTxn,
                            },
                        });
                        return {
                            kind: 'LATE_PAID_EXPIRED_OOS_REFUND_PENDING' as const,
                            order,
                            amountVnd: payRow.amount_vnd,
                            transactionId: extTxn,
                            refundRequestId: refundReqId,
                        };
                    }

                    if (lockedOrder.inventory_released_at !== null) {
                        for (const pid of sortedProductIds) {
                            const qty = neededByProduct.get(pid)!;
                            const reserved = await this.inventoryService.reserveStockInTx(
                                tx,
                                pid,
                                qty,
                            );
                            await tx.inventoryTransaction.create({
                                data: {
                                    productId: pid,
                                    orderId: order.id,
                                    actorUserId: order.userId,
                                    type: InventoryTxTypeEnum.RESERVE,
                                    quantityDelta: -qty,
                                    balanceAfter: reserved.quantity,
                                    note: `Re-reserved stock on late payment confirmation after expiry (${extTxn})`,
                                },
                            });
                        }
                    }
                }

                await tx.payment.update({
                    where: { id: payRow.id },
                    data: {
                        status: PaymentStatusEnum.PAID,
                        externalTransactionId: extTxn,
                        responseCode: verified.responseCode,
                        paidAt: new Date(),
                        callbackPayload: {
                            provider: providerCode,
                            responseCode: verified.responseCode,
                            recoveredFromExpiry: wasCancelledOrReleased,
                            verifiedAt: new Date().toISOString(),
                        } as Prisma.InputJsonValue,
                    },
                });

                await tx.order.update({
                    where: { id: order.id },
                    data: {
                        paymentStatus: PaymentStatusEnum.PAID,
                        orderStatus: OrderStatusEnum.CONFIRMED,
                        inventoryReleasedAt: null,
                        reservationExpiresAt: null,
                        cancelReason: null,
                        cancelledByUserId: null,
                        cancelledAt: null,
                        vnpayTransactionId: extTxn,
                    },
                });

                for (const item of order.items) {
                    if (!item.productId) continue;
                    const prod = await tx.product.findUnique({
                        where: { id: item.productId },
                        select: { quantity: true },
                    });
                    await tx.inventoryTransaction.create({
                        data: {
                            productId: item.productId,
                            orderId: order.id,
                            actorUserId: order.userId,
                            type: InventoryTxTypeEnum.COMMIT,
                            quantityDelta: 0,
                            balanceAfter: prod?.quantity ?? 0,
                            note: `Payment confirmed (${extTxn})`,
                        },
                    });
                }

                return {
                    kind: 'PAID' as const,
                    order,
                    amountVnd: payRow.amount_vnd,
                    transactionId: extTxn,
                };
            }

            // Payment Failed or User Cancelled at Gateway -> mark FAILED & restore reserved stock
            await tx.payment.update({
                where: { id: payRow.id },
                data: {
                    status: PaymentStatusEnum.FAILED,
                    externalTransactionId: verified.externalTransactionId,
                    responseCode: verified.responseCode,
                    callbackPayload: {
                        provider: providerCode,
                        responseCode: verified.responseCode,
                    } as Prisma.InputJsonValue,
                },
            });

            await tx.order.update({
                where: { id: order.id },
                data: {
                    paymentStatus: PaymentStatusEnum.FAILED,
                    orderStatus: OrderStatusEnum.CANCELLED,
                    cancelReason: OrderCancelReasonEnum.PAYMENT_FAILED,
                    cancelledAt: new Date(),
                    reservationExpiresAt: null,
                },
            });

            await this.inventoryService.releaseOrderReservationInTx(
                tx,
                order.id,
                `Payment failed (${verified.responseCode})`,
            );

            return {
                kind: 'FAILED' as const,
                order,
                amountVnd: payRow.amount_vnd,
                transactionId: verified.externalTransactionId,
            };
        });

        if (txOutcome.kind === 'NOT_FOUND') {
            return {
                rspCode: '01',
                message: 'Order not Found',
                orderId: null,
                orderCode: null,
                status: 'INVALID',
                amountVnd: null,
                transactionId: null,
                responseCode: '01',
                alreadyProcessed: false,
            };
        }

        if (txOutcome.kind === 'AMOUNT_MISMATCH') {
            await this.productsService.invalidateProductCaches();
            await this.auditLogs.record({
                actorUserId: txOutcome.order.userId,
                action: 'PAYMENT_AMOUNT_MISMATCH',
                entityType: 'Order',
                entityId: txOutcome.order.id,
                metadata: { transactionRef: verified.transactionRef },
                ipAddress,
            });
            return {
                rspCode: '04',
                message: 'Invalid Amount',
                orderId: txOutcome.order.id,
                orderCode: txOutcome.order.orderCode,
                status: 'FAILED',
                amountVnd: txOutcome.amountVnd,
                transactionId: verified.externalTransactionId,
                responseCode: '04',
                alreadyProcessed: false,
            };
        }

        if (txOutcome.kind === 'ALREADY_PAID') {
            return {
                rspCode: '02',
                message: 'Order already confirmed',
                orderId: txOutcome.order.id,
                orderCode: txOutcome.order.orderCode,
                status: 'PAID',
                amountVnd: txOutcome.amountVnd,
                transactionId: txOutcome.transactionId,
                responseCode: '00',
                alreadyProcessed: true,
            };
        }

        if (txOutcome.kind === 'ALREADY_REFUND_FLOW') {
            return {
                rspCode: '02',
                message: 'Order already cancelled and in refund workflow',
                orderId: txOutcome.order.id,
                orderCode: txOutcome.order.orderCode,
                status: 'FAILED',
                amountVnd: txOutcome.amountVnd,
                transactionId: txOutcome.transactionId,
                responseCode: verified.responseCode,
                alreadyProcessed: true,
            };
        }

        if (txOutcome.kind === 'ALREADY_FAILED') {
            return {
                rspCode: '02',
                message: 'Order already finalized as failed',
                orderId: txOutcome.order.id,
                orderCode: txOutcome.order.orderCode,
                status: 'FAILED',
                amountVnd: txOutcome.amountVnd,
                transactionId: txOutcome.transactionId,
                responseCode: verified.responseCode,
                alreadyProcessed: true,
            };
        }

        if (
            txOutcome.kind === 'LATE_PAID_STAFF_CANCELLED_REFUND_PENDING' ||
            txOutcome.kind === 'LATE_PAID_EXPIRED_OOS_REFUND_PENDING'
        ) {
            await Promise.all([
                this.redis.invalidateByPrefix('cache:dashboard:'),
                this.productsService.invalidateProductCaches(),
            ]);
            await this.auditLogs.record({
                actorUserId: txOutcome.order.userId,
                action:
                    txOutcome.kind === 'LATE_PAID_STAFF_CANCELLED_REFUND_PENDING'
                        ? 'PAYMENT_LATE_AFTER_STAFF_CANCEL_REFUND_PENDING'
                        : 'PAYMENT_LATE_OUT_OF_STOCK_REFUND_PENDING',
                entityType: 'Order',
                entityId: txOutcome.order.id,
                metadata: {
                    orderCode: txOutcome.order.orderCode,
                    provider: providerCode,
                    transactionRef: verified.transactionRef,
                    externalTransactionId: txOutcome.transactionId,
                    refundRequestId: txOutcome.refundRequestId,
                },
                ipAddress,
            });
            return {
                rspCode: '00',
                message:
                    txOutcome.kind === 'LATE_PAID_STAFF_CANCELLED_REFUND_PENDING'
                        ? 'Order was cancelled by staff; payment recorded as REFUND_PENDING for refund reconciliation'
                        : 'Order expired and out of stock; payment recorded as REFUND_PENDING for refund reconciliation',
                orderId: txOutcome.order.id,
                orderCode: txOutcome.order.orderCode,
                status: 'FAILED',
                amountVnd: txOutcome.amountVnd,
                transactionId: txOutcome.transactionId ?? null,
                responseCode: verified.responseCode,
                alreadyProcessed: false,
            };
        }

        await Promise.all([
            this.redis.invalidateByPrefix('cache:dashboard:'),
            this.productsService.invalidateProductCaches(),
        ]);

        await this.auditLogs.record({
            actorUserId: txOutcome.order.userId,
            action: txOutcome.kind === 'PAID' ? 'PAYMENT_CONFIRMED' : 'PAYMENT_FAILED',
            entityType: 'Order',
            entityId: txOutcome.order.id,
            metadata: {
                orderCode: txOutcome.order.orderCode,
                provider: providerCode,
                transactionRef: verified.transactionRef,
            },
            ipAddress,
        });

        return {
            rspCode: '00',
            message: 'Confirm Success',
            orderId: txOutcome.order.id,
            orderCode: txOutcome.order.orderCode,
            status: txOutcome.kind,
            amountVnd: txOutcome.amountVnd,
            transactionId: txOutcome.transactionId ?? null,
            responseCode: verified.responseCode,
            alreadyProcessed: false,
        };
    }

    /**
     * Executes gateway refund (`VNPayPaymentProvider.requestRefund` / `MockPaymentProvider.requestRefund`)
     * OR records a verified VNPay Merchant Portal refund transaction ID, transitioning `REFUND_PENDING` -> `REFUNDED`
     * ONLY after gateway confirmation. Never holds a DB transaction open while calling external VNPay HTTP endpoints.
     */
    async executeOrConfirmOrderRefund(params: {
        orderId: number;
        actor: AuthenticatedSessionUser;
        externalRefundTransactionId?: string;
        reason?: string;
        clientIp?: string;
    }): Promise<{ refundTransactionId: string; refundRequestId: string }> {
        const order = await this.prisma.order.findUnique({
            where: { id: params.orderId },
            include: { payments: { orderBy: { createdAt: 'desc' } } },
        });
        if (!order) {
            throw new NotFoundException('Không tìm thấy đơn hàng.');
        }

        const pendingRefundPayment = order.payments.find(
            (p) => p.status === PaymentStatusEnum.REFUND_PENDING,
        );
        if (!pendingRefundPayment || order.paymentStatus !== PaymentStatusEnum.REFUND_PENDING) {
            throw new BadRequestException(
                `Đơn hàng #${order.id} hiện ở trạng thái thanh toán ${order.paymentStatus} (chỉ có thể xác nhận hoàn tiền cho đơn ở trạng thái REFUND_PENDING).`,
            );
        }

        const refundRequestId =
            pendingRefundPayment.refundRequestId ?? generateRefundRequestId(order.orderCode);
        const manualTxnId = params.externalRefundTransactionId?.trim();
        let confirmedRefundTxnId: string;
        let confirmationSource: 'GATEWAY_API' | 'MERCHANT_PORTAL_RECONCILIATION';
        let gatewayPayload: Record<string, unknown> | undefined;

        if (manualTxnId) {
            if (manualTxnId.length < 4) {
                throw new BadRequestException(
                    'Mã giao dịch hoàn tiền đối soát từ VNPay phải có ít nhất 4 ký tự.',
                );
            }
            confirmedRefundTxnId = manualTxnId;
            confirmationSource = 'MERCHANT_PORTAL_RECONCILIATION';
        } else {
            const providerCode = pendingRefundPayment.provider as unknown as PaymentProviderCode;
            const provider = this.providers.get(providerCode);
            if (!provider) {
                throw new BadRequestException(
                    `Không tìm thấy cổng thanh toán ${providerCode} để gửi yêu cầu hoàn tiền.`,
                );
            }

            const amountVnd = Number(pendingRefundPayment.amountVnd?.toFixed(0) ?? '0');
            const gatewayRes = await provider.requestRefund({
                refundRequestId,
                transactionRef: pendingRefundPayment.transactionRef,
                externalTransactionId: pendingRefundPayment.externalTransactionId,
                amountVnd,
                vnpAmountMinor: Math.round(amountVnd * 100),
                originalPaidAt: pendingRefundPayment.paidAt ?? pendingRefundPayment.createdAt,
                actorUsername: params.actor.username,
                clientIp: params.clientIp || '127.0.0.1',
                reason:
                    params.reason?.trim() ||
                    pendingRefundPayment.refundReason ||
                    `Hoan tien don hang ${order.orderCode}`,
            });

            if (!gatewayRes.isConfirmed || !gatewayRes.refundTransactionId) {
                await this.prisma.payment.update({
                    where: { id: pendingRefundPayment.id },
                    data: {
                        refundRequestId,
                        callbackPayload: {
                            ...((pendingRefundPayment.callbackPayload as Record<string, unknown>) ??
                                {}),
                            lastRefundAttemptAt: new Date().toISOString(),
                            lastRefundResponseCode: gatewayRes.responseCode,
                            lastRefundMessage: gatewayRes.message,
                            ...(gatewayRes.rawPayload
                                ? { lastRefundRawPayload: gatewayRes.rawPayload }
                                : {}),
                        } as Prisma.InputJsonValue,
                    },
                });
                throw new BadRequestException(gatewayRes.message);
            }

            confirmedRefundTxnId = gatewayRes.refundTransactionId;
            confirmationSource = 'GATEWAY_API';
            gatewayPayload = gatewayRes.rawPayload;
        }

        await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw`
                SELECT "id"
                FROM "orders"
                WHERE "id" = ${order.id}
                FOR UPDATE
            `;
            const lockedPay = await tx.$queryRaw<Array<{ id: string; status: string }>>`
                SELECT "id"::text, "status"::text
                FROM "payments"
                WHERE "id" = ${pendingRefundPayment.id}::uuid
                FOR UPDATE
            `;

            if (!lockedPay[0] || lockedPay[0].status !== PaymentStatusEnum.REFUND_PENDING) {
                throw new BadRequestException(
                    'Trạng thái giao dịch hoàn tiền đã thay đổi bởi yêu cầu khác.',
                );
            }

            await tx.payment.update({
                where: { id: pendingRefundPayment.id },
                data: {
                    status: PaymentStatusEnum.REFUNDED,
                    refundRequestId,
                    refundTransactionId: confirmedRefundTxnId,
                    refundedAt: new Date(),
                    ...(params.reason?.trim() ? { refundReason: params.reason.trim() } : {}),
                    callbackPayload: {
                        ...((pendingRefundPayment.callbackPayload as Record<string, unknown>) ??
                            {}),
                        refundConfirmedAt: new Date().toISOString(),
                        refundConfirmationSource: confirmationSource,
                        refundConfirmedBy: params.actor.username,
                        refundTransactionId: confirmedRefundTxnId,
                        ...(gatewayPayload ? { refundGatewayResponse: gatewayPayload } : {}),
                    } as Prisma.InputJsonValue,
                },
            });

            await tx.order.update({
                where: { id: order.id },
                data: {
                    paymentStatus: PaymentStatusEnum.REFUNDED,
                },
            });
        });

        await this.redis.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: params.actor.userId,
            action:
                confirmationSource === 'GATEWAY_API'
                    ? 'ORDER_REFUND_CONFIRMED_BY_GATEWAY'
                    : 'ORDER_REFUND_RECONCILED_MANUALLY',
            entityType: 'Order',
            entityId: order.id,
            metadata: {
                orderCode: order.orderCode,
                refundRequestId,
                refundTransactionId: confirmedRefundTxnId,
                confirmationSource,
            },
            ipAddress: params.clientIp,
        });

        return {
            refundRequestId,
            refundTransactionId: confirmedRefundTxnId,
        };
    }

    async handleVnpayCallback(query: Record<string, string>, ipAddress?: string) {
        const provider = this.providers.get(PaymentProviderCode.VNPAY)!;
        if (!provider.isEnabled()) {
            throw new BadRequestException('VNPay chưa được bật trên hệ thống.');
        }
        const verified = provider.verifyCallback(query);
        return this.processVerifiedCallback(PaymentProviderCode.VNPAY, verified, ipAddress);
    }

    async completeMockPayment(
        transactionRef: string,
        dto: CompleteMockPaymentDto,
        requester: AuthenticatedSessionUser,
        ipAddress?: string,
    ) {
        const env = loadAppEnv();
        if (!env.PAYMENT_MOCK_ENABLED) {
            throw new ForbiddenException('Mock Payment bị vô hiệu hóa.');
        }

        const payment = await this.prisma.payment.findUnique({
            where: { transactionRef },
            include: { order: true },
        });
        if (!payment || payment.provider !== PaymentProviderEnum.MOCK) {
            throw new NotFoundException('Không tìm thấy giao dịch Mock Payment.');
        }

        const isAdmin = requester.roles.includes(RoleCode.ADMIN);
        if (!isAdmin && payment.order.userId !== requester.userId) {
            throw new ForbiddenException(
                'Bạn không có quyền xác nhận thanh toán đơn hàng của người khác.',
            );
        }

        const expectedVnd = Number(payment.amountVnd ?? 0);
        const effectiveVnd =
            dto.simulatedAmountVnd !== undefined ? dto.simulatedAmountVnd : expectedVnd;
        const amountMinor = Math.round(effectiveVnd * 100);

        const mockProvider = this.providers.get(PaymentProviderCode.MOCK) as MockPaymentProvider;
        const urlStr = mockProvider.buildPaymentUrl({
            orderId: payment.orderId,
            orderCode: payment.order.orderCode,
            paymentId: payment.id,
            transactionRef: payment.transactionRef,
            amountUsd: payment.amountUsd.toFixed(2),
            amountVnd: expectedVnd,
            vnpAmountMinor: Math.round(expectedVnd * 100),
            clientIp: ipAddress ?? '127.0.0.1',
            description: `Mock payment ${payment.order.orderCode}`,
        });
        const parsedUrl = new URL(urlStr, 'http://localhost');
        const validSigForExpected = parsedUrl.searchParams.get('sig') ?? '';

        const verified: VerifiedPaymentCallback = {
            signatureValid: Boolean(validSigForExpected),
            isSuccess: dto.outcome === 'SUCCESS',
            transactionRef,
            externalTransactionId: `MOCK-${payment.orderId}-${Date.now()}`,
            amountMinor,
            currency: 'VND',
            responseCode: dto.outcome === 'SUCCESS' ? '00' : '24',
            message:
                dto.outcome === 'SUCCESS' ? 'Giao dịch thành công' : 'Khách hàng hủy giao dịch',
        };

        const result = await this.processVerifiedCallback(
            PaymentProviderCode.MOCK,
            verified,
            ipAddress,
        );

        const redirectPath =
            result.status === 'PAID'
                ? `/payment/success?orderId=${payment.orderId}&orderCode=${encodeURIComponent(payment.order.orderCode)}&amountVnd=${result.amountVnd ?? ''}&txnId=${encodeURIComponent(result.transactionId ?? '')}&responseCode=${result.responseCode}`
                : `/payment/failed?orderId=${payment.orderId}&orderCode=${encodeURIComponent(payment.order.orderCode)}&amountVnd=${result.amountVnd ?? ''}&responseCode=${result.responseCode}`;

        return {
            ...result,
            redirectUrl: redirectPath,
        };
    }
}

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
    constructor(private readonly paymentsService: PaymentsService) {}

    @Public()
    @RawResponse()
    @Get('vnpay/return')
    @ApiOperation({
        summary: 'VNPay browser return callback (verifies HMAC-SHA512 & redirects to UI)',
    })
    async vnpayReturn(
        @Query() query: Record<string, string>,
        @Req() req: RequestWithAuth,
        @Res() res: Response,
    ): Promise<void> {
        const base = loadAppEnv().APP_PUBLIC_URL.replace(/\/$/, '');
        const result = await this.paymentsService.handleVnpayCallback(query, req.ip);

        if (result.status === 'PAID') {
            const qs = new URLSearchParams({
                orderId: String(result.orderId ?? ''),
                orderCode: result.orderCode ?? '',
                amountVnd: result.amountVnd ?? '',
                txnId: result.transactionId ?? '',
                responseCode: result.responseCode,
            });
            res.redirect(`${base}/payment/success?${qs.toString()}`);
            return;
        }

        const qs = new URLSearchParams({
            orderId: String(result.orderId ?? ''),
            orderCode: result.orderCode ?? '',
            amountVnd: result.amountVnd ?? '',
            responseCode: result.responseCode,
            message: result.message,
        });
        res.redirect(`${base}/payment/failed?${qs.toString()}`);
    }

    @Public()
    @SkipCsrf()
    @RawResponse()
    @Get('vnpay/ipn')
    @ApiOperation({ summary: 'VNPay server-to-server IPN GET webhook' })
    async vnpayIpnGet(@Query() query: Record<string, string>, @Req() req: RequestWithAuth) {
        const result = await this.paymentsService.handleVnpayCallback(query, req.ip);
        return { RspCode: result.rspCode, Message: result.message };
    }

    @Public()
    @SkipCsrf()
    @RawResponse()
    @Post('vnpay/ipn')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'VNPay server-to-server IPN POST webhook' })
    async vnpayIpnPost(
        @Query() query: Record<string, string>,
        @Body() body: Record<string, string>,
        @Req() req: RequestWithAuth,
    ) {
        const merged = { ...(body ?? {}), ...(query ?? {}) };
        const result = await this.paymentsService.handleVnpayCallback(merged, req.ip);
        return { RspCode: result.rspCode, Message: result.message };
    }

    @Get('mock/:transactionRef')
    @ApiOperation({ summary: 'Inspect Mock Payment context in local dev/test mode' })
    async getMockContext(
        @Param('transactionRef') transactionRef: string,
        @CurrentUser() user: AuthenticatedSessionUser,
    ) {
        return this.paymentsService.getMockPaymentContext(transactionRef, user);
    }

    @Post('mock/:transactionRef/complete')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Complete or fail Mock Payment transaction in dev/test mode' })
    async completeMock(
        @Param('transactionRef') transactionRef: string,
        @Body() dto: CompleteMockPaymentDto,
        @CurrentUser() user: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.paymentsService.completeMockPayment(transactionRef, dto, user, req.ip);
    }
}

@Module({
    imports: [InventoryModule, ProductsModule],
    controllers: [PaymentsController],
    providers: [PaymentsService],
    exports: [PaymentsService],
})
export class PaymentsModule {}
