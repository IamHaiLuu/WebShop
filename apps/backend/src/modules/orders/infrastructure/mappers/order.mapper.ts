import { OrderStatusEnum, PaymentStatusEnum, Prisma } from '@prisma/client';
import {
    OrderCancelReason,
    OrderDto,
    OrderStatus,
    PaymentProviderCode,
    PaymentStatus,
} from '@webshop/contracts';
import { convertUsdToVnpayAmounts } from '@webshop/shared-utils';
import { loadAppEnv } from '../../../../config/env.config';

export type OrderFullPayload = Prisma.OrderGetPayload<{
    include: {
        user: { select: { id: true; username: true; fullname: true; email: true } };
        items: true;
        payments: true;
    };
}>;

export function toOrderDto(order: OrderFullPayload): OrderDto {
    const env = loadAppEnv();
    const totalStr = order.totalAmount.toFixed(2);
    const shippingStr = (order.shippingFeeUsd ?? new Prisma.Decimal(0)).toFixed(2);
    const discountStr = (order.discountAmount ?? new Prisma.Decimal(0)).toFixed(2);
    const subtotalStr = order.subtotalAmount
        ? order.subtotalAmount.toFixed(2)
        : order.totalAmount
              .add(order.discountAmount ?? new Prisma.Decimal(0))
              .sub(order.shippingFeeUsd ?? new Prisma.Decimal(0))
              .toFixed(2);

    const primaryPayment = order.payments[0];
    const paymentMethod = primaryPayment
        ? (primaryPayment.provider as unknown as PaymentProviderCode)
        : undefined;
    const effectiveRate = primaryPayment?.exchangeRateUsdToVnd
        ? Number(primaryPayment.exchangeRateUsdToVnd.toFixed(2))
        : env.VNPAY_EXCHANGE_RATE_USD_TO_VND;
    const totalAmountVnd = primaryPayment?.amountVnd
        ? primaryPayment.amountVnd.toFixed(0)
        : String(convertUsdToVnpayAmounts(totalStr, effectiveRate).amountVnd);

    const canContinuePayment = Boolean(
        paymentMethod !== PaymentProviderCode.COD &&
        order.orderStatus === OrderStatusEnum.PENDING &&
        order.paymentStatus === PaymentStatusEnum.PENDING &&
        !order.inventoryReleasedAt &&
        order.reservationExpiresAt &&
        order.reservationExpiresAt.getTime() > Date.now(),
    );

    return {
        id: order.id,
        orderCode: order.orderCode,
        userId: order.userId,
        username: order.user.username,
        customerFullname: order.user.fullname,
        customerEmail: order.user.email,
        address: order.address,
        country: order.country,
        postalCode: order.postalCode,
        orderStatus: order.orderStatus as unknown as OrderStatus,
        paymentStatus: order.paymentStatus as unknown as PaymentStatus,
        currency: order.currency,
        subtotalAmount: subtotalStr,
        couponCode: order.couponCode ?? null,
        discountAmount: discountStr,
        shippingFeeUsd: shippingStr,
        totalAmount: totalStr,
        totalAmountNumber: Number(totalStr),
        exchangeRateUsdToVnd: effectiveRate,
        totalAmountVnd,
        paymentMethod,
        vnpayTransactionId: order.vnpayTransactionId,
        trackingCode: order.trackingCode ?? null,
        customerNote: order.customerNote ?? null,
        internalNote: order.internalNote ?? null,
        reservationExpiresAt: order.reservationExpiresAt
            ? order.reservationExpiresAt.toISOString()
            : null,
        cancelReason: (order.cancelReason as unknown as OrderCancelReason) ?? null,
        canContinuePayment,
        createDate: order.createdAt.toISOString().slice(0, 10),
        createdAt: order.createdAt.toISOString(),
        items: order.items.map((it) => {
            const unitStr = it.unitPrice.toFixed(2);
            const lineStr = it.lineTotal.toFixed(2);
            return {
                id: it.id,
                productId: it.productId,
                productNameSnapshot: it.productNameSnapshot,
                productImageSnapshot: it.productImageSnapshot,
                unitPrice: unitStr,
                unitPriceNumber: Number(unitStr),
                quantity: it.quantity,
                lineTotal: lineStr,
                lineTotalNumber: Number(lineStr),
            };
        }),
        payments: order.payments.map((p) => ({
            id: p.id,
            provider: p.provider as unknown as PaymentProviderCode,
            status: p.status as unknown as PaymentStatus,
            transactionRef: p.transactionRef,
            externalTransactionId: p.externalTransactionId,
            refundRequestId: p.refundRequestId ?? null,
            refundTransactionId: p.refundTransactionId ?? null,
            refundReason: p.refundReason ?? null,
            refundRequestedAt: p.refundRequestedAt ? p.refundRequestedAt.toISOString() : null,
            refundedAt: p.refundedAt ? p.refundedAt.toISOString() : null,
            amountUsd: p.amountUsd.toFixed(2),
            exchangeRateUsdToVnd: p.exchangeRateUsdToVnd
                ? Number(p.exchangeRateUsdToVnd.toFixed(2))
                : null,
            amountVnd: p.amountVnd ? p.amountVnd.toFixed(0) : null,
            responseCode: p.responseCode,
            paidAt: p.paidAt ? p.paidAt.toISOString() : null,
            createdAt: p.createdAt.toISOString(),
        })),
    };
}
