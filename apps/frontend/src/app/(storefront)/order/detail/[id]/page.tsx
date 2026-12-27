'use client';

import React, { use, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../../../../components/shared/PageHeaderBanner';
import { useAuthSession } from '../../../../../hooks/use-shop-queries';
import { shoppingApi } from '../../../../../services/shopping.service';
import { ApiClientError } from '../../../../../lib/api-client';

export default function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace('/auth/login/form');
        }
    }, [sessionLoading, isAuthenticated, router]);

    const {
        data: order,
        isLoading,
        error,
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

    return (
        <>
            <PageHeaderBanner title="Order Information" breadcrumbCurrent="Your Order" />

            <div className="container my-3">
                <div className="account-form-wrap" style={{ padding: 0, boxShadow: 'none' }}>
                    <div className="login-form">
                        <div className="bg-success text-white p-3">ORDER INFOMATION</div>
                        <div className="row mt-2 mx-2">
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Order Number:</label>
                                <input value={order.id} className="form-control" readOnly />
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
                                <label className="form-label">Payment Status:</label>
                                <input
                                    value={order.paymentStatus}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            <div className="form-group col-sm-4 mb-2">
                                <label className="form-label">Total Amount:</label>
                                <input
                                    value={formatUsdPrice(order.totalAmount)}
                                    className="form-control"
                                    readOnly
                                />
                            </div>
                            <div className="form-group col-sm-8 mb-3">
                                <label className="form-label">Shipping Address:</label>
                                <input value={order.address} className="form-control" readOnly />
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

                <div className="text-end mb-4">
                    <Link href="/order/list" className="btn-theme px-4 py-2">
                        Back to Your order
                    </Link>
                </div>
            </div>
        </>
    );
}
