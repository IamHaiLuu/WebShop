'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { OrderStatus, PaymentProviderCode, PaymentStatus } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { ApiClientError } from '../../lib/api-client';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { shoppingApi } from '../../services/shopping.service';
import { useToastStore } from '../../stores/toast.store';
import { useAuthSession } from '../auth/useAuth';
import { useCartActions } from '../cart/useCart';

const ORDER_STEPS: Array<{ status: OrderStatus; label: string }> = [
    { status: OrderStatus.PENDING, label: 'Đặt hàng' },
    { status: OrderStatus.CONFIRMED, label: 'Đã xác nhận' },
    { status: OrderStatus.PROCESSING, label: 'Đang chuẩn bị / Giao' },
    { status: OrderStatus.COMPLETED, label: 'Hoàn tất' },
];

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

export function OrderDetailView({ orderId }: { orderId: string }) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const placedViaCod = searchParams?.get('placed') === 'cod';
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);
    const { addBatchToCart } = useCartActions();

    const [isContinuingPayment, setIsContinuingPayment] = useState(false);
    const [reordering, setReordering] = useState(false);
    const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
    const cancelDialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace(buildLoginUrlWithReturn(`/order/detail/${orderId}`));
        }
    }, [sessionLoading, isAuthenticated, router, orderId]);

    useEffect(() => {
        const dialog = cancelDialogRef.current;
        if (!dialog) return;
        if (cancelDialogOpen && !dialog.open) {
            dialog.showModal();
        } else if (!cancelDialogOpen && dialog.open) {
            dialog.close();
        }
    }, [cancelDialogOpen]);

    const {
        data: order,
        isLoading,
        error,
        refetch,
    } = useQuery({
        queryKey: ['shopping', 'order-detail', orderId],
        queryFn: () => shoppingApi.getOrderDetail(orderId),
        enabled: isAuthenticated,
        retry: false,
    });

    const cancelMutation = useMutation({
        mutationFn: (id: number) => shoppingApi.cancelMyPendingOrder(id),
        onSuccess: (updated) => {
            queryClient.setQueryData(['shopping', 'order-detail', orderId], updated);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myOrders });
            showToast(
                'success',
                `Đã hủy đơn hàng ${updated.orderCode} và giải phóng giữ tồn kho thành công.`,
            );
            setCancelDialogOpen(false);
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể hủy đơn hàng này.',
            );
            setCancelDialogOpen(false);
        },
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

    const isCodOrder =
        order.paymentMethod === PaymentProviderCode.COD ||
        order.payments?.[0]?.provider === PaymentProviderCode.COD;

    const canPayNow =
        !isCodOrder &&
        (Boolean(order.canContinuePayment) ||
            (order.orderStatus === OrderStatus.PENDING &&
                order.paymentStatus === PaymentStatus.PENDING &&
                Boolean(
                    order.reservationExpiresAt &&
                    new Date(order.reservationExpiresAt).getTime() > Date.now(),
                )));

    const canSelfCancel =
        (order.orderStatus === OrderStatus.PENDING &&
            order.paymentStatus === PaymentStatus.PENDING) ||
        (isCodOrder &&
            order.orderStatus === OrderStatus.CONFIRMED &&
            order.paymentStatus === PaymentStatus.PENDING);

    const totalDisplay = order.totalAmountVnd
        ? `${formatVndAmount(order.totalAmountVnd)} (${formatUsdPrice(order.totalAmount)})`
        : formatUsdPrice(order.totalAmount);

    const primaryPayment = order.payments?.[0];
    const currentStepIdx = ORDER_STEPS.findIndex((s) => s.status === order.orderStatus);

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

    const handleCopyTracking = async () => {
        if (!order.trackingCode) return;
        try {
            await navigator.clipboard.writeText(order.trackingCode);
            showToast('success', `Đã sao chép mã vận đơn: ${order.trackingCode}`);
        } catch {
            showToast('info', `Mã vận đơn của bạn: ${order.trackingCode}`);
        }
    };

    const handleReorder = async () => {
        const validItems = order.items
            .filter((it) => it.productId !== null)
            .map((it) => ({ productId: it.productId!, quantity: it.quantity }));
        if (validItems.length === 0) return;
        setReordering(true);
        try {
            await addBatchToCart(validItems, '/cart/view');
        } finally {
            setReordering(false);
        }
    };

    return (
        <>
            <style>{`
                dialog.order-cancel-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 460px;
                    width: calc(100% - 32px);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
                }
                dialog.order-cancel-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.order-cancel-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.45);
                }
            `}</style>

            <dialog
                ref={cancelDialogRef}
                className="order-cancel-dialog"
                aria-labelledby="cancel-my-order-title"
                onClose={() => setCancelDialogOpen(false)}
            >
                <div className="p-4">
                    <h1 id="cancel-my-order-title" className="h5 mb-2">
                        Xác nhận hủy đơn {order.orderCode}?
                    </h1>
                    <p className="text-muted small mb-4">
                        Đơn hàng chưa thanh toán sẽ được hủy ngay và toàn bộ sản phẩm giữ tồn kho sẽ
                        được hoàn lại. Hành động này không thể hoàn tác.
                    </p>
                    <form
                        method="dialog"
                        className="d-flex justify-content-end gap-2"
                        onSubmit={() => setCancelDialogOpen(false)}
                    >
                        <button
                            type="submit"
                            value="cancel"
                            className="btn btn-outline-secondary btn-sm"
                            autoFocus
                        >
                            Giữ đơn hàng
                        </button>
                        <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={cancelMutation.isPending}
                            onClick={() => cancelMutation.mutate(order.id)}
                        >
                            {cancelMutation.isPending ? 'Đang hủy...' : 'Xác nhận hủy đơn'}
                        </button>
                    </form>
                </div>
            </dialog>

            <PageHeaderBanner title="Order Information" breadcrumbCurrent="Your Order" />

            <div className="container my-3">
                {placedViaCod && (
                    <div className="alert alert-success mb-3" role="status">
                        <strong>Đặt hàng COD thành công!</strong> Đơn hàng{' '}
                        <strong>{order.orderCode}</strong> đã được xác nhận. Bạn sẽ thanh toán trực
                        tiếp khi nhận hàng.
                    </div>
                )}

                {/* Visual Order Progress Bar */}
                {order.orderStatus === OrderStatus.CANCELLED ? (
                    <div className="alert alert-danger mb-3" role="status">
                        <strong>Đơn hàng đã hủy</strong>
                        {order.cancelReason ? ` · Lý do: ${order.cancelReason}` : ''}
                    </div>
                ) : (
                    <nav
                        aria-label="Tiến trình đơn hàng"
                        className="border rounded p-3 mb-3 bg-light"
                    >
                        <ol className="row list-unstyled mb-0 text-center g-2">
                            {ORDER_STEPS.map((step, idx) => {
                                const done = currentStepIdx >= idx;
                                const isCurrent = currentStepIdx === idx;
                                return (
                                    <li
                                        key={step.status}
                                        className="col-6 col-md-3"
                                        aria-current={isCurrent ? 'step' : undefined}
                                    >
                                        <div
                                            className={`p-2 rounded border ${
                                                isCurrent
                                                    ? 'bg-success text-white border-success fw-bold'
                                                    : done
                                                      ? 'bg-white border-success text-success fw-bold'
                                                      : 'bg-white text-muted'
                                            }`}
                                        >
                                            <div className="small">Bước {idx + 1}</div>
                                            <div>{step.label}</div>
                                        </div>
                                    </li>
                                );
                            })}
                        </ol>
                    </nav>
                )}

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
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Phương thức thanh toán:</label>
                                <input
                                    value={
                                        isCodOrder
                                            ? 'COD (Thanh toán khi nhận hàng)'
                                            : (order.paymentMethod ??
                                              primaryPayment?.provider ??
                                              'VNPAY')
                                    }
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            {order.couponCode && (
                                <div className="form-group col-sm-4 mb-2">
                                    <label className="form-label">Mã giảm giá đã dùng:</label>
                                    <input
                                        value={`${order.couponCode} (−${formatUsdPrice(order.discountAmount ?? '0.00')})`}
                                        className="form-control text-success fw-semibold"
                                        readOnly
                                    />
                                </div>
                            )}
                            {order.customerNote && (
                                <div className="form-group col-sm-12 mb-2">
                                    <label className="form-label">Ghi chú giao hàng:</label>
                                    <input
                                        value={order.customerNote}
                                        className="form-control"
                                        readOnly
                                    />
                                </div>
                            )}
                            <div className="form-group col-sm-8 mb-3">
                                <label className="form-label">Shipping Address:</label>
                                <input
                                    value={`${order.address}${order.country ? `, ${order.country}` : ''}`}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            <div className="form-group col-sm-4 mb-3">
                                <label className="form-label">Mã vận đơn giao hàng:</label>
                                <div className="input-group">
                                    <input
                                        value={order.trackingCode || 'Đang cập nhật'}
                                        className="form-control"
                                        readOnly
                                    />
                                    {order.trackingCode && (
                                        <button
                                            type="button"
                                            className="btn btn-outline-secondary"
                                            aria-label="Sao chép mã vận đơn"
                                            onClick={() => void handleCopyTracking()}
                                        >
                                            <i className="fa fa-copy" aria-hidden="true"></i>
                                        </button>
                                    )}
                                </div>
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
                            <div className="bg-success text-white p-3">ORDER ITEMS</div>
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
                                                        {detail.productId ? (
                                                            <Link
                                                                href={`/product/detail/${detail.productId}`}
                                                            >
                                                                {detail.productNameSnapshot}
                                                            </Link>
                                                        ) : (
                                                            detail.productNameSnapshot
                                                        )}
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
                    <button
                        type="button"
                        className="btn btn-outline-secondary px-3 py-2"
                        onClick={() => window.print()}
                    >
                        <i className="fa fa-print me-1" aria-hidden="true"></i> In hóa đơn
                    </button>
                    {order.items.some((it) => it.productId !== null) && (
                        <button
                            type="button"
                            className="btn btn-outline-primary px-3 py-2"
                            disabled={reordering}
                            onClick={() => void handleReorder()}
                        >
                            {reordering ? 'Đang thêm vào giỏ...' : 'Mua lại đơn này'}
                        </button>
                    )}
                    {canSelfCancel && (
                        <button
                            type="button"
                            className="btn btn-outline-danger px-3 py-2"
                            disabled={cancelMutation.isPending}
                            onClick={() => setCancelDialogOpen(true)}
                        >
                            Hủy đơn chưa thanh toán
                        </button>
                    )}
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
