'use client';

import React from 'react';
import Link from 'next/link';
import { DashboardSummaryDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import {
    formatOrderDateTimeVi,
    ORDER_STATUS_META,
    PAYMENT_STATUS_BADGE,
} from '../admin-orders/order-admin-meta';

export function AdminDashboardTables({
    summary,
    isAdmin,
}: {
    summary: DashboardSummaryDto | undefined;
    isAdmin: boolean;
}) {
    const topProducts = summary?.topProducts ?? [];
    const categoryBreakdown = summary?.categoryBreakdown ?? [];
    const lowStockProducts = summary?.lowStockProducts ?? [];
    const attentionOrders = summary?.attentionOrders ?? [];

    return (
        <>
            <div className="row">
                <div className="col-xl-6">
                    <div className="card">
                        <div className="card-body">
                            <div className="d-flex justify-content-between align-items-center mb-3">
                                <h5 className="header-title mt-0 mb-0">
                                    Top 5 Sản phẩm bán chạy (Đơn PAID)
                                </h5>
                                <Link href="/admin/products" className="btn btn-sm btn-light">
                                    Xem sản phẩm
                                </Link>
                            </div>
                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Top selling products"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>#</th>
                                            <th>Sản phẩm</th>
                                            <th className="text-right">Đã bán</th>
                                            <th className="text-right">Doanh thu</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {topProducts.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="text-center text-muted">
                                                    Chưa có dữ liệu đơn hàng đã thanh toán.
                                                </td>
                                            </tr>
                                        ) : (
                                            topProducts.map((p, idx) => (
                                                <tr key={`${p.productId ?? p.productName}-${idx}`}>
                                                    <td>{idx + 1}</td>
                                                    <td>
                                                        {p.productName}{' '}
                                                        {p.productId ? (
                                                            <span className="text-muted small">
                                                                (#{p.productId})
                                                            </span>
                                                        ) : null}
                                                    </td>
                                                    <td className="text-right font-weight-bold">
                                                        {p.unitsSold}
                                                    </td>
                                                    <td className="text-right text-primary font-weight-bold">
                                                        {formatUsdPrice(p.revenueUsd)}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="col-xl-6">
                    <div className="card">
                        <div className="card-body">
                            <div className="d-flex justify-content-between align-items-center mb-3">
                                <h5 className="header-title mt-0 mb-0">
                                    Thống kê Tồn kho &amp; Doanh thu theo Danh mục
                                </h5>
                                <Link href="/admin/categories" className="btn btn-sm btn-light">
                                    Quản lý danh mục
                                </Link>
                            </div>
                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Category revenue and stock breakdown"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>Danh mục</th>
                                            <th className="text-right">SKU</th>
                                            <th className="text-right">Tồn kho</th>
                                            <th className="text-right">Doanh thu</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {categoryBreakdown.length === 0 ? (
                                            <tr>
                                                <td colSpan={4} className="text-center text-muted">
                                                    Chưa có danh mục hoạt động.
                                                </td>
                                            </tr>
                                        ) : (
                                            categoryBreakdown.map((cat) => (
                                                <tr key={cat.categoryId}>
                                                    <td>
                                                        <strong>{cat.categoryName}</strong>{' '}
                                                        <span className="text-muted small">
                                                            ({cat.categoryId})
                                                        </span>
                                                    </td>
                                                    <td className="text-right">
                                                        {cat.productCount}
                                                    </td>
                                                    <td className="text-right">{cat.stockUnits}</td>
                                                    <td className="text-right text-success font-weight-bold">
                                                        {formatUsdPrice(cat.revenueUsd)}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="row">
                <div className="col-xl-6">
                    <div className="card">
                        <div className="card-body">
                            <div className="d-flex justify-content-between align-items-center mb-3">
                                <h5 className="header-title mt-0 mb-0">
                                    Đơn cần xử lý / Ngoại lệ gần đây
                                </h5>
                                <Link href="/admin/orders" className="btn btn-sm btn-primary">
                                    Mở quản lý đơn
                                </Link>
                            </div>
                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Orders needing attention"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>Mã đơn</th>
                                            <th>Khách hàng</th>
                                            <th>Trạng thái</th>
                                            <th className="text-right">Tổng tiền</th>
                                            <th>#</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {attentionOrders.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="text-center text-muted">
                                                    Không có đơn cần can thiệp gấp.
                                                </td>
                                            </tr>
                                        ) : (
                                            attentionOrders.map((ord) => (
                                                <tr key={ord.id}>
                                                    <td>
                                                        <div className="font-weight-bold">
                                                            {ord.orderCode}
                                                        </div>
                                                        <div className="text-muted font-12">
                                                            {formatOrderDateTimeVi(ord.createdAt)}
                                                        </div>
                                                    </td>
                                                    <td>{ord.customerFullname}</td>
                                                    <td>
                                                        <div>
                                                            <span
                                                                className={
                                                                    ORDER_STATUS_META[
                                                                        ord.orderStatus
                                                                    ].badgeClass
                                                                }
                                                            >
                                                                {ord.orderStatus}
                                                            </span>
                                                        </div>
                                                        <div className="mt-1">
                                                            <span
                                                                className={
                                                                    PAYMENT_STATUS_BADGE[
                                                                        ord.paymentStatus
                                                                    ]
                                                                }
                                                            >
                                                                {ord.paymentStatus}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="text-right font-weight-bold">
                                                        {formatUsdPrice(ord.totalAmount)}
                                                    </td>
                                                    <td className="text-center">
                                                        <Link
                                                            href={`/admin/orders?orderId=${ord.id}`}
                                                            className="btn btn-xs btn-outline-primary"
                                                        >
                                                            {isAdmin ? 'Can thiệp' : 'Xem'}
                                                        </Link>
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="col-xl-6">
                    <div className="card">
                        <div className="card-body">
                            <div className="d-flex justify-content-between align-items-center mb-3">
                                <h5 className="header-title mt-0 mb-0">
                                    Cảnh báo Tồn kho thấp / Hết hàng / Đang ẩn
                                </h5>
                                <Link href="/admin/inventory" className="btn btn-sm btn-warning">
                                    Điều chỉnh kho
                                </Link>
                            </div>
                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Low stock products alert"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>ID</th>
                                            <th>Sản phẩm</th>
                                            <th>Danh mục</th>
                                            <th className="text-right">Tồn kho</th>
                                            <th>Trạng thái</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {lowStockProducts.length === 0 ? (
                                            <tr>
                                                <td colSpan={5} className="text-center text-muted">
                                                    Tất cả sản phẩm đang có tồn kho an toàn.
                                                </td>
                                            </tr>
                                        ) : (
                                            lowStockProducts.map((p) => (
                                                <tr key={p.id}>
                                                    <td>#{p.id}</td>
                                                    <td>{p.name}</td>
                                                    <td>{p.categoryName}</td>
                                                    <td className="text-right font-weight-bold">
                                                        <span
                                                            className={
                                                                p.quantity <= 0
                                                                    ? 'text-danger'
                                                                    : 'text-warning'
                                                            }
                                                        >
                                                            {p.quantity}
                                                        </span>
                                                    </td>
                                                    <td>
                                                        {!p.available ? (
                                                            <span className="badge badge-secondary">
                                                                Đang ẩn
                                                            </span>
                                                        ) : p.quantity <= 0 ? (
                                                            <span className="badge badge-danger">
                                                                Hết hàng
                                                            </span>
                                                        ) : (
                                                            <span className="badge badge-warning">
                                                                Sắp hết
                                                            </span>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
}
