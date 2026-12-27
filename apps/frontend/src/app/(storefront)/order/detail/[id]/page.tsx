'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { OrderStatus, PaymentStatus } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../../../../components/shared/PageHeaderBanner';
import { useAuthSession } from '../../../../../hooks/use-shop-queries';
import { shoppingApi } from '../../../../../services/shopping.service';
import { ApiClientError } from '../../../../../lib/api-client';
import { useToastStore } from '../../../../../stores/toast.store';

function formatDateTimeVi(iso?: string | null): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${mm} ngày ${dd}/${mo}/${d.getFullYear()}`;
}

function formatPaymentStatusDisplay(status: PaymentStatus): string {
    switch (status) {
        case PaymentStatus.PAID:
            return 'PAID (Đã thanh toán)';
        case PaymentStatus.PENDING:
            return 'PENDING (Chờ thanh toán)';
        case PaymentStatus.REFUND_PENDING:
            return 'REFUND_PENDING (Chờ VNPay xác nhận hoàn tiền)';
        case PaymentStatus.REFUNDED:
            return 'REFUNDED (Đã hoàn tiền)';
        case PaymentStatus.FAILED:
            return 'FAILED (Thanh toán thất bại)';
        case PaymentStatus.CANCELLED:
            return 'CANCELLED (Đã hủy)';
        default:
            return status;
    }
}

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);
    const [isContinuingPayment, setIsContinuingPayment] = useState(false);

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace('/auth/login/form');
        }
    }, [sessionLoading, isAuthenticated, router]);

    const {
        data: order,
        isLoading,
        error,
        refetch,
    } = useQuery({
        queryKey: ['shopping', 'order-detail', id],
        queryFn: () => shoppingApi.getOrderDetail(id),
        enabled: isAuthenticated,
        retry: false,
    });

    if (sessionLoading || isLoading) {
        return (
            <>
                <PageHeaderBanner title="Order Information" breadcrumbCurrent="Your Order" />
                <div className="container py-5 text-center">Đang tải chi tiết đơn hàng...</div>
            </>
        );
    }

    if (error || !order) {
        const errMsg =
            error instanceof ApiClientError
                ? error.message
                : 'Không tìm thấy đơn hàng hoặc bạn không có quyền truy cập.';
        return (
            <>
                <PageHeaderBanner title="Order Information" breadcrumbCurrent="Your Order" />
                <div className="container py-5 text-center">
                    <div className="alert alert-danger d-inline-block px-4">{errMsg}</div>
                    <div className="mt-3">
                        <Link href="/order/list" className="btn-theme px-4 py-2">
                            Back to Your order
                        </Link>
                    </div>
                </div>
            </>
        );
    }

    const canPayNow =
        Boolean(order.canContinuePayment) ||
        (order.orderStatus === OrderStatus.PENDING &&
            order.paymentStatus === PaymentStatus.PENDING &&
            Boolean(
                order.reservationExpiresAt &&
                new Date(order.reservationExpiresAt).getTime() > Date.now(),
            ));

    const totalDisplay = order.totalAmountVnd
        ? `${formatVndAmount(order.totalAmountVnd)} (${formatUsdPrice(order.totalAmount)})`
        : formatUsdPrice(order.totalAmount);

    const primaryPayment = order.payments?.[0];

    const handleContinuePayment = async () => {
        if (isContinuingPayment) return;
        setIsContinuingPayment(true);
        try {
            const res = await shoppingApi.continueOrderPayment(order.id);
            if (res.paymentUrl.startsWith('http')) {
                window.location.href = res.paymentUrl;
            } else {
                router.push(res.paymentUrl);
            }
        } catch (err) {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Không thể khởi tạo lại liên kết thanh toán.';
            showToast('error', msg);
            void refetch();
        } finally {
            setIsContinuingPayment(false);
        }
    };

    return (
        <>
            <PageHeaderBanner title="Order Information" breadcrumbCurrent="Your Order" />

            <div className="container my-3">
                {canPayNow && (
                    <div
                        className="alert alert-warning d-flex flex-wrap justify-content-between align-items-center mb-3"
                        role="status"
                    >
                        <div className="me-3">
                            <strong>Đơn hàng đang chờ hoàn tất thanh toán</strong> — Tổng số tiền:{' '}
                            <strong>
                                {order.totalAmountVnd
                                    ? formatVndAmount(order.totalAmountVnd)
                                    : formatUsdPrice(order.totalAmount)}
                            </strong>
                            {order.reservationExpiresAt ? (
                                <span className="ms-2">
                                    (Còn hiệu lực giữ hàng đến{' '}
                                    <strong>{formatDateTimeVi(order.reservationExpiresAt)}</strong>)
                                </span>
                            ) : null}
                        </div>
                        <button
                            type="button"
                            className="btn btn-dark btn-sm mt-2 mt-sm-0"
                            disabled={isContinuingPayment}
                            onClick={() => void handleContinuePayment()}
                        >
                            {isContinuingPayment
                                ? 'Đang chuyển cổng thanh toán...'
                                : `Tiếp tục thanh toán VNPay${order.totalAmountVnd ? ` (${formatVndAmount(order.totalAmountVnd)})` : ''}`}
                        </button>
                    </div>
                )}

                <div className="account-form-wrap" style={{ padding: 0, boxShadow: 'none' }}>
                    <div className="login-form">
                        <div className="bg-success text-white p-3">ORDER INFOMATION</div>
                        <div className="row mt-2 mx-2">
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Order Number:</label>
                                <input
                                    value={`${order.id} (${order.orderCode})`}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Purchase:</label>
                                <input value={order.username} className="form-control" readOnly />
                            </div>
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Purchased Date:</label>
                                <input value={order.createDate} className="form-control" readOnly />
                            </div>
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Order Status:</label>
                                <input
                                    value={order.orderStatus}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Payment Status:</label>
                                <input
                                    value={formatPaymentStatusDisplay(order.paymentStatus)}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Total Amount (incl. Shipping):</label>
                                <input value={totalDisplay} className="form-control" readOnly />
                            </div>
                            <div className="form-group col-sm-8 mb-3">
                                <label className="form-label">Shipping Address:</label>
                                <input
                                    value={`${order.address}${order.country ? `, ${order.country}` : ''}`}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            {order.vnpayTransactionId && (
                                <div className="form-group col-sm-4 mb-3">
                                    <label className="form-label">VNPay Transaction ID:</label>
                                    <input
                                        value={order.vnpayTransactionId}
                                        className="form-control"
                                        readOnly
                                    />
                                </div>
                            )}
                            {primaryPayment?.refundRequestId && (
                                <div className="form-group col-sm-6 mb-3">
                                    <label className="form-label">
                                        Refund Reconciliation Request ID:
                                    </label>
                                    <input
                                        value={primaryPayment.refundRequestId}
                                        className="form-control"
                                        readOnly
                                    />
                                </div>
                            )}
                            {primaryPayment?.refundTransactionId && (
                                <div className="form-group col-sm-6 mb-3">
                                    <label className="form-label">
                                        Confirmed Refund Transaction ID:
                                    </label>
                                    <input
                                        value={primaryPayment.refundTransactionId}
                                        className="form-control"
                                        readOnly
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                <section className="product-area shopping-cart-area">
                    <div className="row my-3">
                        <div className="col-12">
                            <div className="bg-success text-white p-3">ORDER INFOMATION</div>
                            <div className="shopping-cart-wrap">
                                <div
                                    className="cart-table table-responsive"
                                    role="region"
                                    aria-label="Order Line Items"
                                    tabIndex={0}
                                >
                                    <table className="table">
                                        <thead>
                                            <tr>
                                                <th>ID</th>
                                                <th>Name</th>
                                                <th>Price</th>
                                                <th>Quantity</th>
                                                <th>Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {order.items.map((detail) => (
                                                <tr key={detail.id}>
                                                    <td className="align-middle price">
                                                        {detail.productId ?? '-'}
                                                    </td>
                                                    <td className="align-middle text-start">
                                                        {detail.productNameSnapshot}
                                                    </td>
                                                    <td className="align-middle price">
                                                        {formatUsdPrice(detail.unitPrice)}
                                                    </td>
                                                    <td className="align-middle">
                                                        {detail.quantity}
                                                    </td>
                                                    <td className="align-middle price">
                                                        {formatUsdPrice(detail.lineTotal)}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <div className="d-flex flex-wrap justify-content-end gap-2 mb-4">
                    {canPayNow && (
                        <button
                            type="button"
                            className="btn-theme px-4 py-2 border-0"
                            disabled={isContinuingPayment}
                            onClick={() => void handleContinuePayment()}
                        >
                            {isContinuingPayment
                                ? 'Đang chuyển cổng thanh toán...'
                                : 'Tiếp tục thanh toán'}
                        </button>
                    )}
                    <Link href="/order/list" className="btn-theme px-4 py-2">
                        Back to Your order
                    </Link>
                </div>
            </div>
        </>
    );
}
