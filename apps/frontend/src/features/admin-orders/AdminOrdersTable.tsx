'use client';

import React from 'react';
import { OrderDto, OrderStatus } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { ApiClientError } from '../../lib/api-client';
import { formatOrderDateTimeVi, ORDER_STATUS_META, PAYMENT_STATUS_BADGE } from './order-admin-meta';
import { OrderWorkflowActions } from './OrderWorkflowActions';

export function AdminOrdersTable({
    orders,
    hasData,
    isLoading,
    isError,
    error,
    safePage,
    pageCount,
    totalItems,
    isTransitionPending,
    isRefundPendingAction,
    onRetry,
    onPageChange,
    onInspectOrder,
    onRequestStatusTransition,
    onOpenRefundDialog,
}: {
    orders: OrderDto[];
    hasData: boolean;
    isLoading: boolean;
    isError: boolean;
    error: unknown;
    safePage: number;
    pageCount: number;
    totalItems: number;
    isTransitionPending: boolean;
    isRefundPendingAction: boolean;
    onRetry: () => void;
    onPageChange: (nextPage: number) => void;
    onInspectOrder: (order: OrderDto) => void;
    onRequestStatusTransition: (order: OrderDto, targetStatus: OrderStatus) => void;
    onOpenRefundDialog: (order: OrderDto) => void;
}) {
    return (
        <>
            <div className="table-responsive" role="region" aria-label="Orders Table" tabIndex={0}>
                <table className="table table-collapse table-bordered">
                    <thead>
                        <tr>
                            <th>Code</th>
                            <th>Customer</th>
                            <th>Date</th>
                            <th>Items</th>
                            <th>Total (VND)</th>
                            <th>Payment</th>
                            <th>Order Status</th>
                            <th>Workflow Actions</th>
                            <th>#</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading && !hasData ? (
                            <tr>
                                <td colSpan={9} className="text-center">
                                    Đang tải danh sách đơn hàng...
                                </td>
                            </tr>
                        ) : isError ? (
                            <tr>
                                <td colSpan={9} className="text-center text-danger py-3">
                                    <div className="mb-2">
                                        {error instanceof ApiClientError
                                            ? error.message
                                            : 'Không thể tải danh sách đơn hàng. Vui lòng thử lại.'}
                                    </div>
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger"
                                        onClick={onRetry}
                                    >
                                        Thử lại
                                    </button>
                                </td>
                            </tr>
                        ) : orders.length === 0 ? (
                            <tr>
                                <td colSpan={9} className="text-center">
                                    Không có đơn hàng phù hợp
                                </td>
                            </tr>
                        ) : (
                            orders.map((order) => (
                                <tr key={order.id}>
                                    <td className="align-center font-weight-bold">
                                        {order.orderCode}
                                    </td>
                                    <td>
                                        <div>{order.customerFullname}</div>
                                        <small className="text-muted">
                                            {order.username} · {order.customerEmail}
                                        </small>
                                    </td>
                                    <td className="align-center">
                                        {formatOrderDateTimeVi(order.createdAt)}
                                    </td>
                                    <td className="align-center">
                                        {order.items.reduce((acc, i) => acc + i.quantity, 0)}
                                    </td>
                                    <td className="align-center font-weight-bold">
                                        <div>
                                            {order.totalAmountVnd
                                                ? formatVndAmount(order.totalAmountVnd)
                                                : formatUsdPrice(order.totalAmount)}
                                        </div>
                                        <small className="text-muted">
                                            {formatUsdPrice(order.totalAmount)}
                                        </small>
                                    </td>
                                    <td className="align-center">
                                        <span className={PAYMENT_STATUS_BADGE[order.paymentStatus]}>
                                            {order.paymentStatus}
                                        </span>
                                    </td>
                                    <td className="align-center">
                                        <span
                                            className={
                                                ORDER_STATUS_META[order.orderStatus].badgeClass
                                            }
                                        >
                                            {order.orderStatus}
                                        </span>
                                    </td>
                                    <td className="align-center">
                                        <OrderWorkflowActions
                                            order={order}
                                            isTransitionPending={isTransitionPending}
                                            isRefundPendingAction={isRefundPendingAction}
                                            onRequestStatusTransition={onRequestStatusTransition}
                                            onOpenRefundDialog={onOpenRefundDialog}
                                        />
                                    </td>
                                    <td className="align-center">
                                        <button
                                            type="button"
                                            aria-label={`View details for ${order.orderCode}`}
                                            className="btn btn-sm btn-outline-secondary"
                                            onClick={() => onInspectOrder(order)}
                                        >
                                            <i className="fa fa-eye"></i>
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <div className="card-header text-center">
                <button
                    type="button"
                    onClick={() => onPageChange(0)}
                    className="btn btn-danger mr-1"
                    aria-label="First page"
                >
                    <i className="fas fa-step-backward"></i>
                </button>
                <button
                    type="button"
                    onClick={() => onPageChange(safePage - 1 < 0 ? pageCount - 1 : safePage - 1)}
                    className="btn btn-primary mr-1"
                    aria-label="Previous page"
                >
                    <i className="fas fa-chevron-left"></i>
                </button>
                <button type="button" className="btn btn-success mr-1">
                    {safePage + 1} of {pageCount} ({totalItems})
                </button>
                <button
                    type="button"
                    onClick={() => onPageChange(safePage + 1 >= pageCount ? 0 : safePage + 1)}
                    className="btn btn-primary mr-1"
                    aria-label="Next page"
                >
                    <i className="fas fa-chevron-right"></i>
                </button>
                <button
                    type="button"
                    onClick={() => onPageChange(pageCount - 1)}
                    className="btn btn-danger"
                    aria-label="Last page"
                >
                    <i className="fas fa-step-forward"></i>
                </button>
            </div>
        </>
    );
}
