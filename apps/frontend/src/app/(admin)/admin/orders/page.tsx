'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    getAllowedNextOrderStatuses,
    OrderDto,
    OrderStatus,
    PaymentStatus,
} from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount, matchesIgnoringAccents } from '@webshop/shared-utils';
import { adminApi } from '../../../../services/admin.service';
import { QUERY_KEYS } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

const ORDER_STATUS_META: Record<
    OrderStatus,
    { label: string; badgeClass: string; btnClass: string }
> = {
    [OrderStatus.PENDING]: {
        label: 'PENDING',
        badgeClass: 'badge badge-warning',
        btnClass: 'btn-outline-warning',
    },
    [OrderStatus.CONFIRMED]: {
        label: 'CONFIRMED',
        badgeClass: 'badge badge-info',
        btnClass: 'btn-info',
    },
    [OrderStatus.PROCESSING]: {
        label: 'PROCESSING',
        badgeClass: 'badge badge-primary',
        btnClass: 'btn-primary',
    },
    [OrderStatus.COMPLETED]: {
        label: 'COMPLETED',
        badgeClass: 'badge badge-success',
        btnClass: 'btn-success',
    },
    [OrderStatus.CANCELLED]: {
        label: 'CANCELLED',
        badgeClass: 'badge badge-danger',
        btnClass: 'btn-danger',
    },
};

const PAYMENT_STATUS_BADGE: Record<PaymentStatus, string> = {
    [PaymentStatus.PENDING]: 'badge badge-warning',
    [PaymentStatus.PAID]: 'badge badge-success',
    [PaymentStatus.REFUND_PENDING]: 'badge badge-warning',
    [PaymentStatus.REFUNDED]: 'badge badge-secondary',
    [PaymentStatus.FAILED]: 'badge badge-danger',
    [PaymentStatus.CANCELLED]: 'badge badge-dark',
};

const ACTION_BUTTON_LABELS: Record<OrderStatus, string> = {
    [OrderStatus.PENDING]: 'Pending',
    [OrderStatus.CONFIRMED]: 'Confirm',
    [OrderStatus.PROCESSING]: 'Process',
    [OrderStatus.COMPLETED]: 'Complete',
    [OrderStatus.CANCELLED]: 'Cancel',
};

function formatDateTimeVi(isoStr: string): string {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export default function AdminOrdersPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const [activeTab, setActiveTab] = useState<'edit' | 'list'>('list');
    const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
    const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | ''>('');
    const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | ''>('');
    const [searchText, setSearchText] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 10;

    const [pendingCancelOrder, setPendingCancelOrder] = useState<OrderDto | null>(null);
    const cancelDialogRef = useRef<HTMLDialogElement | null>(null);

    const [pendingRefundOrder, setPendingRefundOrder] = useState<OrderDto | null>(null);
    const [manualRefundTxnId, setManualRefundTxnId] = useState('');
    const [refundReasonInput, setRefundReasonInput] = useState('');
    const refundDialogRef = useRef<HTMLDialogElement | null>(null);

    const { data: ordersData, isLoading } = useQuery({
        queryKey: [...QUERY_KEYS.adminOrders, orderStatusFilter, paymentStatusFilter],
        queryFn: () =>
            adminApi.getAllOrders({
                page: 1,
                limit: 200,
                orderStatus: orderStatusFilter || undefined,
                paymentStatus: paymentStatusFilter || undefined,
            }),
    });

    const allOrders = ordersData?.items ?? [];

    const selectedOrder = useMemo(
        () => allOrders.find((o) => o.id === selectedOrderId) ?? null,
        [allOrders, selectedOrderId],
    );

    const filteredOrders = useMemo(() => {
        if (!searchText.trim()) return allOrders;
        return allOrders.filter(
            (order) =>
                matchesIgnoringAccents(order.orderCode, searchText) ||
                matchesIgnoringAccents(String(order.id), searchText) ||
                matchesIgnoringAccents(order.username, searchText) ||
                matchesIgnoringAccents(order.customerFullname, searchText) ||
                matchesIgnoringAccents(order.customerEmail, searchText) ||
                matchesIgnoringAccents(order.address, searchText),
        );
    }, [allOrders, searchText]);

    const pageCount = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
    const safePage = Math.min(page, pageCount - 1);
    const pagedOrders = filteredOrders.slice(safePage * pageSize, (safePage + 1) * pageSize);

    const transitionMutation = useMutation({
        mutationFn: ({ orderId, nextStatus }: { orderId: number; nextStatus: OrderStatus }) =>
            adminApi.updateOrderStatus(orderId, nextStatus),
        onSuccess: (updatedOrder) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            setSelectedOrderId(updatedOrder.id);
            showToast(
                'success',
                `Đã cập nhật đơn ${updatedOrder.orderCode} sang ${updatedOrder.orderStatus} (thanh toán: ${updatedOrder.paymentStatus}).`,
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Không thể cập nhật trạng thái đơn hàng.';
            showToast('error', msg);
        },
    });

    const refundMutation = useMutation({
        mutationFn: ({
            orderId,
            externalRefundTransactionId,
            reason,
        }: {
            orderId: number;
            externalRefundTransactionId?: string;
            reason?: string;
        }) =>
            adminApi.confirmOrderRefund(orderId, {
                externalRefundTransactionId: externalRefundTransactionId || undefined,
                reason: reason || undefined,
            }),
        onSuccess: (updatedOrder) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            setSelectedOrderId(updatedOrder.id);
            showToast(
                'success',
                `Đã xác nhận hoàn tiền đơn ${updatedOrder.orderCode} -> trạng thái ${updatedOrder.paymentStatus}.`,
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Chưa thể xác nhận hoàn tiền (đơn vẫn ở trạng thái REFUND_PENDING).';
            showToast('error', msg);
        },
    });

    const handleInspectOrder = (order: OrderDto) => {
        setSelectedOrderId(order.id);
        setActiveTab('edit');
    };

    const requestStatusTransition = (order: OrderDto, targetStatus: OrderStatus) => {
        if (targetStatus === OrderStatus.CANCELLED) {
            setPendingCancelOrder(order);
            cancelDialogRef.current?.showModal();
            return;
        }
        transitionMutation.mutate({ orderId: order.id, nextStatus: targetStatus });
    };

    const handleCancelDialogClose = () => {
        const dialog = cancelDialogRef.current;
        if (!dialog) return;
        const choice = dialog.returnValue;
        dialog.returnValue = '';

        if (choice === 'confirm-cancel' && pendingCancelOrder) {
            transitionMutation.mutate({
                orderId: pendingCancelOrder.id,
                nextStatus: OrderStatus.CANCELLED,
            });
        }
        setPendingCancelOrder(null);
    };

    const openRefundModal = (order: OrderDto) => {
        setPendingRefundOrder(order);
        setManualRefundTxnId('');
        setRefundReasonInput('');
        refundDialogRef.current?.showModal();
    };

    const handleRefundDialogClose = () => {
        const dialog = refundDialogRef.current;
        if (!dialog) return;
        const choice = dialog.returnValue;
        dialog.returnValue = '';

        if (choice === 'confirm-refund' && pendingRefundOrder) {
            refundMutation.mutate({
                orderId: pendingRefundOrder.id,
                externalRefundTransactionId: manualRefundTxnId.trim() || undefined,
                reason: refundReasonInput.trim() || undefined,
            });
        }
        setPendingRefundOrder(null);
    };

    const renderTransitionButtons = (order: OrderDto) => {
        const allowed = getAllowedNextOrderStatuses(order.orderStatus, order.paymentStatus);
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
                            disabled={transitionMutation.isPending || refundMutation.isPending}
                            className={`btn btn-sm ${meta.btnClass} mr-1 mb-1`}
                            onClick={() => requestStatusTransition(order, nextStatus)}
                        >
                            {label}
                        </button>
                    );
                })}
                {isRefundPending && (
                    <button
                        type="button"
                        disabled={refundMutation.isPending}
                        className="btn btn-sm btn-warning mr-1 mb-1"
                        onClick={() => openRefundModal(order)}
                    >
                        Xác nhận hoàn tiền VNPay
                    </button>
                )}
            </div>
        );
    };

    return (
        <div className="page-content-wrapper">
            <style>{`
                dialog.admin-confirm-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 520px;
                    width: calc(100% - 32px);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
                }
                dialog.admin-confirm-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.admin-confirm-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.45);
                }
            `}</style>

            <dialog
                ref={cancelDialogRef}
                className="admin-confirm-dialog"
                aria-labelledby="cancel-order-dialog-title"
                onClose={handleCancelDialogClose}
            >
                <div className="card mb-0">
                    <div className="card-header bg-danger text-white">
                        <h1 id="cancel-order-dialog-title" className="h6 mb-0">
                            Xác nhận hủy đơn hàng {pendingCancelOrder?.orderCode ?? ''}
                        </h1>
                    </div>
                    <div className="card-body">
                        {pendingCancelOrder?.paymentStatus === PaymentStatus.PAID ? (
                            <p className="mb-2">
                                Đơn hàng này <strong>đã thanh toán (PAID)</strong> với tổng tiền{' '}
                                <strong>
                                    {pendingCancelOrder.totalAmountVnd
                                        ? formatVndAmount(pendingCancelOrder.totalAmountVnd)
                                        : formatUsdPrice(pendingCancelOrder.totalAmount)}
                                </strong>
                                . Khi hủy, hệ thống sẽ hoàn trả tồn kho, tạo mã đối soát hoàn tiền
                                và chuyển giao dịch sang{' '}
                                <strong>REFUND_PENDING (Chờ hoàn tiền)</strong>— chỉ chuyển sang{' '}
                                <strong>REFUNDED</strong> sau khi VNPay/cổng thanh toán xác nhận
                                hoàn tiền thành công.
                            </p>
                        ) : (
                            <p className="mb-2">
                                Đơn hàng này đang ở trạng thái thanh toán{' '}
                                <strong>{pendingCancelOrder?.paymentStatus}</strong>. Khi hủy, hệ
                                thống sẽ đóng bản ghi thanh toán sang <strong>CANCELLED</strong> và
                                giải phóng tồn kho đang giữ.
                            </p>
                        )}
                        <p className="text-muted small mb-0">
                            Thao tác này sẽ gắn nhãn <code>STAFF_CANCELLED</code> và không thể hoàn
                            tác.
                        </p>
                    </div>
                    <div className="card-footer text-right">
                        <form method="dialog" className="d-inline">
                            <button
                                type="submit"
                                value="keep"
                                autoFocus
                                className="btn btn-secondary mr-2"
                            >
                                Giữ đơn hàng
                            </button>
                            <button type="submit" value="confirm-cancel" className="btn btn-danger">
                                Xác nhận hủy đơn
                            </button>
                        </form>
                    </div>
                </div>
            </dialog>

            <dialog
                ref={refundDialogRef}
                className="admin-confirm-dialog"
                aria-labelledby="refund-order-dialog-title"
                onClose={handleRefundDialogClose}
            >
                <div className="card mb-0">
                    <div className="card-header bg-warning text-dark">
                        <h1 id="refund-order-dialog-title" className="h6 mb-0">
                            Hoàn tiền & đối soát VNPay — {pendingRefundOrder?.orderCode ?? ''}
                        </h1>
                    </div>
                    <div className="card-body">
                        <p className="small mb-2">
                            Mã yêu cầu hoàn tiền (<code>vnp_RequestId</code>):{' '}
                            <strong>
                                {pendingRefundOrder?.payments?.[0]?.refundRequestId ||
                                    'Sẽ cấp tự động'}
                            </strong>
                        </p>
                        <div className="form-group mb-2">
                            <label
                                htmlFor="manual-refund-txn-id"
                                className="small font-weight-bold"
                            >
                                Mã giao dịch hoàn tiền VNPay (tùy chọn đối soát Portal)
                            </label>
                            <input
                                id="manual-refund-txn-id"
                                name="externalRefundTransactionId"
                                type="text"
                                className="form-control form-control-sm"
                                placeholder="Để trống nếu gọi API hoàn tiền tự động qua cổng TT"
                                autoCorrect="off"
                                autoCapitalize="none"
                                spellCheck={false}
                                value={manualRefundTxnId}
                                onChange={(e) => setManualRefundTxnId(e.target.value)}
                            />
                        </div>
                        <div className="form-group mb-0">
                            <label htmlFor="refund-reason-note" className="small font-weight-bold">
                                Ghi chú hoàn tiền
                            </label>
                            <input
                                id="refund-reason-note"
                                name="reason"
                                type="text"
                                className="form-control form-control-sm"
                                placeholder="Lý do hoàn tiền / đối soát..."
                                value={refundReasonInput}
                                onChange={(e) => setRefundReasonInput(e.target.value)}
                            />
                        </div>
                    </div>
                    <div className="card-footer text-right">
                        <form method="dialog" className="d-inline">
                            <button
                                type="submit"
                                value="cancel"
                                autoFocus
                                className="btn btn-secondary mr-2"
                            >
                                Đóng
                            </button>
                            <button
                                type="submit"
                                value="confirm-refund"
                                className="btn btn-warning"
                            >
                                Gửi / Xác nhận đã hoàn tiền
                            </button>
                        </form>
                    </div>
                </div>
            </dialog>

            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <a href="/admin">Julie</a>
                                    </li>
                                    <li className="breadcrumb-item active">Orders</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Orders</h4>
                        </div>
                    </div>
                </div>

                <nav>
                    <div className="nav nav-tabs" id="nav-tab" role="tablist">
                        <a
                            href="#edit"
                            className={`nav-link ${activeTab === 'edit' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'edit'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('edit');
                            }}
                        >
                            EDITION
                        </a>
                        <a
                            href="#list"
                            className={`nav-link ${activeTab === 'list' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'list'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('list');
                            }}
                        >
                            LISTS
                        </a>
                    </div>
                </nav>

                <div className="tab-content" id="nav-tabContent">
                    {activeTab === 'edit' ? (
                        <div className="tab-pane fade show active" id="edit" role="tabpanel">
                            <div className="row mx-0 bg-white p-3">
                                {!selectedOrder ? (
                                    <div className="col-12 py-4 text-center text-muted">
                                        <p className="mb-3">
                                            Chưa chọn đơn hàng nào. Vui lòng chọn một đơn hàng từ
                                            tab <strong>LISTS</strong> để xem chi tiết và xử lý
                                            trạng thái.
                                        </p>
                                        <button
                                            type="button"
                                            className="btn btn-primary btn-sm"
                                            onClick={() => setActiveTab('list')}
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
                                                    <span className="text-primary">
                                                        {selectedOrder.orderCode}
                                                    </span>
                                                </h5>
                                                <div className="text-muted small">
                                                    Ngày tạo:{' '}
                                                    {formatDateTimeVi(selectedOrder.createdAt)}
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
                                                            <strong>Email:</strong>{' '}
                                                            {selectedOrder.customerEmail}
                                                        </p>
                                                        <p className="mb-1">
                                                            <strong>Địa chỉ:</strong>{' '}
                                                            {selectedOrder.address}
                                                        </p>
                                                        <p className="mb-0">
                                                            <strong>
                                                                Quốc gia / Mã bưu chính:
                                                            </strong>{' '}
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
                                                                    : formatUsdPrice(
                                                                          selectedOrder.totalAmount,
                                                                      )}
                                                            </span>
                                                        </p>
                                                        <p className="mb-2">
                                                            <strong>Mã giao dịch cổng TT:</strong>{' '}
                                                            {selectedOrder.vnpayTransactionId ||
                                                                'Chưa phát sinh'}
                                                        </p>
                                                        <div className="mt-2">
                                                            <div className="small text-muted mb-1">
                                                                Thao tác chuyển trạng thái cho phép:
                                                            </div>
                                                            {renderTransitionButtons(selectedOrder)}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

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

                                        {selectedOrder.payments &&
                                            selectedOrder.payments.length > 0 && (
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
                                                                            className={
                                                                                PAYMENT_STATUS_BADGE[
                                                                                    p.status
                                                                                ]
                                                                            }
                                                                        >
                                                                            {p.status}
                                                                        </span>
                                                                    </td>
                                                                    <td>
                                                                        {p.amountVnd
                                                                            ? `${formatVndAmount(p.amountVnd)} (${formatUsdPrice(p.amountUsd)})`
                                                                            : formatUsdPrice(
                                                                                  p.amountUsd,
                                                                              )}
                                                                    </td>
                                                                    <td>
                                                                        {p.externalTransactionId ||
                                                                            '-'}
                                                                    </td>
                                                                    <td>
                                                                        <div>
                                                                            Req:{' '}
                                                                            {p.refundRequestId ||
                                                                                '-'}
                                                                        </div>
                                                                        <div>
                                                                            Txn:{' '}
                                                                            {p.refundTransactionId ||
                                                                                '-'}
                                                                        </div>
                                                                    </td>
                                                                </tr>
                                                            ))}
                                                        </tbody>
                                                    </table>
                                                </div>
                                            )}
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="tab-pane fade show active" id="list" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-12 py-3">
                                    <search>
                                        <form
                                            method="GET"
                                            action="/admin/orders"
                                            className="d-flex flex-wrap justify-content-between align-items-end mb-3"
                                            onSubmit={(e) => e.preventDefault()}
                                        >
                                            <div className="d-flex flex-wrap">
                                                <div className="mr-2 mb-2">
                                                    <label
                                                        htmlFor="filter-order-status"
                                                        className="small text-muted d-block mb-1"
                                                    >
                                                        Trạng thái đơn
                                                    </label>
                                                    <select
                                                        id="filter-order-status"
                                                        name="orderStatus"
                                                        className="custom-select custom-select-sm"
                                                        value={orderStatusFilter}
                                                        onChange={(e) => {
                                                            setOrderStatusFilter(
                                                                e.target.value as OrderStatus | '',
                                                            );
                                                            setPage(0);
                                                        }}
                                                    >
                                                        <option value="">Tất cả trạng thái</option>
                                                        {Object.values(OrderStatus).map((st) => (
                                                            <option key={st} value={st}>
                                                                {st}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>

                                                <div className="mr-2 mb-2">
                                                    <label
                                                        htmlFor="filter-payment-status"
                                                        className="small text-muted d-block mb-1"
                                                    >
                                                        Thanh toán
                                                    </label>
                                                    <select
                                                        id="filter-payment-status"
                                                        name="paymentStatus"
                                                        className="custom-select custom-select-sm"
                                                        value={paymentStatusFilter}
                                                        onChange={(e) => {
                                                            setPaymentStatusFilter(
                                                                e.target.value as
                                                                    PaymentStatus | '',
                                                            );
                                                            setPage(0);
                                                        }}
                                                    >
                                                        <option value="">Tất cả thanh toán</option>
                                                        {Object.values(PaymentStatus).map((ps) => (
                                                            <option key={ps} value={ps}>
                                                                {ps}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            <div className="mb-2" style={{ minWidth: 260 }}>
                                                <label
                                                    htmlFor="search-orders-input"
                                                    className="small text-muted d-block mb-1"
                                                >
                                                    Tìm mã đơn / khách hàng
                                                </label>
                                                <input
                                                    id="search-orders-input"
                                                    name="q"
                                                    type="search"
                                                    className="form-control form-control-sm"
                                                    placeholder="Mã đơn, tên khách, email..."
                                                    autoCorrect="off"
                                                    autoCapitalize="none"
                                                    spellCheck={false}
                                                    value={searchText}
                                                    onChange={(e) => {
                                                        setSearchText(e.target.value);
                                                        setPage(0);
                                                    }}
                                                />
                                            </div>
                                        </form>
                                    </search>

                                    <div
                                        className="table-responsive"
                                        role="region"
                                        aria-label="Orders Table"
                                        tabIndex={0}
                                    >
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
                                                {isLoading ? (
                                                    <tr>
                                                        <td colSpan={9} className="text-center">
                                                            Đang tải danh sách đơn hàng...
                                                        </td>
                                                    </tr>
                                                ) : pagedOrders.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={9} className="text-center">
                                                            Không có đơn hàng phù hợp
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    pagedOrders.map((order) => (
                                                        <tr key={order.id}>
                                                            <td className="align-center font-weight-bold">
                                                                {order.orderCode}
                                                            </td>
                                                            <td>
                                                                <div>{order.customerFullname}</div>
                                                                <small className="text-muted">
                                                                    {order.username} ·{' '}
                                                                    {order.customerEmail}
                                                                </small>
                                                            </td>
                                                            <td className="align-center">
                                                                {formatDateTimeVi(order.createdAt)}
                                                            </td>
                                                            <td className="align-center">
                                                                {order.items.reduce(
                                                                    (acc, i) => acc + i.quantity,
                                                                    0,
                                                                )}
                                                            </td>
                                                            <td className="align-center font-weight-bold">
                                                                <div>
                                                                    {order.totalAmountVnd
                                                                        ? formatVndAmount(
                                                                              order.totalAmountVnd,
                                                                          )
                                                                        : formatUsdPrice(
                                                                              order.totalAmount,
                                                                          )}
                                                                </div>
                                                                <small className="text-muted">
                                                                    {formatUsdPrice(
                                                                        order.totalAmount,
                                                                    )}
                                                                </small>
                                                            </td>
                                                            <td className="align-center">
                                                                <span
                                                                    className={
                                                                        PAYMENT_STATUS_BADGE[
                                                                            order.paymentStatus
                                                                        ]
                                                                    }
                                                                >
                                                                    {order.paymentStatus}
                                                                </span>
                                                            </td>
                                                            <td className="align-center">
                                                                <span
                                                                    className={
                                                                        ORDER_STATUS_META[
                                                                            order.orderStatus
                                                                        ].badgeClass
                                                                    }
                                                                >
                                                                    {order.orderStatus}
                                                                </span>
                                                            </td>
                                                            <td className="align-center">
                                                                {renderTransitionButtons(order)}
                                                            </td>
                                                            <td className="align-center">
                                                                <button
                                                                    type="button"
                                                                    aria-label={`View details for ${order.orderCode}`}
                                                                    className="btn btn-sm btn-outline-secondary"
                                                                    onClick={() =>
                                                                        handleInspectOrder(order)
                                                                    }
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
                                            onClick={() => setPage(0)}
                                            className="btn btn-danger mr-1"
                                            aria-label="First page"
                                        >
                                            <i className="fas fa-step-backward"></i>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPage((p) => (p - 1 < 0 ? pageCount - 1 : p - 1))
                                            }
                                            className="btn btn-primary mr-1"
                                            aria-label="Previous page"
                                        >
                                            <i className="fas fa-chevron-left"></i>
                                        </button>
                                        <button type="button" className="btn btn-success mr-1">
                                            {safePage + 1} of {pageCount}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPage((p) => (p + 1 >= pageCount ? 0 : p + 1))
                                            }
                                            className="btn btn-primary mr-1"
                                            aria-label="Next page"
                                        >
                                            <i className="fas fa-chevron-right"></i>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPage(pageCount - 1)}
                                            className="btn btn-danger"
                                            aria-label="Last page"
                                        >
                                            <i className="fas fa-step-forward"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
