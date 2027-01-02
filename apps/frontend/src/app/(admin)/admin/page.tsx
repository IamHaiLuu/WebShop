'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleCode } from '@webshop/contracts';
import { QUERY_KEYS, useAuthSession } from '../../../hooks/use-shop-queries';
import { adminApi } from '../../../services/admin.service';
import { useToastStore } from '../../../stores/toast.store';
import { ApiClientError } from '../../../lib/api-client';
import { withBasePath } from '../../../lib/base-path';
import { AdminDashboardCharts } from '../../../features/admin-dashboard/AdminDashboardCharts';
import { AdminDashboardTables } from '../../../features/admin-dashboard/AdminDashboardTables';

export default function AdminDashboardPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const [days, setDays] = useState<7 | 30 | 90>(30);

    const {
        data: summary,
        isLoading,
        isFetching,
        refetch,
    } = useQuery({
        queryKey: [...QUERY_KEYS.dashboard, days],
        queryFn: () => adminApi.getDashboardSummary(days),
    });

    const releaseExpiredMutation = useMutation({
        mutationFn: () => adminApi.releaseExpiredReservations(),
        onSuccess: (res) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventorySummary });
            showToast(
                'success',
                res.releasedCount > 0
                    ? `Đã giải phóng tồn kho cho ${res.releasedCount} đơn quá hạn.`
                    : 'Không có đơn quá hạn nào cần giải phóng.',
            );
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể giải phóng tồn kho.',
            );
        },
    });

    const clearCacheMutation = useMutation({
        mutationFn: () => adminApi.clearSystemCache(),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            showToast('success', 'Đã làm mới toàn bộ cache hệ thống (Redis).');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể xóa cache hệ thống.',
            );
        },
    });

    const latestCustomer = summary?.latestCustomer ?? null;
    const activities = summary?.recentActivities ?? [];

    const totalExceptions =
        (summary?.refundPendingCount ?? 0) +
        (summary?.expiredReservationOrderCount ?? 0) +
        (summary?.outOfStockProductCount ?? 0) +
        (summary?.lockedCustomerCount ?? 0);

    return (
        <div className="page-content-wrapper">
            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <Link href="/admin">Julie</Link>
                                    </li>
                                    <li className="breadcrumb-item active">Dashboard</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Dashboard &amp; Control Center</h4>
                        </div>
                    </div>
                </div>

                {/* Toolbar: Period filter + Operational quick controls */}
                <div className="card mb-3">
                    <div className="card-body py-2 px-3 d-flex flex-wrap justify-content-between align-items-center">
                        <div className="d-flex align-items-center flex-wrap">
                            <span className="text-muted font-13 mr-2">Khung thống kê:</span>
                            <div
                                className="btn-group btn-group-sm"
                                role="group"
                                aria-label="Period"
                            >
                                {([7, 30, 90] as const).map((d) => (
                                    <button
                                        key={d}
                                        type="button"
                                        className={`btn ${days === d ? 'btn-primary' : 'btn-outline-secondary'}`}
                                        onClick={() => setDays(d)}
                                    >
                                        {d} ngày
                                    </button>
                                ))}
                            </div>
                            {totalExceptions > 0 ? (
                                <Link
                                    href="/admin/operations?tab=exceptions"
                                    className="badge badge-danger ml-3 p-2"
                                >
                                    <i className="fas fa-exclamation-triangle mr-1"></i>
                                    {totalExceptions} mục ngoại lệ cần lưu ý
                                </Link>
                            ) : (
                                <span className="badge badge-success ml-3 p-2">
                                    <i className="fas fa-check-circle mr-1"></i>
                                    Hệ thống ổn định
                                </span>
                            )}
                        </div>

                        <div className="mt-2 mt-md-0">
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-primary mr-2"
                                disabled={isFetching}
                                onClick={() => void refetch()}
                            >
                                <i className="fas fa-sync-alt mr-1"></i>
                                {isFetching ? 'Đang tải...' : 'Cập nhật số liệu'}
                            </button>
                            {(summary?.expiredReservationOrderCount ?? 0) > 0 && (
                                <button
                                    type="button"
                                    className="btn btn-sm btn-warning mr-2"
                                    disabled={releaseExpiredMutation.isPending}
                                    onClick={() => releaseExpiredMutation.mutate()}
                                >
                                    <i className="fas fa-unlock mr-1"></i>
                                    Nhả kho quá hạn ({summary?.expiredReservationOrderCount})
                                </button>
                            )}
                            {isAdmin && (
                                <>
                                    <Link
                                        href="/admin/settings"
                                        className="btn btn-sm btn-outline-secondary mr-2"
                                    >
                                        <i className="fas fa-cog mr-1"></i>
                                        Cấu hình App
                                    </Link>
                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger"
                                        disabled={clearCacheMutation.isPending}
                                        onClick={() => clearCacheMutation.mutate()}
                                    >
                                        <i className="fas fa-broom mr-1"></i>
                                        Xóa Cache Redis
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>

                {/* Row 1: 4 Classic Summary Cards */}
                <div className="row">
                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body">
                                <div className="icon-contain">
                                    <div className="row">
                                        <div className="col-2 align-self-center">
                                            <i className="fas fa-tasks text-gradient-success"></i>
                                        </div>
                                        <div className="col-10 text-right">
                                            <h5 className="mt-0 mb-1">
                                                {isLoading ? '...' : (summary?.productCount ?? 0)}
                                            </h5>
                                            <p className="mb-0 font-12 text-muted">
                                                Products ({summary?.outOfStockProductCount ?? 0} hết
                                                hàng)
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body justify-content-center">
                                <div className="icon-contain">
                                    <div className="row">
                                        <div className="col-2 align-self-center">
                                            <i className="far fa-gem text-gradient-danger"></i>
                                        </div>
                                        <div className="col-10 text-right">
                                            <h5 className="mt-0 mb-1">
                                                {isLoading ? '...' : (summary?.categoryCount ?? 0)}
                                            </h5>
                                            <p className="mb-0 font-12 text-muted">
                                                Categories ({summary?.hiddenProductCount ?? 0} SP
                                                ẩn)
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body">
                                <div className="icon-contain">
                                    <div className="row">
                                        <div className="col-2 align-self-center">
                                            <i className="fas fa-users text-gradient-warning"></i>
                                        </div>
                                        <div className="col-10 text-right">
                                            <h5 className="mt-0 mb-1">
                                                {isLoading ? '...' : (summary?.customerCount ?? 0)}
                                            </h5>
                                            <p className="mb-0 font-12 text-muted">
                                                Customers ({summary?.lockedCustomerCount ?? 0} bị
                                                khóa)
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body">
                                <div className="icon-contain">
                                    <div className="row">
                                        <div className="col-2 align-self-center">
                                            <i className="fas fa-database text-gradient-primary"></i>
                                        </div>
                                        <div className="col-10 text-right">
                                            <h5 className="mt-0 mb-1">
                                                {isLoading
                                                    ? '...'
                                                    : (summary?.revenueFormatted ?? '$0.00')}
                                            </h5>
                                            <p className="mb-0 font-12 text-muted">
                                                Revenue ({summary?.paidOrderCount ?? 0}/
                                                {summary?.totalOrderCount ?? 0} đơn PAID)
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Row 2: Operational KPI & Exception Cards */}
                <div className="row">
                    <div className="col-lg-3 col-md-6">
                        <div className="card border-left border-warning">
                            <div className="card-body py-3">
                                <div className="d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="text-muted font-12">
                                            Chờ hoàn tiền (REFUND_PENDING)
                                        </div>
                                        <h5 className="mb-1 mt-1 text-danger">
                                            {summary?.refundPendingCount ?? 0} đơn
                                        </h5>
                                        <div className="font-12 text-muted">
                                            Giá trị:{' '}
                                            {summary?.refundPendingAmountFormatted ?? '$0.00'}
                                        </div>
                                    </div>
                                    <Link
                                        href="/admin/orders?paymentStatus=REFUND_PENDING"
                                        className="btn btn-sm btn-outline-danger"
                                    >
                                        Xử lý
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3">
                                <div className="d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="text-muted font-12">
                                            Giá trị đơn TB (AOV) &amp; Tỷ lệ PAID
                                        </div>
                                        <h5 className="mb-1 mt-1 text-primary">
                                            {summary?.averageOrderValueFormatted ?? '$0.00'}
                                        </h5>
                                        <div className="font-12 text-muted">
                                            Tỷ lệ thanh toán thành công:{' '}
                                            <strong>{summary?.paymentSuccessRate ?? 0}%</strong>
                                        </div>
                                    </div>
                                    <i className="fas fa-chart-line font-24 text-primary"></i>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3">
                                <div className="d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="text-muted font-12">
                                            Kho hàng &amp; Bản ghi xóa mềm
                                        </div>
                                        <h5 className="mb-1 mt-1 text-warning">
                                            {summary?.lowStockProductCount ?? 0} sắp hết /{' '}
                                            {summary?.outOfStockProductCount ?? 0} hết
                                        </h5>
                                        <div className="font-12 text-muted">
                                            Đã xóa mềm: {summary?.deletedProductCount ?? 0} SP ·{' '}
                                            {summary?.deletedCustomerCount ?? 0} KH
                                        </div>
                                    </div>
                                    <Link
                                        href="/admin/inventory"
                                        className="btn btn-sm btn-outline-warning"
                                    >
                                        Kho
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3">
                                <div className="d-flex justify-content-between align-items-center">
                                    <div>
                                        <div className="text-muted font-12">
                                            Liên hệ CSKH &amp; Nhận tin
                                        </div>
                                        <h5 className="mb-1 mt-1 text-info">
                                            {summary?.openContactCount ?? 0} chưa xử lý
                                        </h5>
                                        <div className="font-12 text-muted">
                                            Tổng: {summary?.contactMessageCount ?? 0} tin ·
                                            Newsletter:{' '}
                                            <strong>
                                                {summary?.newsletterSubscriberCount ?? 0}
                                            </strong>
                                        </div>
                                    </div>
                                    <Link
                                        href="/admin/operations?tab=contacts"
                                        className="btn btn-sm btn-outline-info"
                                    >
                                        Xem
                                    </Link>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Row 3: Charts */}
                <AdminDashboardCharts summary={summary} isLoading={isLoading} />

                {/* Row 4 & 5: Top Products, Category Stats, Attention Orders, Low Stock */}
                <AdminDashboardTables summary={summary} isAdmin={isAdmin} />

                {/* Bottom Row matching Julie classic Dashboard footer cards */}
                <div className="row">
                    <div className="col-xl-4">
                        <div className="card">
                            <div className="card-body">
                                <h5 className="header-title pb-3 mt-0">New Customer</h5>
                                <div className="media">
                                    <img
                                        src={withBasePath(
                                            latestCustomer?.avatarUrl || '/assetss/img/avatar.jpg',
                                        )}
                                        alt={latestCustomer?.fullname || 'New customer'}
                                        className="thumb-md rounded-circle"
                                    />
                                    <div className="media-body ml-2">
                                        <p className="mb-0 font-weight-bold">
                                            {latestCustomer
                                                ? latestCustomer.fullname
                                                : 'No customer'}
                                        </p>
                                        <span className="font-12 text-muted">
                                            {latestCustomer ? latestCustomer.email : ''}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="card">
                            <div className="card-body">
                                <div className="d-sm-flex align-self-center">
                                    <img
                                        src={withBasePath('/assetss/img/code.svg')}
                                        alt="System Status"
                                        height={90}
                                    />
                                    <div className="media-body ml-3">
                                        <h6>Self-Hosted Stack</h6>
                                        <p className="text-muted font-13 mb-2">
                                            PostgreSQL + Redis + Garage Object Storage hoạt động ổn
                                            định.
                                        </p>
                                        <a
                                            href={withBasePath('/')}
                                            className="btn btn-sm btn-gradient-secondary mr-1"
                                        >
                                            Storefront
                                        </a>
                                        <Link
                                            href="/admin/operations"
                                            className="btn btn-sm btn-outline-primary"
                                        >
                                            Audit Logs
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-xl-8">
                        <div className="card timeline-card">
                            <div className="card-body p-0">
                                <div className="bg-gradient2 text-white d-flex justify-content-between align-items-center px-3 py-3 mb-3">
                                    <p className="mb-0 font-18">
                                        <i className="mdi mdi-clock-outline font-20 mr-1"></i>
                                        Recent System &amp; Admin Activity
                                    </p>
                                    <Link href="/admin/operations" className="btn btn-sm btn-light">
                                        Xem toàn bộ nhật ký
                                    </Link>
                                </div>
                            </div>
                            <div className="card-body boxscroll" style={{ maxHeight: 310 }}>
                                <div className="timeline">
                                    {activities.length === 0 ? (
                                        <div className="entry">
                                            <div className="title">
                                                <h6>Today</h6>
                                            </div>
                                            <div className="body">
                                                <p>Chưa có hoạt động quản trị mới.</p>
                                            </div>
                                        </div>
                                    ) : (
                                        activities.slice(0, 8).map((act) => (
                                            <div className="entry" key={act.id}>
                                                <div className="title">
                                                    <h6>{act.dateLabel}</h6>
                                                </div>
                                                <div className="body">
                                                    <p className="pb-1 mb-0">{act.summary}</p>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
