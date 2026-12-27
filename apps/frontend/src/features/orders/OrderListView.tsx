'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { OrderDto, OrderStatus } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { TableRowsSkeleton } from '../../components/shared/StorefrontSkeletons';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { shoppingApi } from '../../services/shopping.service';
import { useAuthSession } from '../auth/useAuth';
import { useCartActions } from '../cart/useCart';

type OrderFilterTab = 'ALL' | 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

function formatDdMmYyyy(isoDate: string): string {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

export function OrderListView() {
    const router = useRouter();
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);
    const { addBatchToCart } = useCartActions();

    const [statusTab, setStatusTab] = useState<OrderFilterTab>('ALL');
    const [searchText, setSearchText] = useState('');
    const [reorderingId, setReorderingId] = useState<number | null>(null);

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace(buildLoginUrlWithReturn('/order/list'));
        }
    }, [sessionLoading, isAuthenticated, router]);

    const {
        data: orders = [],
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: QUERY_KEYS.myOrders,
        queryFn: () => shoppingApi.getMyOrders(),
        enabled: isAuthenticated,
    });

    const filteredOrders = useMemo(() => {
        const q = searchText.trim().toLowerCase();
        return orders.filter((o) => {
            if (statusTab === 'PENDING' && o.orderStatus !== OrderStatus.PENDING) return false;
            if (
                statusTab === 'ACTIVE' &&
                o.orderStatus !== OrderStatus.CONFIRMED &&
                o.orderStatus !== OrderStatus.PROCESSING
            ) {
                return false;
            }
            if (statusTab === 'COMPLETED' && o.orderStatus !== OrderStatus.COMPLETED) return false;
            if (statusTab === 'CANCELLED' && o.orderStatus !== OrderStatus.CANCELLED) return false;

            if (!q) return true;
            return (
                o.orderCode.toLowerCase().includes(q) ||
                String(o.id).includes(q) ||
                o.address.toLowerCase().includes(q) ||
                (o.trackingCode ?? '').toLowerCase().includes(q)
            );
        });
    }, [orders, statusTab, searchText]);

    const handleReorder = async (order: OrderDto) => {
        const validItems = order.items
            .filter((it) => it.productId !== null)
            .map((it) => ({ productId: it.productId!, quantity: it.quantity }));
        if (validItems.length === 0) return;
        setReorderingId(order.id);
        try {
            await addBatchToCart(validItems, '/cart/view');
        } finally {
            setReorderingId(null);
        }
    };

    return (
        <>
            <PageHeaderBanner title="Your Orders" breadcrumbCurrent="Your Orders" />

            <div className="container my-3">
                <section className="product-area shopping-cart-area">
                    <div className="row my-3">
                        <div className="col-12">
                            <div className="d-flex flex-wrap justify-content-between align-items-center bg-success text-white p-3 gap-2">
                                <span>MY PURCHASES AND ORDERS ({orders.length})</span>
                                <Link
                                    href="/account?tab=addresses"
                                    className="btn btn-sm btn-light"
                                >
                                    <i className="fa fa-map-marker me-1" aria-hidden="true"></i> Sổ
                                    địa chỉ
                                </Link>
                            </div>

                            <div className="border-start border-end p-3 bg-light d-flex flex-wrap justify-content-between align-items-center gap-2">
                                <div
                                    className="btn-group btn-group-sm"
                                    role="group"
                                    aria-label="Lọc trạng thái đơn hàng"
                                >
                                    {(
                                        [
                                            ['ALL', 'Tất cả'],
                                            ['PENDING', 'Chờ thanh toán'],
                                            ['ACTIVE', 'Đang xử lý'],
                                            ['COMPLETED', 'Hoàn tất'],
                                            ['CANCELLED', 'Đã hủy'],
                                        ] as const
                                    ).map(([key, label]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            className={`btn ${statusTab === key ? 'btn-dark' : 'btn-outline-secondary'}`}
                                            onClick={() => setStatusTab(key)}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>

                                <search>
                                    <label htmlFor="my-orders-search" className="visually-hidden">
                                        Tìm đơn hàng theo mã đơn, địa chỉ hoặc mã vận đơn
                                    </label>
                                    <input
                                        id="my-orders-search"
                                        type="search"
                                        className="form-control form-control-sm"
                                        style={{ minWidth: 230 }}
                                        placeholder="Tìm mã đơn, mã vận đơn, địa chỉ..."
                                        value={searchText}
                                        onChange={(e) => setSearchText(e.target.value)}
                                    />
                                </search>
                            </div>

                            <div className="shopping-cart-wrap">
                                <div
                                    className="cart-table table-responsive"
                                    role="region"
                                    aria-label="Order History Table"
                                    tabIndex={0}
                                >
                                    <table className="table">
                                        <thead>
                                            <tr>
                                                <th className="text-center">No.</th>
                                                <th>Order Code</th>
                                                <th>Order Date</th>
                                                <th>Status</th>
                                                <th>Total Amount</th>
                                                <th>Shipping & Tracking</th>
                                                <th className="text-center">#</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sessionLoading || isLoading ? (
                                                <tr>
                                                    <td colSpan={7} className="p-3">
                                                        <TableRowsSkeleton rows={4} cols={6} />
                                                    </td>
                                                </tr>
                                            ) : isError ? (
                                                <tr>
                                                    <td colSpan={7} className="p-0">
                                                        <ListLoadErrorState
                                                            title="Không thể tải danh sách đơn hàng"
                                                            error={error}
                                                            fallbackMessage="Đã xảy ra lỗi khi tải lịch sử đơn hàng của bạn. Vui lòng thử lại."
                                                            onRetry={() => void refetch()}
                                                        />
                                                    </td>
                                                </tr>
                                            ) : filteredOrders.length === 0 ? (
                                                <tr>
                                                    <td
                                                        colSpan={7}
                                                        className="py-4 text-center text-muted"
                                                    >
                                                        {orders.length === 0
                                                            ? 'Bạn chưa có đơn hàng nào.'
                                                            : 'Không có đơn hàng nào khớp bộ lọc hiện tại.'}
                                                    </td>
                                                </tr>
                                            ) : (
                                                filteredOrders.map((order, idx) => {
                                                    const badgeClass =
                                                        order.paymentStatus === 'PAID'
                                                            ? 'badge bg-success'
                                                            : order.paymentStatus === 'PENDING' ||
                                                                order.paymentStatus ===
                                                                    'REFUND_PENDING'
                                                              ? 'badge bg-warning text-dark'
                                                              : order.paymentStatus === 'REFUNDED'
                                                                ? 'badge bg-secondary'
                                                                : 'badge bg-danger';
                                                    return (
                                                        <tr key={order.id}>
                                                            <td className="align-middle">
                                                                {idx + 1}
                                                            </td>
                                                            <td className="align-middle fw-bold">
                                                                <div>{order.orderCode}</div>
                                                                <small className="text-muted">
                                                                    #{order.id}
                                                                </small>
                                                            </td>
                                                            <td className="align-middle">
                                                                {formatDdMmYyyy(order.createdAt)}
                                                            </td>
                                                            <td className="align-middle">
                                                                <div className="mb-1">
                                                                    <span className="badge bg-secondary">
                                                                        {order.orderStatus}
                                                                    </span>
                                                                </div>
                                                                <span className={badgeClass}>
                                                                    {order.paymentStatus}
                                                                </span>
                                                            </td>
                                                            <td className="align-middle">
                                                                {order.totalAmountVnd
                                                                    ? formatVndAmount(
                                                                          order.totalAmountVnd,
                                                                      )
                                                                    : formatUsdPrice(
                                                                          order.totalAmount,
                                                                      )}
                                                            </td>
                                                            <td className="align-middle text-start">
                                                                <div>{order.address}</div>
                                                                {order.trackingCode && (
                                                                    <small className="text-primary fw-bold">
                                                                        Vận đơn:{' '}
                                                                        {order.trackingCode}
                                                                    </small>
                                                                )}
                                                            </td>
                                                            <td className="align-middle">
                                                                <div className="d-inline-flex flex-wrap gap-1 justify-content-center">
                                                                    <Link
                                                                        href={`/order/detail/${order.id}`}
                                                                        className="btn btn-sm btn-outline-dark"
                                                                        title="View your Order Details"
                                                                        aria-label={`View Order #${order.id}`}
                                                                    >
                                                                        <i className="fa fa-eye"></i>
                                                                        {order.canContinuePayment ? (
                                                                            <span className="ms-1 badge bg-warning text-dark">
                                                                                Pay
                                                                            </span>
                                                                        ) : null}
                                                                    </Link>
                                                                    {order.items.some(
                                                                        (it) =>
                                                                            it.productId !== null,
                                                                    ) && (
                                                                        <button
                                                                            type="button"
                                                                            className="btn btn-sm btn-outline-primary"
                                                                            disabled={
                                                                                reorderingId ===
                                                                                order.id
                                                                            }
                                                                            onClick={() =>
                                                                                void handleReorder(
                                                                                    order,
                                                                                )
                                                                            }
                                                                        >
                                                                            {reorderingId ===
                                                                            order.id
                                                                                ? '...'
                                                                                : 'Mua lại'}
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </td>
                                                        </tr>
                                                    );
                                                })
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </>
    );
}
