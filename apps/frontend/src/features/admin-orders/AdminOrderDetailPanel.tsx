'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminOrderOverridePayload, OrderDto, OrderStatus } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { QUERY_KEYS } from '../../hooks/use-shop-queries';
import { handleProductImageError } from '../../lib/media-url';
import { adminApi } from '../../services/admin.service';
import { formatOrderDateTimeVi, ORDER_STATUS_META, PAYMENT_STATUS_BADGE } from './order-admin-meta';
import { OrderWorkflowActions } from './OrderWorkflowActions';
import { AdminOrderOverrideForm } from './AdminOrderOverrideForm';

export function AdminOrderDetailPanel({
    selectedOrder,
    isAdmin,
    isTransitionPending,
    isRefundPendingAction,
    isOverridePending,
    onSwitchToList,
    onRequestStatusTransition,
    onOpenRefundDialog,
    onSubmitAdminOverride,
}: {
    selectedOrder: OrderDto | null;
    isAdmin: boolean;
    isTransitionPending: boolean;
    isRefundPendingAction: boolean;
    isOverridePending: boolean;
    onSwitchToList: () => void;
    onRequestStatusTransition: (order: OrderDto, targetStatus: OrderStatus) => void;
    onOpenRefundDialog: (order: OrderDto) => void;
    onSubmitAdminOverride: (orderId: number, payload: AdminOrderOverridePayload) => void;
}) {
    const { data: orderAudits } = useQuery({
        queryKey: [...QUERY_KEYS.adminAuditLogs, 'order', selectedOrder?.id ?? 'none'],
        queryFn: () =>
            adminApi.getAuditLogs({
                entityType: 'Order',
                entityId: String(selectedOrder!.id),
                limit: 10,
            }),
        enabled: Boolean(selectedOrder?.id),
    });
    return (
        <div className="tab-pane fade show active" id="edit" role="tabpanel">
            <div className="row mx-0 bg-white p-3">
                {!selectedOrder ? (
                    <div className="col-12 py-4 text-center text-muted">
                        <p className="mb-3">
                            Chưa chọn đơn hàng nào. Vui lòng chọn một đơn hàng từ tab{' '}
                            <strong>LISTS</strong> để xem chi tiết và xử lý trạng thái.
                        </p>
                        <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={onSwitchToList}
                        >
                            Chuyển sang danh sách đơn hàng
                        </button>
                    </div>
                ) : (
                    <div className="col-12">
                        <div className="d-flex flex-wrap justify-content-between align-items-center border-bottom pb-3 mb-3">
                            <div>
                                <h5 className="mb-1">
                                    Đơn hàng #{selectedOrder.id} —{' '}
                                    <span className="text-primary">{selectedOrder.orderCode}</span>
                                </h5>
                                <div className="text-muted small">
                                    Ngày tạo: {formatOrderDateTimeVi(selectedOrder.createdAt)}
                                    {selectedOrder.cancelReason
                                        ? ` · Lý do hủy: ${selectedOrder.cancelReason}`
                                        : ''}
                                </div>
                            </div>
                            <div className="mt-2 mt-md-0">
                                <span
                                    className={`${ORDER_STATUS_META[selectedOrder.orderStatus].badgeClass} mr-2 p-2`}
                                >
                                    Order: {selectedOrder.orderStatus}
                                </span>
                                <span
                                    className={`${PAYMENT_STATUS_BADGE[selectedOrder.paymentStatus]} p-2`}
                                >
                                    Payment: {selectedOrder.paymentStatus}
                                </span>
                            </div>
                        </div>

                        <div className="row mb-3">
                            <div className="col-md-6 mb-3 mb-md-0">
                                <div className="card h-100">
                                    <div className="card-body">
                                        <h6 className="card-title text-uppercase text-muted font-12">
                                            Thông tin khách hàng & giao hàng
                                        </h6>
                                        <p className="mb-1">
                                            <strong>Khách hàng:</strong>{' '}
                                            {selectedOrder.customerFullname} (
                                            {selectedOrder.username})
                                        </p>
                                        <p className="mb-1">
                                            <strong>Email:</strong> {selectedOrder.customerEmail}
                                        </p>
                                        <p className="mb-1">
                                            <strong>Địa chỉ:</strong> {selectedOrder.address}
                                        </p>
                                        <p className="mb-0">
                                            <strong>Quốc gia / Mã bưu chính:</strong>{' '}
                                            {selectedOrder.country || 'Vietnam'}{' '}
                                            {selectedOrder.postalCode
                                                ? `(${selectedOrder.postalCode})`
                                                : ''}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="col-md-6">
                                <div className="card h-100">
                                    <div className="card-body">
                                        <h6 className="card-title text-uppercase text-muted font-12">
                                            Thanh toán & chuyển trạng thái hợp lệ
                                        </h6>
                                        <p className="mb-1">
                                            <strong>Tổng thanh toán:</strong>{' '}
                                            <span className="text-danger font-weight-bold">
                                                {selectedOrder.totalAmountVnd
                                                    ? `${formatVndAmount(selectedOrder.totalAmountVnd)} (${formatUsdPrice(selectedOrder.totalAmount)})`
                                                    : formatUsdPrice(selectedOrder.totalAmount)}
                                            </span>
                                        </p>
                                        <p className="mb-2">
                                            <strong>Mã giao dịch cổng TT:</strong>{' '}
                                            {selectedOrder.vnpayTransactionId || 'Chưa phát sinh'}
                                        </p>
                                        <div className="mt-2">
                                            <div className="small text-muted mb-1">
                                                Thao tác chuyển trạng thái cho phép:
                                            </div>
                                            <OrderWorkflowActions
                                                order={selectedOrder}
                                                isTransitionPending={isTransitionPending}
                                                isRefundPendingAction={isRefundPendingAction}
                                                onRequestStatusTransition={
                                                    onRequestStatusTransition
                                                }
                                                onOpenRefundDialog={onOpenRefundDialog}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {isAdmin && (
                            <AdminOrderOverrideForm
                                order={selectedOrder}
                                isPending={isOverridePending}
                                onSubmitOverride={onSubmitAdminOverride}
                            />
                        )}

                        <div
                            className="table-responsive mb-3"
                            role="region"
                            aria-label="Order Line Items Table"
                            tabIndex={0}
                        >
                            <table className="table table-bordered table-sm mb-0">
                                <thead>
                                    <tr>
                                        <th>Ảnh</th>
                                        <th>Sản phẩm (Snapshot)</th>
                                        <th>Đơn giá</th>
                                        <th>Số lượng</th>
                                        <th>Thành tiền</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {selectedOrder.items.map((it) => (
                                        <tr key={it.id}>
                                            <td className="align-center">
                                                <img
                                                    src={it.productImageSnapshot}
                                                    alt={it.productNameSnapshot}
                                                    style={{
                                                        maxWidth: 48,
                                                        maxHeight: 48,
                                                    }}
                                                    loading="lazy"
                                                    onError={handleProductImageError}
                                                />
                                            </td>
                                            <td>
                                                {it.productNameSnapshot}{' '}
                                                {it.productId ? (
                                                    <span className="text-muted small">
                                                        (#{it.productId})
                                                    </span>
                                                ) : null}
                                            </td>
                                            <td>{formatUsdPrice(it.unitPrice)}</td>
                                            <td>{it.quantity}</td>
                                            <td>{formatUsdPrice(it.lineTotal)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {selectedOrder.payments && selectedOrder.payments.length > 0 && (
                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Order Payment Transactions Table"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>Transaction Ref</th>
                                            <th>Provider</th>
                                            <th>Status</th>
                                            <th>VND / USD</th>
                                            <th>External Txn ID</th>
                                            <th>Refund Req / Refund Txn</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {selectedOrder.payments.map((p) => (
                                            <tr key={p.id}>
                                                <td>{p.transactionRef}</td>
                                                <td>{p.provider}</td>
                                                <td>
                                                    <span
                                                        className={PAYMENT_STATUS_BADGE[p.status]}
                                                    >
                                                        {p.status}
                                                    </span>
                                                </td>
                                                <td>
                                                    {p.amountVnd
                                                        ? `${formatVndAmount(p.amountVnd)} (${formatUsdPrice(p.amountUsd)})`
                                                        : formatUsdPrice(p.amountUsd)}
                                                </td>
                                                <td>{p.externalTransactionId || '-'}</td>
                                                <td>
                                                    <div>Req: {p.refundRequestId || '-'}</div>
                                                    <div>Txn: {p.refundTransactionId || '-'}</div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <div className="mt-3">
                            <h6 className="text-uppercase text-muted font-12 mb-2">
                                Lịch sử thao tác &amp; Can thiệp ngoại lệ (Audit Trail)
                            </h6>
                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Order Audit History Table"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>Thời gian</th>
                                            <th>Người thực hiện</th>
                                            <th>Hành động</th>
                                            <th>Chi tiết / Lý do</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {!orderAudits || orderAudits.items.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="text-center text-muted">
                                                    Chưa có bản ghi kiểm toán cho đơn hàng này.
                                                </td>
                                            </tr>
                                        ) : (
                                            orderAudits.items.map((log) => (
                                                <tr key={log.id}>
                                                    <td className="text-nowrap">
                                                        {formatOrderDateTimeVi(log.createdAt)}
                                                    </td>
                                                    <td>
                                                        {log.actorUsername || 'System'}
                                                        {log.ipAddress ? (
                                                            <div className="text-muted font-12">
                                                                {log.ipAddress}
                                                            </div>
                                                        ) : null}
                                                    </td>
                                                    <td>
                                                        <span
                                                            className={`badge ${
                                                                log.action ===
                                                                'ADMIN_ORDER_OVERRIDE'
                                                                    ? 'badge-danger'
                                                                    : 'badge-secondary'
                                                            }`}
                                                        >
                                                            {log.action}
                                                        </span>
                                                    </td>
                                                    <td className="small">
                                                        {log.metadata &&
                                                        typeof log.metadata.overrideReason ===
                                                            'string' ? (
                                                            <div className="text-danger font-weight-bold mb-1">
                                                                Lý do: {log.metadata.overrideReason}
                                                            </div>
                                                        ) : null}
                                                        <code className="text-dark">
                                                            {log.metadata
                                                                ? JSON.stringify(log.metadata)
                                                                : '-'}
                                                        </code>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
