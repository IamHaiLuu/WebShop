'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import {
    AdminOrderOverrideInventoryAction,
    AdminOrderOverridePayload,
    OrderCancelReason,
    OrderDto,
    OrderStatus,
    PaymentStatus,
} from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';

interface OverrideFormState {
    address: string;
    country: string;
    postalCode: string;
    orderStatus: OrderStatus;
    paymentStatus: PaymentStatus;
    cancelReason: OrderCancelReason | '';
    vnpayTransactionId: string;
    shippingFeeUsd: string;
    totalAmount: string;
    inventoryAction: AdminOrderOverrideInventoryAction;
    overrideReason: string;
}

function buildInitialState(order: OrderDto): OverrideFormState {
    return {
        address: order.address,
        country: order.country || 'Vietnam',
        postalCode: order.postalCode || '',
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        cancelReason: order.cancelReason ?? '',
        vnpayTransactionId: order.vnpayTransactionId || '',
        shippingFeeUsd: order.shippingFeeUsd ?? '0.00',
        totalAmount: order.totalAmount,
        inventoryAction: 'NONE',
        overrideReason: '',
    };
}

export function AdminOrderOverrideForm({
    order,
    isPending,
    onSubmitOverride,
}: {
    order: OrderDto;
    isPending: boolean;
    onSubmitOverride: (orderId: number, payload: AdminOrderOverridePayload) => Promise<void> | void;
}) {
    const [expanded, setExpanded] = useState(false);
    const [form, setForm] = useState<OverrideFormState>(() => buildInitialState(order));
    const [validationError, setValidationError] = useState<string | null>(null);
    const [confirmSummary, setConfirmSummary] = useState<string[]>([]);
    const confirmDialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const reasonErrorId = useId();

    useEffect(() => {
        setForm(buildInitialState(order));
        setValidationError(null);
    }, [order]);

    const computeChanges = (): { payload: AdminOrderOverridePayload; summary: string[] } => {
        const changes: string[] = [];
        const payload: AdminOrderOverridePayload = {
            overrideReason: form.overrideReason.trim(),
            inventoryAction: form.inventoryAction,
        };

        if (form.address.trim() !== order.address) {
            payload.address = form.address.trim();
            changes.push(`Địa chỉ: "${order.address}" → "${payload.address}"`);
        }
        if (form.country.trim() !== (order.country || 'Vietnam')) {
            payload.country = form.country.trim();
            changes.push(`Quốc gia: "${order.country || 'Vietnam'}" → "${payload.country}"`);
        }
        if (form.postalCode.trim() !== (order.postalCode || '')) {
            payload.postalCode = form.postalCode.trim();
            changes.push(`Mã bưu chính: "${order.postalCode || '-'}" → "${payload.postalCode}"`);
        }
        if (form.orderStatus !== order.orderStatus) {
            payload.orderStatus = form.orderStatus;
            changes.push(`Trạng thái đơn: ${order.orderStatus} → ${form.orderStatus}`);
        }
        if (form.paymentStatus !== order.paymentStatus) {
            payload.paymentStatus = form.paymentStatus;
            changes.push(`Trạng thái thanh toán: ${order.paymentStatus} → ${form.paymentStatus}`);
        }
        if (form.orderStatus === OrderStatus.CANCELLED && form.cancelReason) {
            if (form.cancelReason !== order.cancelReason) {
                payload.cancelReason = form.cancelReason;
                changes.push(`Lý do hủy: ${form.cancelReason}`);
            }
        }
        const trimmedTxn = form.vnpayTransactionId.trim();
        if (trimmedTxn !== (order.vnpayTransactionId || '')) {
            payload.vnpayTransactionId = trimmedTxn || null;
            changes.push(
                `Mã giao dịch cổng TT: "${order.vnpayTransactionId || '-'}" → "${trimmedTxn || 'Trống'}"`,
            );
        }
        if (form.shippingFeeUsd.trim() !== (order.shippingFeeUsd ?? '0.00')) {
            payload.shippingFeeUsd = form.shippingFeeUsd.trim();
            changes.push(
                `Phí ship: ${formatUsdPrice(order.shippingFeeUsd ?? '0.00')} → ${formatUsdPrice(payload.shippingFeeUsd)}`,
            );
        }
        if (form.totalAmount.trim() !== order.totalAmount) {
            payload.totalAmount = form.totalAmount.trim();
            changes.push(
                `Tổng tiền: ${formatUsdPrice(order.totalAmount)} → ${formatUsdPrice(payload.totalAmount)}`,
            );
        }
        if (form.inventoryAction !== 'NONE') {
            changes.push(
                `Đồng bộ kho: ${
                    form.inventoryAction === 'RELEASE'
                        ? 'Hoàn kho (RELEASE)'
                        : 'Trừ lại tồn kho (RESERVE)'
                }`,
            );
        }

        return { payload, summary: changes };
    };

    const handleRequestSave = (e: React.FormEvent) => {
        e.preventDefault();
        setValidationError(null);

        if (form.address.trim().length < 3) {
            setValidationError('Địa chỉ giao hàng phải có tối thiểu 3 ký tự.');
            return;
        }
        if (!/^\d+(\.\d{1,2})?$/.test(form.shippingFeeUsd.trim())) {
            setValidationError('Phí vận chuyển USD không hợp lệ (ví dụ: 0.00 hoặc 15.00).');
            return;
        }
        if (!/^\d+(\.\d{1,2})?$/.test(form.totalAmount.trim())) {
            setValidationError('Tổng tiền USD không hợp lệ (ví dụ: 190.00).');
            return;
        }
        if (form.overrideReason.trim().length < 5) {
            setValidationError(
                'Vui lòng nhập lý do xử lý ngoại lệ tối thiểu 5 ký tự để ghi Audit Log.',
            );
            return;
        }

        const { summary } = computeChanges();
        if (summary.length === 0) {
            setValidationError('Chưa có trường thông tin nào thay đổi so với dữ liệu hiện tại.');
            return;
        }

        setConfirmSummary(summary);
        confirmDialogRef.current?.showModal();
    };

    const handleRecalcTotal = () => {
        const sub = Number(order.subtotalAmount ?? order.totalAmount);
        const ship = Number(form.shippingFeeUsd || '0');
        if (Number.isFinite(sub) && Number.isFinite(ship) && ship >= 0) {
            setForm((prev) => ({ ...prev, totalAmount: (sub + ship).toFixed(2) }));
        }
    };

    const handleConfirmExecute = () => {
        const { payload } = computeChanges();
        confirmDialogRef.current?.close();
        void onSubmitOverride(order.id, payload);
    };

    return (
        <>
            <dialog
                ref={confirmDialogRef}
                className="admin-confirm-dialog"
                aria-labelledby={titleId}
            >
                <div className="p-4">
                    <h1 id={titleId} className="h5 mb-2 text-danger">
                        Xác nhận can thiệp ngoại lệ đơn {order.orderCode}
                    </h1>
                    <p className="mb-2 small text-muted">
                        Thao tác này dùng quyền <strong>ADMIN</strong> để ghi đè trực tiếp dữ liệu
                        đơn hàng và sẽ được lưu toàn bộ vết trước/sau vào Audit Log.
                    </p>
                    <ul className="small pl-3 mb-2">
                        {confirmSummary.map((line) => (
                            <li key={line}>{line}</li>
                        ))}
                    </ul>
                    <div className="alert alert-warning py-2 px-3 small mb-3">
                        <strong>Lý do ghi nhận:</strong> {form.overrideReason.trim()}
                    </div>
                    <div className="d-flex justify-content-end">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm mr-2"
                            autoFocus
                            onClick={() => confirmDialogRef.current?.close()}
                        >
                            Hủy
                        </button>
                        <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={isPending}
                            onClick={handleConfirmExecute}
                        >
                            Xác nhận lưu ghi đè
                        </button>
                    </div>
                </div>
            </dialog>

            <div className="card border border-warning mb-3">
                <div className="card-header bg-light d-flex flex-wrap justify-content-between align-items-center py-2">
                    <div>
                        <span className="badge badge-danger mr-2">ADMIN ONLY</span>
                        <strong className="font-14">
                            Can thiệp ngoại lệ trực tiếp trên đơn hàng
                        </strong>
                        <span className="text-muted small ml-2">
                            (Sửa địa chỉ, ép trạng thái đơn/thanh toán, đối soát mã GD, đồng bộ kho)
                        </span>
                    </div>
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-danger mt-1 mt-md-0"
                        aria-expanded={expanded}
                        onClick={() => setExpanded((prev) => !prev)}
                    >
                        <i
                            className={`fas ${expanded ? 'fa-chevron-up' : 'fa-tools'} mr-1`}
                            aria-hidden="true"
                        ></i>
                        {expanded ? 'Thu gọn form ngoại lệ' : 'Mở form chỉnh sửa ngoại lệ'}
                    </button>
                </div>

                {expanded && (
                    <div className="card-body">
                        <form onSubmit={handleRequestSave} noValidate>
                            <div className="form-row">
                                <div className="form-group col-md-6">
                                    <label htmlFor="override-address">Địa chỉ giao hàng</label>
                                    <input
                                        id="override-address"
                                        name="address"
                                        type="text"
                                        className="form-control form-control-sm"
                                        value={form.address}
                                        onChange={(e) => {
                                            setValidationError(null);
                                            setForm((p) => ({ ...p, address: e.target.value }));
                                        }}
                                        required
                                    />
                                </div>
                                <div className="form-group col-md-3">
                                    <label htmlFor="override-country">Quốc gia</label>
                                    <input
                                        id="override-country"
                                        name="country"
                                        type="text"
                                        className="form-control form-control-sm"
                                        value={form.country}
                                        onChange={(e) =>
                                            setForm((p) => ({ ...p, country: e.target.value }))
                                        }
                                    />
                                </div>
                                <div className="form-group col-md-3">
                                    <label htmlFor="override-postal">Mã bưu chính</label>
                                    <input
                                        id="override-postal"
                                        name="postalCode"
                                        type="text"
                                        className="form-control form-control-sm"
                                        value={form.postalCode}
                                        onChange={(e) =>
                                            setForm((p) => ({ ...p, postalCode: e.target.value }))
                                        }
                                    />
                                </div>
                            </div>

                            <div className="form-row">
                                <div className="form-group col-md-4">
                                    <label htmlFor="override-order-status">
                                        Trạng thái đơn hàng (OrderStatus)
                                    </label>
                                    <select
                                        id="override-order-status"
                                        name="orderStatus"
                                        className="form-control form-control-sm"
                                        value={form.orderStatus}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                orderStatus: e.target.value as OrderStatus,
                                            }))
                                        }
                                    >
                                        {Object.values(OrderStatus).map((st) => (
                                            <option key={st} value={st}>
                                                {st}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="form-group col-md-4">
                                    <label htmlFor="override-payment-status">
                                        Trạng thái thanh toán (PaymentStatus)
                                    </label>
                                    <select
                                        id="override-payment-status"
                                        name="paymentStatus"
                                        className="form-control form-control-sm"
                                        value={form.paymentStatus}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                paymentStatus: e.target.value as PaymentStatus,
                                            }))
                                        }
                                    >
                                        {Object.values(PaymentStatus).map((st) => (
                                            <option key={st} value={st}>
                                                {st}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="form-group col-md-4">
                                    <label htmlFor="override-cancel-reason">
                                        Lý do hủy (khi CANCELLED)
                                    </label>
                                    <select
                                        id="override-cancel-reason"
                                        name="cancelReason"
                                        className="form-control form-control-sm"
                                        value={form.cancelReason}
                                        disabled={form.orderStatus !== OrderStatus.CANCELLED}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                cancelReason: e.target.value as
                                                    OrderCancelReason | '',
                                            }))
                                        }
                                    >
                                        <option value="">Mặc định (STAFF_CANCELLED)</option>
                                        {Object.values(OrderCancelReason).map((cr) => (
                                            <option key={cr} value={cr}>
                                                {cr}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            </div>

                            <div className="form-row">
                                <div className="form-group col-md-4">
                                    <label htmlFor="override-vnpay-txn">
                                        Mã giao dịch cổng TT / Đối soát
                                    </label>
                                    <input
                                        id="override-vnpay-txn"
                                        name="vnpayTransactionId"
                                        type="text"
                                        className="form-control form-control-sm"
                                        placeholder="VD: VNPAY-14298810 hoặc CK-MANUAL"
                                        value={form.vnpayTransactionId}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                vnpayTransactionId: e.target.value,
                                            }))
                                        }
                                    />
                                </div>

                                <div className="form-group col-md-2">
                                    <label htmlFor="override-shipping">Phí ship ($)</label>
                                    <input
                                        id="override-shipping"
                                        name="shippingFeeUsd"
                                        type="text"
                                        inputMode="decimal"
                                        className="form-control form-control-sm"
                                        value={form.shippingFeeUsd}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                shippingFeeUsd: e.target.value,
                                            }))
                                        }
                                    />
                                </div>

                                <div className="form-group col-md-3">
                                    <label htmlFor="override-total">
                                        Tổng tiền ($){' '}
                                        <button
                                            type="button"
                                            className="btn btn-link btn-sm p-0 ml-1"
                                            onClick={handleRecalcTotal}
                                        >
                                            Tính lại
                                        </button>
                                    </label>
                                    <input
                                        id="override-total"
                                        name="totalAmount"
                                        type="text"
                                        inputMode="decimal"
                                        className="form-control form-control-sm"
                                        value={form.totalAmount}
                                        onChange={(e) =>
                                            setForm((p) => ({ ...p, totalAmount: e.target.value }))
                                        }
                                    />
                                </div>

                                <div className="form-group col-md-3">
                                    <label htmlFor="override-inventory">Đồng bộ tồn kho</label>
                                    <select
                                        id="override-inventory"
                                        name="inventoryAction"
                                        className="form-control form-control-sm"
                                        value={form.inventoryAction}
                                        onChange={(e) =>
                                            setForm((p) => ({
                                                ...p,
                                                inventoryAction: e.target
                                                    .value as AdminOrderOverrideInventoryAction,
                                            }))
                                        }
                                    >
                                        <option value="NONE">Giữ nguyên tồn kho</option>
                                        <option value="RELEASE">
                                            Hoàn kho (RELEASE nếu chưa nhả)
                                        </option>
                                        <option value="RESERVE">
                                            Trừ kho lại (RESERVE nếu đã nhả)
                                        </option>
                                    </select>
                                </div>
                            </div>

                            <div className="form-group mb-2">
                                <label htmlFor="override-reason">
                                    Lý do xử lý ngoại lệ <span className="text-danger">*</span>
                                </label>
                                <textarea
                                    id="override-reason"
                                    name="overrideReason"
                                    rows={2}
                                    className="form-control form-control-sm"
                                    placeholder="Mô tả cụ thể sự cố cần ADMIN can thiệp (tối thiểu 5 ký tự)..."
                                    value={form.overrideReason}
                                    aria-invalid={Boolean(validationError)}
                                    aria-describedby={validationError ? reasonErrorId : undefined}
                                    onChange={(e) => {
                                        setValidationError(null);
                                        setForm((p) => ({ ...p, overrideReason: e.target.value }));
                                    }}
                                    required
                                />
                            </div>

                            {validationError && (
                                <div
                                    id={reasonErrorId}
                                    role="alert"
                                    className="alert alert-danger py-2 px-3 small mb-2"
                                >
                                    {validationError}
                                </div>
                            )}

                            <div className="d-flex justify-content-end">
                                <button
                                    type="button"
                                    className="btn btn-sm btn-secondary mr-2"
                                    onClick={() => {
                                        setForm(buildInitialState(order));
                                        setValidationError(null);
                                    }}
                                >
                                    Khôi phục giá trị gốc
                                </button>
                                <button
                                    type="submit"
                                    className="btn btn-sm btn-danger"
                                    disabled={isPending}
                                >
                                    <i className="fas fa-shield-alt mr-1" aria-hidden="true"></i>
                                    {isPending ? 'Đang lưu...' : 'Lưu can thiệp ngoại lệ'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </>
    );
}
