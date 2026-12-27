'use client';

import React, { useEffect, useRef, useState } from 'react';
import { OrderDto, PaymentStatus } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';

export function AdminOrderCancelDialog({
    order,
    onConfirmCancel,
    onDismiss,
}: {
    order: OrderDto | null;
    onConfirmCancel: (order: OrderDto) => void;
    onDismiss: () => void;
}) {
    const dialogRef = useRef<HTMLDialogElement | null>(null);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (order && !dialog.open) {
            dialog.showModal();
        } else if (!order && dialog.open) {
            dialog.close();
        }
    }, [order]);

    const handleClose = () => {
        const dialog = dialogRef.current;
        const choice = dialog?.returnValue ?? '';
        if (dialog) {
            dialog.returnValue = '';
        }
        if (choice === 'confirm-cancel' && order) {
            onConfirmCancel(order);
        }
        onDismiss();
    };

    return (
        <dialog
            ref={dialogRef}
            className="admin-confirm-dialog"
            aria-labelledby="cancel-order-dialog-title"
            onClose={handleClose}
        >
            <div className="card mb-0">
                <div className="card-header bg-danger text-white">
                    <h1 id="cancel-order-dialog-title" className="h6 mb-0">
                        Xác nhận hủy đơn hàng {order?.orderCode ?? ''}
                    </h1>
                </div>
                <div className="card-body">
                    {order?.paymentStatus === PaymentStatus.PAID ? (
                        <p className="mb-2">
                            Đơn hàng này <strong>đã thanh toán (PAID)</strong> với tổng tiền{' '}
                            <strong>
                                {order.totalAmountVnd
                                    ? formatVndAmount(order.totalAmountVnd)
                                    : formatUsdPrice(order.totalAmount)}
                            </strong>
                            . Khi hủy, hệ thống sẽ hoàn trả tồn kho, tạo mã đối soát hoàn tiền và
                            chuyển giao dịch sang <strong>REFUND_PENDING (Chờ hoàn tiền)</strong>—
                            chỉ chuyển sang <strong>REFUNDED</strong> sau khi VNPay/cổng thanh toán
                            xác nhận hoàn tiền thành công.
                        </p>
                    ) : (
                        <p className="mb-2">
                            Đơn hàng này đang ở trạng thái thanh toán{' '}
                            <strong>{order?.paymentStatus}</strong>. Khi hủy, hệ thống sẽ đóng bản
                            ghi thanh toán sang <strong>CANCELLED</strong> và giải phóng tồn kho
                            đang giữ.
                        </p>
                    )}
                    <p className="text-muted small mb-0">
                        Thao tác này sẽ gắn nhãn <code>STAFF_CANCELLED</code> và không thể hoàn tác.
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
    );
}

export function AdminOrderRefundDialog({
    order,
    onConfirmRefund,
    onDismiss,
}: {
    order: OrderDto | null;
    onConfirmRefund: (payload: {
        orderId: number;
        externalRefundTransactionId?: string;
        reason?: string;
    }) => void;
    onDismiss: () => void;
}) {
    const dialogRef = useRef<HTMLDialogElement | null>(null);
    const [manualRefundTxnId, setManualRefundTxnId] = useState('');
    const [refundReasonInput, setRefundReasonInput] = useState('');

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (order) {
            setManualRefundTxnId('');
            setRefundReasonInput('');
            if (!dialog.open) {
                dialog.showModal();
            }
        } else if (dialog.open) {
            dialog.close();
        }
    }, [order]);

    const handleClose = () => {
        const dialog = dialogRef.current;
        const choice = dialog?.returnValue ?? '';
        if (dialog) {
            dialog.returnValue = '';
        }
        if (choice === 'confirm-refund' && order) {
            onConfirmRefund({
                orderId: order.id,
                externalRefundTransactionId: manualRefundTxnId.trim() || undefined,
                reason: refundReasonInput.trim() || undefined,
            });
        }
        onDismiss();
    };

    return (
        <dialog
            ref={dialogRef}
            className="admin-confirm-dialog"
            aria-labelledby="refund-order-dialog-title"
            onClose={handleClose}
        >
            <div className="card mb-0">
                <div className="card-header bg-warning text-dark">
                    <h1 id="refund-order-dialog-title" className="h6 mb-0">
                        Hoàn tiền & đối soát VNPay — {order?.orderCode ?? ''}
                    </h1>
                </div>
                <div className="card-body">
                    <p className="small mb-2">
                        Mã yêu cầu hoàn tiền (<code>vnp_RequestId</code>):{' '}
                        <strong>{order?.payments?.[0]?.refundRequestId || 'Sẽ cấp tự động'}</strong>
                    </p>
                    <div className="form-group mb-2">
                        <label htmlFor="manual-refund-txn-id" className="small font-weight-bold">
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
                        <button type="submit" value="confirm-refund" className="btn btn-warning">
                            Gửi / Xác nhận đã hoàn tiền
                        </button>
                    </form>
                </div>
            </div>
        </dialog>
    );
}
