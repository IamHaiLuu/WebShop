'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
    AdminOrderOverridePayload,
    OrderDto,
    OrderStatus,
    OrderSupportNotePayload,
} from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { QUERY_KEYS, useSiteSettings } from '../../hooks/use-shop-queries';
import { handleProductImageError } from '../../lib/media-url';
import { adminApi } from '../../services/admin.service';
import { formatOrderDateTimeVi, ORDER_STATUS_META, PAYMENT_STATUS_BADGE } from './order-admin-meta';
import { OrderWorkflowActions } from './OrderWorkflowActions';
import { AdminOrderOverrideForm } from './AdminOrderOverrideForm';

function escapeHtml(raw: unknown): string {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

export function AdminOrderDetailPanel({
    selectedOrder,
    isAdmin,
    isTransitionPending,
    isRefundPendingAction,
    isOverridePending,
    isSupportNotePending,
    onSwitchToList,
    onRequestStatusTransition,
    onOpenRefundDialog,
    onSubmitAdminOverride,
    onSubmitSupportNote,
}: {
    selectedOrder: OrderDto | null;
    isAdmin: boolean;
    isTransitionPending: boolean;
    isRefundPendingAction: boolean;
    isOverridePending: boolean;
    isSupportNotePending: boolean;
    onSwitchToList: () => void;
    onRequestStatusTransition: (order: OrderDto, targetStatus: OrderStatus) => void;
    onOpenRefundDialog: (order: OrderDto) => void;
    onSubmitAdminOverride: (orderId: number, payload: AdminOrderOverridePayload) => void;
    onSubmitSupportNote: (orderId: number, payload: OrderSupportNotePayload) => void;
}) {
    const { data: siteSettings } = useSiteSettings();
    const [trackingCode, setTrackingCode] = useState(selectedOrder?.trackingCode ?? '');
    const [internalNote, setInternalNote] = useState(selectedOrder?.internalNote ?? '');

    useEffect(() => {
        setTrackingCode(selectedOrder?.trackingCode ?? '');
        setInternalNote(selectedOrder?.internalNote ?? '');
    }, [selectedOrder?.id, selectedOrder?.trackingCode, selectedOrder?.internalNote]);

    const handlePrintInvoice = () => {
        if (!selectedOrder) return;
        const win = window.open('', '_blank', 'width=840,height=720');
        if (!win) return;
        const storeName = siteSettings?.storeName || 'Julie';
        const storeAddr =
            siteSettings?.storeAddress ||
            'Km 10 Nguyen Trai Street, Mo Lao Ward, Ha Dong District, Ha Noi';
        const storeContact = `${siteSettings?.hotline || '+84 347 424 675'} · ${siteSettings?.supportEmail || 'email@example.com'}`;
        const itemsRows = selectedOrder.items
            .map(
                (it, i) => `<tr>
                    <td>${i + 1}</td>
                    <td>${escapeHtml(it.productNameSnapshot)}</td>
                    <td style="text-align:right">${escapeHtml(formatUsdPrice(it.unitPrice))}</td>
                    <td style="text-align:center">${it.quantity}</td>
                    <td style="text-align:right">${escapeHtml(formatUsdPrice(it.lineTotal))}</td>
                </tr>`,
            )
            .join('');
        win.document.write(`<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>Hóa đơn ${escapeHtml(selectedOrder.orderCode)}</title>
<style>
body{font-family:Arial,sans-serif;color:#222;padding:24px;font-size:13px}
h1{margin:0 0 4px;font-size:20px}
table{width:100%;border-collapse:collapse;margin-top:14px}
th,td{border:1px solid #ccc;padding:7px 8px}
th{background:#f5f5f5;text-align:left}
.meta{display:flex;justify-content:space-between;margin-top:16px;gap:16px}
.box{flex:1;border:1px solid #ddd;padding:10px;border-radius:4px}
.tot{margin-top:14px;text-align:right;font-size:14px}
@media print{.no-print{display:none}}
</style></head><body>
<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #333;padding-bottom:10px">
  <div>
    <h1>${escapeHtml(storeName)} — PHIẾU GIAO HÀNG / HÓA ĐƠN</h1>
    <div>${escapeHtml(storeAddr)}</div>
    <div>${escapeHtml(storeContact)}</div>
  </div>
  <div style="text-align:right">
    <div><strong>Mã đơn:</strong> ${escapeHtml(selectedOrder.orderCode)}</div>
    <div><strong>Ngày đặt:</strong> ${escapeHtml(formatOrderDateTimeVi(selectedOrder.createdAt))}</div>
    <div><strong>Mã vận đơn:</strong> ${escapeHtml(selectedOrder.trackingCode || 'Chưa cập nhật')}</div>
  </div>
</div>
<div class="meta">
  <div class="box">
    <strong>Người nhận:</strong> ${escapeHtml(selectedOrder.customerFullname)} (${escapeHtml(selectedOrder.username)})<br>
    <strong>Email:</strong> ${escapeHtml(selectedOrder.customerEmail)}<br>
    <strong>Địa chỉ:</strong> ${escapeHtml(selectedOrder.address)}<br>
    <strong>Quốc gia / Mã bưu chính:</strong> ${escapeHtml(selectedOrder.country || 'Vietnam')} ${escapeHtml(selectedOrder.postalCode || '')}${selectedOrder.customerNote ? `<br><strong>Ghi chú khách:</strong> ${escapeHtml(selectedOrder.customerNote)}` : ''}
  </div>
  <div class="box">
    <strong>Trạng thái đơn:</strong> ${escapeHtml(selectedOrder.orderStatus)}<br>
    <strong>Thanh toán:</strong> ${escapeHtml(selectedOrder.paymentStatus)} (${escapeHtml(selectedOrder.paymentMethod || selectedOrder.payments?.[0]?.provider || 'VNPAY')})<br>
    <strong>Mã GD cổng TT:</strong> ${escapeHtml(selectedOrder.vnpayTransactionId || '-')}<br>
    <strong>Ghi chú vận hành:</strong> ${escapeHtml(selectedOrder.internalNote || '-')}
  </div>
</div>
<table>
  <thead><tr><th>#</th><th>Sản phẩm</th><th style="text-align:right">Đơn giá</th><th style="text-align:center">SL</th><th style="text-align:right">Thành tiền</th></tr></thead>
  <tbody>${itemsRows}</tbody>
</table>
<div class="tot">
  <div>Tạm tính: <strong>${escapeHtml(formatUsdPrice(selectedOrder.subtotalAmount ?? selectedOrder.totalAmount))}</strong></div>
  ${selectedOrder.couponCode ? `<div>Giảm giá (${escapeHtml(selectedOrder.couponCode)}): <strong>−${escapeHtml(formatUsdPrice(selectedOrder.discountAmount ?? '0.00'))}</strong></div>` : ''}
  <div>Phí vận chuyển: <strong>${escapeHtml(formatUsdPrice(selectedOrder.shippingFeeUsd ?? '0.00'))}</strong></div>
  <div style="font-size:16px;margin-top:6px">Tổng thanh toán: <strong>${escapeHtml(formatUsdPrice(selectedOrder.totalAmount))}${selectedOrder.totalAmountVnd ? ` (${escapeHtml(formatVndAmount(selectedOrder.totalAmountVnd))})` : ''}</strong></div>
</div>
<div class="no-print" style="margin-top:20px;text-align:center">
  <button onclick="window.print()" style="padding:8px 18px;cursor:pointer">In hóa đơn</button>
</div>
</body></html>`);
        win.document.close();
        win.focus();
    };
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
                            <div className="mt-2 mt-md-0 d-flex flex-wrap align-items-center">
                                <button
                                    type="button"
                                    className="btn btn-sm btn-outline-dark mr-2"
                                    onClick={handlePrintInvoice}
                                >
                                    <i className="fas fa-print mr-1" aria-hidden="true"></i>
                                    In phiếu giao hàng
                                </button>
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
                                        <p className="mb-1">
                                            <strong>Quốc gia / Mã bưu chính:</strong>{' '}
                                            {selectedOrder.country || 'Vietnam'}{' '}
                                            {selectedOrder.postalCode
                                                ? `(${selectedOrder.postalCode})`
                                                : ''}
                                        </p>
                                        {selectedOrder.customerNote && (
                                            <p className="mb-0 text-primary">
                                                <strong>Ghi chú của khách:</strong>{' '}
                                                {selectedOrder.customerNote}
                                            </p>
                                        )}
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
                                            <strong>Phương thức:</strong>{' '}
                                            <span className="badge badge-dark">
                                                {selectedOrder.paymentMethod ??
                                                    selectedOrder.payments?.[0]?.provider ??
                                                    'VNPAY'}
                                            </span>
                                            {selectedOrder.couponCode ? (
                                                <span className="badge badge-success ml-2">
                                                    Voucher: {selectedOrder.couponCode} (−
                                                    {formatUsdPrice(
                                                        selectedOrder.discountAmount ?? '0.00',
                                                    )}
                                                    )
                                                </span>
                                            ) : null}
                                        </p>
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

                        {/* Staff & Admin Customer Care / Tracking Code Card */}
                        <div className="card border mb-3">
                            <div className="card-header bg-light py-2">
                                <strong className="font-14">
                                    Ghi chú hỗ trợ khách hàng &amp; Mã vận đơn (STAFF &amp; ADMIN)
                                </strong>
                            </div>
                            <div className="card-body py-2">
                                <form
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        onSubmitSupportNote(selectedOrder.id, {
                                            trackingCode: trackingCode.trim() || null,
                                            internalNote: internalNote.trim() || null,
                                        });
                                    }}
                                >
                                    <div className="form-row align-items-end">
                                        <div className="form-group col-md-4 mb-2">
                                            <label
                                                className="small mb-1"
                                                htmlFor="order-tracking-code"
                                            >
                                                Mã vận đơn giao hàng
                                            </label>
                                            <input
                                                id="order-tracking-code"
                                                type="text"
                                                className="form-control form-control-sm"
                                                placeholder="VD: GHN-8829104"
                                                value={trackingCode}
                                                onChange={(e) => setTrackingCode(e.target.value)}
                                            />
                                        </div>
                                        <div className="form-group col-md-6 mb-2">
                                            <label
                                                className="small mb-1"
                                                htmlFor="order-internal-note"
                                            >
                                                Ghi chú nội bộ / Yêu cầu của khách
                                            </label>
                                            <input
                                                id="order-internal-note"
                                                type="text"
                                                className="form-control form-control-sm"
                                                placeholder="VD: Khách hẹn giao giờ hành chính, gọi trước 15 phút..."
                                                value={internalNote}
                                                onChange={(e) => setInternalNote(e.target.value)}
                                            />
                                        </div>
                                        <div className="form-group col-md-2 mb-2">
                                            <button
                                                type="submit"
                                                className="btn btn-sm btn-primary btn-block"
                                                disabled={isSupportNotePending}
                                            >
                                                {isSupportNotePending
                                                    ? 'Đang lưu...'
                                                    : 'Lưu ghi chú'}
                                            </button>
                                        </div>
                                    </div>
                                </form>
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
