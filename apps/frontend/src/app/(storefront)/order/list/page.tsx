'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../../../components/shared/PageHeaderBanner';
import { ListLoadErrorState } from '../../../../components/shared/ListLoadErrorState';
import { QUERY_KEYS, useAuthSession } from '../../../../hooks/use-shop-queries';
import { shoppingApi } from '../../../../services/shopping.service';

function formatDdMmYyyy(isoDate: string): string {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

export default function OrderListPage() {
    const router = useRouter();
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace('/auth/login/form');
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

    return (
        <>
            <PageHeaderBanner title="Your Orders" breadcrumbCurrent="Your Orders" />

            <div className="container my-3">
                <section className="product-area shopping-cart-area">
                    <div className="row my-3">
                        <div className="col-12">
                            <div className="bg-success text-white p-3">MY PURCHASES AND ORDERS</div>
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
                                                <th>Order No.</th>
                                                <th>Order Date</th>
                                                <th>Payment Status</th>
                                                <th>Total Amount</th>
                                                <th>Shipping Address</th>
                                                <th className="text-center">#</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {sessionLoading || isLoading ? (
                                                <tr>
                                                    <td colSpan={7} className="py-4 text-center">
                                                        Đang tải lịch sử đơn hàng...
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
                                            ) : orders.length === 0 ? (
                                                <tr>
                                                    <td
                                                        colSpan={7}
                                                        className="py-4 text-center text-muted"
                                                    >
                                                        Bạn chưa có đơn hàng nào.
                                                    </td>
                                                </tr>
                                            ) : (
                                                orders.map((order, idx) => {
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
                                                            <td className="align-middle">
                                                                {order.id}
                                                            </td>
                                                            <td className="align-middle">
                                                                {formatDdMmYyyy(order.createdAt)}
                                                            </td>
                                                            <td className="align-middle">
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
                                                                {order.address}
                                                            </td>
                                                            <td className="align-middle">
                                                                <Link
                                                                    href={`/order/detail/${order.id}`}
                                                                    className="btn btn-sm btn-default border-0"
                                                                    title="View your Order Details"
                                                                    aria-label={`View Order #${order.id}`}
                                                                >
                                                                    <i className="fa fa-eye"></i>
                                                                    {order.canContinuePayment ? (
                                                                        <span className="ms-1 badge bg-dark">
                                                                            Pay
                                                                        </span>
                                                                    ) : null}
                                                                </Link>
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
