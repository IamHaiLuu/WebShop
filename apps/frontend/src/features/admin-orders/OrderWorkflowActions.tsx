'use client';

import React from 'react';
import {
    getAllowedNextOrderStatuses,
    OrderDto,
    OrderStatus,
    PaymentStatus,
} from '@webshop/contracts';
import { ACTION_BUTTON_LABELS, ORDER_STATUS_META } from './order-admin-meta';

export function OrderWorkflowActions({
    order,
    isTransitionPending,
    isRefundPendingAction,
    onRequestStatusTransition,
    onOpenRefundDialog,
}: {
    order: OrderDto;
    isTransitionPending: boolean;
    isRefundPendingAction: boolean;
    onRequestStatusTransition: (order: OrderDto, targetStatus: OrderStatus) => void;
    onOpenRefundDialog: (order: OrderDto) => void;
}) {
    const allowed = getAllowedNextOrderStatuses(
        order.orderStatus,
        order.paymentStatus,
        order.paymentMethod ?? order.payments?.[0]?.provider,
    );
    const isRefundPending = order.paymentStatus === PaymentStatus.REFUND_PENDING;

    if (allowed.length === 0 && !isRefundPending) {
        return <span className="text-muted font-12">Đã chốt trạng thái</span>;
    }

    return (
        <div className="btn-group btn-group-sm flex-wrap">
            {allowed.map((nextStatus) => {
                const meta = ORDER_STATUS_META[nextStatus];
                const isCancel = nextStatus === OrderStatus.CANCELLED;
                const label =
                    isCancel && order.paymentStatus === PaymentStatus.PAID
                        ? 'Cancel (Chờ hoàn tiền)'
                        : ACTION_BUTTON_LABELS[nextStatus];
                return (
                    <button
                        key={nextStatus}
                        type="button"
                        disabled={isTransitionPending || isRefundPendingAction}
                        className={`btn btn-sm ${meta.btnClass} mr-1 mb-1`}
                        onClick={() => onRequestStatusTransition(order, nextStatus)}
                    >
                        {label}
                    </button>
                );
            })}
            {isRefundPending && (
                <button
                    type="button"
                    disabled={isRefundPendingAction}
                    className="btn btn-sm btn-warning mr-1 mb-1"
                    onClick={() => onOpenRefundDialog(order)}
                >
                    Xác nhận hoàn tiền VNPay
                </button>
            )}
        </div>
    );
}
