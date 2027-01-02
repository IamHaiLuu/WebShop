'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ContactTicketStatus, RoleCode } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { adminApi } from '../../services/admin.service';
import { QUERY_KEYS } from '../../hooks/use-shop-queries';
import { useToastStore } from '../../stores/toast.store';
import { ApiClientError } from '../../lib/api-client';
import { withBasePath } from '../../lib/base-path';
import {
    formatOrderDateTimeVi,
    ORDER_STATUS_META,
    PAYMENT_STATUS_BADGE,
} from '../admin-orders/order-admin-meta';

const TICKET_BADGE: Record<ContactTicketStatus, string> = {
    [ContactTicketStatus.NEW]: 'badge badge-danger',
    [ContactTicketStatus.IN_PROGRESS]: 'badge badge-warning',
    [ContactTicketStatus.RESOLVED]: 'badge badge-success',
};

export function CustomerSupport360Panel({
    userId,
    isAdmin,
    onSwitchToList,
}: {
    userId: number | null;
    isAdmin: boolean;
    onSwitchToList: () => void;
}) {
    const showToast = useToastStore((s) => s.showToast);
    const [issuedReset, setIssuedReset] = useState<{
        email: string;
        resetLink: string;
        expiresAt: string;
        deliveryMode: 'smtp' | 'console';
    } | null>(null);

    useEffect(() => {
        setIssuedReset(null);
    }, [userId]);

    const { data: summary, isLoading } = useQuery({
        queryKey: [...QUERY_KEYS.adminCustomerSupport, userId],
        queryFn: () => adminApi.getCustomerSupportSummary(userId!),
        enabled: userId !== null,
    });

    const resetLinkMutation = useMutation({
        mutationFn: () => adminApi.sendCustomerPasswordReset(userId!),
        onSuccess: (res) => {
            setIssuedReset(res);
            showToast('success', `Đã tạo liên kết đặt lại mật khẩu dùng 1 lần cho ${res.email}.`);
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError
                    ? err.message
                    : 'Không thể tạo link đặt lại mật khẩu.',
            );
        },
    });

    const handleCopyLink = async () => {
        if (!issuedReset?.resetLink) return;
        try {
            await navigator.clipboard.writeText(issuedReset.resetLink);
            showToast('success', 'Đã sao chép liên kết đặt lại mật khẩu.');
        } catch {
            showToast('info', 'Hãy bôi đen và sao chép trực tiếp đường dẫn bên dưới.');
        }
    };

    if (!userId) {
        return (
            <div className="bg-white p-4 text-center text-muted">
                <p className="mb-3">
                    Chọn nút <strong>Hỗ trợ 360°</strong> trên một khách hàng ở tab{' '}
                    <strong>LISTS</strong> để tra cứu đơn hàng, giỏ hàng và hỗ trợ đặt lại mật khẩu.
                </p>
                <button type="button" className="btn btn-sm btn-primary" onClick={onSwitchToList}>
                    Về danh sách khách hàng
                </button>
            </div>
        );
    }

    if (isLoading || !summary) {
        return (
            <div className="bg-white p-4 text-center text-muted">
                Đang tải hồ sơ hỗ trợ 360° của khách hàng...
            </div>
        );
    }

    const targetIsPrivileged =
        summary.user.roles.includes(RoleCode.ADMIN) || summary.user.roles.includes(RoleCode.STAFF);
    const canIssuePasswordReset = !summary.user.deletedAt && (isAdmin || !targetIsPrivileged);

    return (
        <div className="bg-white p-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center border-bottom pb-3 mb-3">
                <div className="d-flex align-items-center">
                    <img
                        src={withBasePath(summary.user.avatarUrl)}
                        alt={summary.user.fullname}
                        className="rounded-circle mr-3"
                        style={{ width: 54, height: 54, objectFit: 'cover' }}
                    />
                    <div>
                        <h5 className="mb-0">
                            {summary.user.fullname}{' '}
                            <span className="text-muted small">(@{summary.user.username})</span>
                        </h5>
                        <div className="small text-muted">
                            {summary.user.email} · Tạo ngày{' '}
                            {formatOrderDateTimeVi(summary.user.createdAt)}
                        </div>
                    </div>
                </div>
                <div className="mt-2 mt-md-0">
                    {canIssuePasswordReset ? (
                        <button
                            type="button"
                            className="btn btn-sm btn-warning mr-2"
                            disabled={resetLinkMutation.isPending}
                            onClick={() => resetLinkMutation.mutate()}
                        >
                            <i className="fas fa-key mr-1"></i>
                            {resetLinkMutation.isPending
                                ? 'Đang tạo link...'
                                : 'Cấp link đặt lại mật khẩu'}
                        </button>
                    ) : (
                        <span
                            className="badge badge-secondary mr-2 p-2"
                            title="Nhân viên chỉ được đặt lại mật khẩu cho tài khoản khách hàng"
                        >
                            Chỉ Admin cấp link đổi MK tài khoản nội bộ
                        </span>
                    )}
                    <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        onClick={onSwitchToList}
                    >
                        Quay lại danh sách
                    </button>
                </div>
            </div>

            {issuedReset && (
                <div className="alert alert-info mb-3" role="status">
                    <div className="d-flex flex-wrap justify-content-between align-items-center mb-1">
                        <strong>
                            Liên kết đặt lại mật khẩu 1 lần cho {issuedReset.email} (hết hạn:{' '}
                            {formatOrderDateTimeVi(issuedReset.expiresAt)}):
                        </strong>
                        <button
                            type="button"
                            className="btn btn-xs btn-primary"
                            onClick={() => void handleCopyLink()}
                        >
                            <i className="fas fa-copy mr-1"></i> Sao chép link
                        </button>
                    </div>
                    <input
                        type="text"
                        readOnly
                        aria-label="Reset password URL"
                        className="form-control form-control-sm mt-1"
                        value={issuedReset.resetLink}
                        onFocus={(e) => e.currentTarget.select()}
                    />
                </div>
            )}

            {/* 4 KPI cards */}
            <div className="row mb-3">
                <div className="col-md-3 col-6 mb-2">
                    <div className="border rounded p-2 text-center bg-light">
                        <div className="text-muted font-12">Tổng chi tiêu (PAID)</div>
                        <div className="h5 mb-0 text-primary font-weight-bold">
                            {formatUsdPrice(summary.stats.totalSpentUsd)}
                        </div>
                    </div>
                </div>
                <div className="col-md-3 col-6 mb-2">
                    <div className="border rounded p-2 text-center bg-light">
                        <div className="text-muted font-12">Đơn hàng (PAID / Tổng)</div>
                        <div className="h5 mb-0 font-weight-bold">
                            {summary.stats.paidOrders} / {summary.stats.totalOrders}
                        </div>
                    </div>
                </div>
                <div className="col-md-3 col-6 mb-2">
                    <div className="border rounded p-2 text-center bg-light">
                        <div className="text-muted font-12">Giỏ hàng hiện tại</div>
                        <div className="h5 mb-0 text-success font-weight-bold">
                            {summary.stats.cartItemCount} SP (
                            {formatUsdPrice(summary.stats.cartSubtotalUsd)})
                        </div>
                    </div>
                </div>
                <div className="col-md-3 col-6 mb-2">
                    <div className="border rounded p-2 text-center bg-light">
                        <div className="text-muted font-12">Chờ hoàn / Yêu thích</div>
                        <div className="h5 mb-0 font-weight-bold">
                            <span className="text-danger">{summary.stats.refundPendingOrders}</span>{' '}
                            / {summary.stats.wishlistCount}
                        </div>
                    </div>
                </div>
            </div>

            {/* Recent Orders */}
            <h6 className="text-uppercase text-muted font-12 mb-2">
                Đơn hàng gần đây của khách ({summary.recentOrders.length})
            </h6>
            <div
                className="table-responsive mb-3"
                role="region"
                aria-label="Customer Recent Orders"
                tabIndex={0}
            >
                <table className="table table-bordered table-sm mb-0">
                    <thead>
                        <tr>
                            <th>Mã đơn</th>
                            <th>Ngày đặt</th>
                            <th>Trạng thái</th>
                            <th>Mã vận đơn</th>
                            <th className="text-right">Tổng tiền</th>
                            <th>#</th>
                        </tr>
                    </thead>
                    <tbody>
                        {summary.recentOrders.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="text-center text-muted">
                                    Khách hàng chưa có đơn hàng nào.
                                </td>
                            </tr>
                        ) : (
                            summary.recentOrders.map((ord) => (
                                <tr key={ord.id}>
                                    <td className="font-weight-bold">{ord.orderCode}</td>
                                    <td>{formatOrderDateTimeVi(ord.createdAt)}</td>
                                    <td>
                                        <span
                                            className={`${ORDER_STATUS_META[ord.orderStatus].badgeClass} mr-1`}
                                        >
                                            {ord.orderStatus}
                                        </span>
                                        <span className={PAYMENT_STATUS_BADGE[ord.paymentStatus]}>
                                            {ord.paymentStatus}
                                        </span>
                                    </td>
                                    <td>{ord.trackingCode || '-'}</td>
                                    <td className="text-right font-weight-bold">
                                        {formatUsdPrice(ord.totalAmount)}
                                    </td>
                                    <td className="text-center">
                                        <Link
                                            href={`/admin/orders?orderId=${ord.id}`}
                                            className="btn btn-xs btn-outline-primary"
                                        >
                                            Mở đơn
                                        </Link>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* Current Cart + Contact History */}
            <div className="row">
                <div className="col-lg-6 mb-3">
                    <h6 className="text-uppercase text-muted font-12 mb-2">
                        Giỏ hàng đang giữ ({summary.currentCartItems.length} dòng)
                    </h6>
                    <div className="table-responsive">
                        <table className="table table-bordered table-sm mb-0">
                            <thead>
                                <tr>
                                    <th>Sản phẩm</th>
                                    <th>SL</th>
                                    <th>Giá live</th>
                                    <th>Kho</th>
                                </tr>
                            </thead>
                            <tbody>
                                {summary.currentCartItems.length === 0 ? (
                                    <tr>
                                        <td colSpan={4} className="text-center text-muted">
                                            Giỏ hàng đang trống.
                                        </td>
                                    </tr>
                                ) : (
                                    summary.currentCartItems.map((ci) => (
                                        <tr key={ci.productId}>
                                            <td>{ci.productName}</td>
                                            <td>{ci.quantity}</td>
                                            <td>{formatUsdPrice(ci.livePrice)}</td>
                                            <td>
                                                <span
                                                    className={
                                                        ci.liveStock < ci.quantity || !ci.available
                                                            ? 'text-danger font-weight-bold'
                                                            : 'text-success'
                                                    }
                                                >
                                                    {ci.liveStock}
                                                    {!ci.available ? ' (Ẩn)' : ''}
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="col-lg-6 mb-3">
                    <h6 className="text-uppercase text-muted font-12 mb-2">
                        Yêu cầu liên hệ gần đây ({summary.recentContacts.length})
                    </h6>
                    <div className="table-responsive">
                        <table className="table table-bordered table-sm mb-0">
                            <thead>
                                <tr>
                                    <th>Thời gian</th>
                                    <th>Trạng thái</th>
                                    <th>Nội dung</th>
                                </tr>
                            </thead>
                            <tbody>
                                {summary.recentContacts.length === 0 ? (
                                    <tr>
                                        <td colSpan={3} className="text-center text-muted">
                                            Chưa có yêu cầu liên hệ nào từ email này.
                                        </td>
                                    </tr>
                                ) : (
                                    summary.recentContacts.map((c) => (
                                        <tr key={c.id}>
                                            <td className="text-nowrap">
                                                {formatOrderDateTimeVi(c.createdAt)}
                                            </td>
                                            <td>
                                                <span className={TICKET_BADGE[c.status]}>
                                                    {c.status}
                                                </span>
                                            </td>
                                            <td className="small">
                                                <div>{c.message}</div>
                                                {c.staffNote && (
                                                    <div className="text-primary mt-1">
                                                        Ghi chú: {c.staffNote}
                                                    </div>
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
    );
}
