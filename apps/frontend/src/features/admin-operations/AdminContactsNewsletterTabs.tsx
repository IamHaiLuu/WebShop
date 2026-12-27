'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { adminApi } from '../../services/admin.service';
import { QUERY_KEYS } from '../../hooks/use-shop-queries';
import { useToastStore } from '../../stores/toast.store';
import { ApiClientError } from '../../lib/api-client';
import { formatOrderDateTimeVi } from '../admin-orders/order-admin-meta';

export function AdminContactsTab({ isAdmin }: { isAdmin: boolean }) {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 15;

    useEffect(() => {
        const t = setTimeout(() => {
            setAppliedSearch(searchText.trim());
            setPage(0);
        }, 250);
        return () => clearTimeout(t);
    }, [searchText]);

    const { data, isLoading } = useQuery({
        queryKey: [...QUERY_KEYS.adminContacts, page + 1, pageSize, appliedSearch],
        queryFn: () =>
            adminApi.getContactMessages({
                page: page + 1,
                limit: pageSize,
                search: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => adminApi.deleteContactMessage(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminContacts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            showToast('success', 'Đã xóa tin nhắn liên hệ.');
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Xóa thất bại.'),
    });

    const items = data?.items ?? [];
    const pageCount = Math.max(1, data?.totalPages ?? 1);

    return (
        <div role="tabpanel">
            <search>
                <form
                    className="d-flex justify-content-end mb-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setAppliedSearch(searchText.trim());
                        setPage(0);
                    }}
                >
                    <input
                        type="search"
                        className="form-control form-control-sm"
                        style={{ maxWidth: 320 }}
                        placeholder="Tìm theo tên, email, SĐT hoặc nội dung..."
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                    />
                </form>
            </search>

            <div
                className="table-responsive"
                role="region"
                aria-label="Customer Contact Messages"
                tabIndex={0}
            >
                <table className="table table-bordered table-sm">
                    <thead>
                        <tr>
                            <th>Thời gian</th>
                            <th>Khách hàng</th>
                            <th>Email / SĐT</th>
                            <th>Nội dung</th>
                            <th>#</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={5} className="text-center">
                                    Đang tải tin nhắn liên hệ...
                                </td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="text-center text-muted">
                                    Chưa có tin nhắn liên hệ nào.
                                </td>
                            </tr>
                        ) : (
                            items.map((msg) => (
                                <tr key={msg.id}>
                                    <td className="text-nowrap">
                                        {formatOrderDateTimeVi(msg.createdAt)}
                                    </td>
                                    <td className="font-weight-bold">{msg.name}</td>
                                    <td>
                                        <div>{msg.email}</div>
                                        {msg.phone && (
                                            <div className="small text-muted">{msg.phone}</div>
                                        )}
                                    </td>
                                    <td style={{ maxWidth: 420, whiteSpace: 'pre-wrap' }}>
                                        {msg.message}
                                    </td>
                                    <td className="text-center">
                                        <button
                                            type="button"
                                            className="btn btn-xs btn-danger"
                                            disabled={!isAdmin || deleteMutation.isPending}
                                            onClick={() => deleteMutation.mutate(msg.id)}
                                        >
                                            <i className="fas fa-trash"></i>
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <div className="card-header text-center">
                <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="btn btn-primary btn-sm mr-1"
                >
                    Trước
                </button>
                <span className="btn btn-success btn-sm mr-1">
                    {page + 1} / {pageCount}
                </span>
                <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    disabled={page >= pageCount - 1}
                    className="btn btn-primary btn-sm"
                >
                    Sau
                </button>
            </div>
        </div>
    );
}

export function AdminNewsletterTab({ isAdmin }: { isAdmin: boolean }) {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 20;

    useEffect(() => {
        const t = setTimeout(() => {
            setAppliedSearch(searchText.trim());
            setPage(0);
        }, 250);
        return () => clearTimeout(t);
    }, [searchText]);

    const { data, isLoading } = useQuery({
        queryKey: [...QUERY_KEYS.adminSubscribers, page + 1, pageSize, statusFilter, appliedSearch],
        queryFn: () =>
            adminApi.getNewsletterSubscribers({
                page: page + 1,
                limit: pageSize,
                status: statusFilter,
                search: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const toggleMutation = useMutation({
        mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
            adminApi.updateSubscriberStatus(id, isActive),
        onSuccess: (updated) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminSubscribers });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            showToast(
                'success',
                `${updated.email} → ${updated.isActive ? 'Đang nhận tin' : 'Đã tạm ngừng'}.`,
            );
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Cập nhật thất bại.'),
    });

    const items = data?.items ?? [];
    const pageCount = Math.max(1, data?.totalPages ?? 1);

    return (
        <div role="tabpanel">
            <search>
                <form
                    className="row mb-3"
                    onSubmit={(e) => {
                        e.preventDefault();
                        setAppliedSearch(searchText.trim());
                        setPage(0);
                    }}
                >
                    <div className="col-md-4 mb-2">
                        <select
                            className="form-control form-control-sm"
                            aria-label="Lọc trạng thái đăng ký"
                            value={statusFilter}
                            onChange={(e) => {
                                setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
                                setPage(0);
                            }}
                        >
                            <option value="all">Tất cả đăng ký</option>
                            <option value="active">Đang hoạt động</option>
                            <option value="inactive">Đã hủy / Tạm ngừng</option>
                        </select>
                    </div>
                    <div className="col-md-8 mb-2">
                        <input
                            type="search"
                            className="form-control form-control-sm"
                            placeholder="Tìm địa chỉ email..."
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                        />
                    </div>
                </form>
            </search>

            <div
                className="table-responsive"
                role="region"
                aria-label="Newsletter Subscribers Table"
                tabIndex={0}
            >
                <table className="table table-bordered table-sm">
                    <thead>
                        <tr>
                            <th>Email</th>
                            <th>Trạng thái</th>
                            <th>Ngày đăng ký</th>
                            <th>IP</th>
                            <th>Thao tác</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={5} className="text-center">
                                    Đang tải danh sách đăng ký...
                                </td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="text-center text-muted">
                                    Chưa có email đăng ký bản tin nào.
                                </td>
                            </tr>
                        ) : (
                            items.map((sub) => (
                                <tr key={sub.id}>
                                    <td className="font-weight-bold">{sub.email}</td>
                                    <td>
                                        <span
                                            className={`badge ${
                                                sub.isActive ? 'badge-success' : 'badge-secondary'
                                            }`}
                                        >
                                            {sub.isActive ? 'Đang bật' : 'Tạm ngừng'}
                                        </span>
                                    </td>
                                    <td>{formatOrderDateTimeVi(sub.createdAt)}</td>
                                    <td className="text-muted small">{sub.ipAddress || '-'}</td>
                                    <td>
                                        <button
                                            type="button"
                                            className={`btn btn-xs ${
                                                sub.isActive
                                                    ? 'btn-outline-warning'
                                                    : 'btn-outline-success'
                                            }`}
                                            disabled={!isAdmin || toggleMutation.isPending}
                                            onClick={() =>
                                                toggleMutation.mutate({
                                                    id: sub.id,
                                                    isActive: !sub.isActive,
                                                })
                                            }
                                        >
                                            {sub.isActive ? 'Tạm ngừng' : 'Kích hoạt lại'}
                                        </button>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            <div className="card-header text-center">
                <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="btn btn-primary btn-sm mr-1"
                >
                    Trước
                </button>
                <span className="btn btn-success btn-sm mr-1">
                    {page + 1} / {pageCount}
                </span>
                <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    disabled={page >= pageCount - 1}
                    className="btn btn-primary btn-sm"
                >
                    Sau
                </button>
            </div>
        </div>
    );
}
