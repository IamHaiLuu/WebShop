'use client';

import React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PaymentStatus } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { adminApi } from '../../services/admin.service';
import { QUERY_KEYS } from '../../hooks/use-shop-queries';
import { useToastStore } from '../../stores/toast.store';
import { ApiClientError } from '../../lib/api-client';
import { formatOrderDateTimeVi } from '../admin-orders/order-admin-meta';

export function AdminExceptionsTab({ isAdmin }: { isAdmin: boolean }) {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: refundOrdersData } = useQuery({
        queryKey: [...QUERY_KEYS.adminOrders, 'exceptions-refund-pending'],
        queryFn: () =>
            adminApi.getAllOrders({
                page: 1,
                limit: 10,
                paymentStatus: PaymentStatus.REFUND_PENDING,
            }),
    });

    const { data: deletedProductsData } = useQuery({
        queryKey: [...QUERY_KEYS.adminInventoryProducts, 'exceptions-deleted'],
        queryFn: () =>
            adminApi.getAdminProducts({
                page: 1,
                limit: 10,
                stockStatus: 'deleted',
            }),
    });

    const { data: deletedCategories = [] } = useQuery({
        queryKey: QUERY_KEYS.adminDeletedCategories,
        queryFn: () => adminApi.getDeletedCategories(),
    });

    const { data: deletedUsersData } = useQuery({
        queryKey: [...QUERY_KEYS.adminUsers, 'exceptions-deleted'],
        queryFn: () => adminApi.getUsers({ page: 1, limit: 10, status: 'deleted' }),
    });

    const { data: lockedUsersData } = useQuery({
        queryKey: [...QUERY_KEYS.adminUsers, 'exceptions-locked'],
        queryFn: () => adminApi.getUsers({ page: 1, limit: 10, status: 'locked' }),
    });

    const refreshAll = () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventorySummary });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventoryProducts });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminDeletedCategories });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminUsers });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
    };

    const releaseExpiredMutation = useMutation({
        mutationFn: () => adminApi.releaseExpiredReservations(),
        onSuccess: (res) => {
            refreshAll();
            showToast(
                'success',
                res.releasedCount > 0
                    ? `Đã nhả kho cho ${res.releasedCount} đơn hết hạn giữ hàng.`
                    : 'Không có đơn quá hạn nào cần nhả kho.',
            );
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Thao tác thất bại.'),
    });

    const clearCacheMutation = useMutation({
        mutationFn: () => adminApi.clearSystemCache(),
        onSuccess: () => {
            refreshAll();
            showToast('success', 'Đã làm mới toàn bộ cache hệ thống Redis.');
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Xóa cache thất bại.'),
    });

    const restoreProductMutation = useMutation({
        mutationFn: (id: number) => adminApi.restoreProduct(id),
        onSuccess: (p) => {
            refreshAll();
            showToast('success', `Đã khôi phục sản phẩm "${p.name}".`);
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Khôi phục thất bại.'),
    });

    const restoreCategoryMutation = useMutation({
        mutationFn: (id: string) => adminApi.restoreCategory(id),
        onSuccess: (c) => {
            refreshAll();
            showToast('success', `Đã khôi phục danh mục "${c.name}".`);
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Khôi phục thất bại.'),
    });

    const restoreUserMutation = useMutation({
        mutationFn: (id: number) => adminApi.restoreUser(id),
        onSuccess: (u) => {
            refreshAll();
            showToast('success', `Đã khôi phục tài khoản ${u.username}.`);
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Khôi phục thất bại.'),
    });

    const unlockUserMutation = useMutation({
        mutationFn: (id: number) => adminApi.updateUser(id, { isActive: true }),
        onSuccess: (u) => {
            refreshAll();
            showToast('success', `Đã mở khóa tài khoản ${u.username}.`);
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Mở khóa thất bại.'),
    });

    const refundOrders = refundOrdersData?.items ?? [];
    const deletedProducts = deletedProductsData?.items ?? [];
    const deletedUsers = deletedUsersData?.items ?? [];
    const lockedUsers = lockedUsersData?.items ?? [];

    return (
        <div role="tabpanel">
            <div className="alert alert-light border d-flex flex-wrap justify-content-between align-items-center mb-3">
                <div>
                    <strong className="text-danger">Công cụ xử lý sự cố tức thời</strong>
                    <div className="small text-muted">
                        Dùng khi phát sinh đơn quá hạn chưa nhả kho hoặc cache lệch sau can thiệp dữ
                        liệu.
                    </div>
                </div>
                <div className="mt-2 mt-md-0">
                    <button
                        type="button"
                        className="btn btn-sm btn-warning mr-2"
                        disabled={releaseExpiredMutation.isPending}
                        onClick={() => releaseExpiredMutation.mutate()}
                    >
                        <i className="fas fa-unlock mr-1"></i>
                        Nhả tồn kho đơn quá hạn
                    </button>
                    {isAdmin && (
                        <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={clearCacheMutation.isPending}
                            onClick={() => clearCacheMutation.mutate()}
                        >
                            <i className="fas fa-broom mr-1"></i>
                            Xóa toàn bộ Cache Redis
                        </button>
                    )}
                </div>
            </div>

            {/* 1. Refund Pending Orders */}
            <div className="card border mb-3">
                <div className="card-header bg-light py-2 d-flex justify-content-between align-items-center">
                    <strong>
                        1. Đơn chờ hoàn tiền (REFUND_PENDING — {refundOrdersData?.totalItems ?? 0})
                    </strong>
                    <Link
                        href="/admin/orders?paymentStatus=REFUND_PENDING"
                        className="btn btn-xs btn-outline-danger"
                    >
                        Xem tất cả trong Orders
                    </Link>
                </div>
                <div className="card-body p-2">
                    {refundOrders.length === 0 ? (
                        <div className="text-muted small p-2">
                            Không có đơn hàng nào đang chờ hoàn tiền.
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-bordered table-sm mb-0">
                                <thead>
                                    <tr>
                                        <th>Mã đơn</th>
                                        <th>Khách hàng</th>
                                        <th>Tổng tiền</th>
                                        <th>Ngày tạo</th>
                                        <th>Xử lý</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {refundOrders.map((o) => (
                                        <tr key={o.id}>
                                            <td className="font-weight-bold">{o.orderCode}</td>
                                            <td>{o.customerFullname}</td>
                                            <td className="text-danger font-weight-bold">
                                                {formatUsdPrice(o.totalAmount)}
                                            </td>
                                            <td>{formatOrderDateTimeVi(o.createdAt)}</td>
                                            <td>
                                                <Link
                                                    href={`/admin/orders?orderId=${o.id}`}
                                                    className="btn btn-xs btn-danger"
                                                >
                                                    Đối soát / Ghi đè
                                                </Link>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            </div>

            {/* 2. Soft-deleted Products & Categories Recovery */}
            <div className="row">
                <div className="col-lg-6">
                    <div className="card border mb-3">
                        <div className="card-header bg-light py-2">
                            <strong>
                                2. Sản phẩm đã xóa mềm ({deletedProductsData?.totalItems ?? 0})
                            </strong>
                        </div>
                        <div className="card-body p-2">
                            {deletedProducts.length === 0 ? (
                                <div className="text-muted small p-2">
                                    Không có sản phẩm đã xóa mềm.
                                </div>
                            ) : (
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>ID</th>
                                            <th>Tên sản phẩm</th>
                                            <th>Tồn</th>
                                            <th>#</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {deletedProducts.map((p) => (
                                            <tr key={p.id}>
                                                <td>#{p.id}</td>
                                                <td>{p.name}</td>
                                                <td>{p.quantity}</td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="btn btn-xs btn-success"
                                                        disabled={
                                                            !isAdmin ||
                                                            restoreProductMutation.isPending
                                                        }
                                                        onClick={() =>
                                                            restoreProductMutation.mutate(p.id)
                                                        }
                                                    >
                                                        Khôi phục
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>

                <div className="col-lg-6">
                    <div className="card border mb-3">
                        <div className="card-header bg-light py-2">
                            <strong>3. Danh mục đã xóa mềm ({deletedCategories.length})</strong>
                        </div>
                        <div className="card-body p-2">
                            {deletedCategories.length === 0 ? (
                                <div className="text-muted small p-2">
                                    Không có danh mục đã xóa mềm.
                                </div>
                            ) : (
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>ID</th>
                                            <th>Tên danh mục</th>
                                            <th>#</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {deletedCategories.map((c) => (
                                            <tr key={c.id}>
                                                <td>{c.id}</td>
                                                <td>{c.name}</td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="btn btn-xs btn-success"
                                                        disabled={
                                                            !isAdmin ||
                                                            restoreCategoryMutation.isPending
                                                        }
                                                        onClick={() =>
                                                            restoreCategoryMutation.mutate(c.id)
                                                        }
                                                    >
                                                        Khôi phục
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* 3. Locked & Soft-deleted Accounts */}
            <div className="row">
                <div className="col-lg-6">
                    <div className="card border mb-3">
                        <div className="card-header bg-light py-2">
                            <strong>
                                4. Tài khoản đang bị khóa ({lockedUsersData?.totalItems ?? 0})
                            </strong>
                        </div>
                        <div className="card-body p-2">
                            {lockedUsers.length === 0 ? (
                                <div className="text-muted small p-2">
                                    Không có tài khoản nào đang bị khóa.
                                </div>
                            ) : (
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>Username</th>
                                            <th>Email</th>
                                            <th>#</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {lockedUsers.map((u) => (
                                            <tr key={u.id}>
                                                <td>{u.username}</td>
                                                <td>{u.email}</td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="btn btn-xs btn-success"
                                                        disabled={
                                                            !isAdmin || unlockUserMutation.isPending
                                                        }
                                                        onClick={() =>
                                                            unlockUserMutation.mutate(u.id)
                                                        }
                                                    >
                                                        Mở khóa
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>

                <div className="col-lg-6">
                    <div className="card border mb-3">
                        <div className="card-header bg-light py-2">
                            <strong>
                                5. Tài khoản đã xóa mềm ({deletedUsersData?.totalItems ?? 0})
                            </strong>
                        </div>
                        <div className="card-body p-2">
                            {deletedUsers.length === 0 ? (
                                <div className="text-muted small p-2">
                                    Không có tài khoản đã xóa mềm.
                                </div>
                            ) : (
                                <table className="table table-bordered table-sm mb-0">
                                    <thead>
                                        <tr>
                                            <th>Username</th>
                                            <th>Email</th>
                                            <th>#</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {deletedUsers.map((u) => (
                                            <tr key={u.id}>
                                                <td>{u.username}</td>
                                                <td>{u.email}</td>
                                                <td>
                                                    <button
                                                        type="button"
                                                        className="btn btn-xs btn-success"
                                                        disabled={
                                                            !isAdmin ||
                                                            restoreUserMutation.isPending
                                                        }
                                                        onClick={() =>
                                                            restoreUserMutation.mutate(u.id)
                                                        }
                                                    >
                                                        Khôi phục
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
