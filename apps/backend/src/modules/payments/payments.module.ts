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
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsNumber, IsOptional } from 'class-validator';
import type { Response } from 'express';
import {
    InventoryTxTypeEnum,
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

    resolveProvider(requested?: PaymentProviderCode): PaymentGatewayProvider {
        const env = loadAppEnv();
        const code = requested ?? env.PAYMENT_DEFAULT_PROVIDER;
        const provider = this.providers.get(code);
        if (!provider || !provider.isEnabled()) {
            // Fallback to MOCK in dev/test when VNPay credentials are not configured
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
        clientIp: string;
    }): string {
        const env = loadAppEnv();
        const provider = this.resolveProvider(params.providerCode);
        const { amountVnd, vnpAmountMinor } = convertUsdToVnpayAmounts(
            params.amountUsd,
            env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
        );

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

            // Canonical lock order: 1. orders FOR UPDATE -> 2. payments FOR UPDATE -> 3. products FOR UPDATE (id ASC)
            // Guarantees deadlock freedom against updateOrderStatus() and releaseExpiredReservations().
            const lockedOrders = await tx.$queryRaw<
                Array<{
                    id: number;
                    order_code: string;
                    order_status: string;
                    payment_status: string;
                    inventory_released_at: Date | null;
                }>
            >`
                SELECT "id", "order_code", "order_status"::text, "payment_status"::text, "inventory_released_at"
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
                }>
            >`
                SELECT "id", "order_id", "status"::text, "amount_vnd"::text, "amount_usd"::text, "external_transaction_id"
                FROM "payments"
                WHERE "id" = ${paymentRef.id}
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
            if (payRow.status === PaymentStatusEnum.REFUNDED) {
                return {
                    kind: 'ALREADY_REFUNDED' as const,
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

                // Race recovery: if expiry/cancel released stock just before the paid callback arrived,
                // lock products in ascending ID order and re-reserve if stock is still available;
                // otherwise mark both order & payment as REFUNDED so stock never goes negative and
                // cancelled orders never sit in PAID state.
                if (wasCancelledOrReleased) {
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
                        await this.inventoryService.releaseOrderReservationInTx(
                            tx,
                            order.id,
                            `Late payment arrived after cancellation with insufficient stock (${extTxn})`,
                        );
                        await tx.payment.update({
                            where: { id: payRow.id },
                            data: {
                                status: PaymentStatusEnum.REFUNDED,
                                externalTransactionId: extTxn,
                                responseCode: verified.responseCode,
                                paidAt: new Date(),
                                callbackPayload: {
                                    provider: providerCode,
                                    responseCode: verified.responseCode,
                                    lateCallbackRefundRequired: true,
                                    verifiedAt: new Date().toISOString(),
                                } as Prisma.InputJsonValue,
                            },
                        });
                        await tx.order.update({
                            where: { id: order.id },
                            data: {
                                orderStatus: OrderStatusEnum.CANCELLED,
                                paymentStatus: PaymentStatusEnum.REFUNDED,
                                reservationExpiresAt: null,
                                vnpayTransactionId: extTxn,
                            },
                        });
                        return {
                            kind: 'LATE_PAID_REFUNDED' as const,
                            order,
                            amountVnd: payRow.amount_vnd,
                            transactionId: extTxn,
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
                                    note: `Re-reserved stock on late payment confirmation (${extTxn})`,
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

        if (txOutcome.kind === 'ALREADY_REFUNDED') {
            return {
                rspCode: '02',
                message: 'Order already cancelled and refunded',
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

        if (txOutcome.kind === 'LATE_PAID_REFUNDED') {
            await Promise.all([
                this.redis.invalidateByPrefix('cache:dashboard:'),
                this.productsService.invalidateProductCaches(),
            ]);
            await this.auditLogs.record({
                actorUserId: txOutcome.order.userId,
                action: 'PAYMENT_LATE_REFUNDED_OUT_OF_STOCK',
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
                message: 'Order expired and out of stock; payment marked as REFUNDED',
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

        // Construct signed callback for MockPaymentProvider using official expected minor units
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
