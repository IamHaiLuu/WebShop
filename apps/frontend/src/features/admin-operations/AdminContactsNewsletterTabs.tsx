'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminContactMessageDto, ContactTicketStatus } from '@webshop/contracts';
import { adminApi } from '../../services/admin.service';
import { QUERY_KEYS } from '../../hooks/use-shop-queries';
import { useToastStore } from '../../stores/toast.store';
import { ApiClientError } from '../../lib/api-client';
import { formatOrderDateTimeVi } from '../admin-orders/order-admin-meta';

const TICKET_STATUS_META: Record<ContactTicketStatus, { label: string; badge: string }> = {
    [ContactTicketStatus.NEW]: { label: 'Mới tiếp nhận', badge: 'badge badge-danger' },
    [ContactTicketStatus.IN_PROGRESS]: { label: 'Đang xử lý', badge: 'badge badge-warning' },
    [ContactTicketStatus.RESOLVED]: { label: 'Đã giải quyết', badge: 'badge badge-success' },
};

export function AdminContactsTab({ isAdmin }: { isAdmin: boolean }) {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const [statusFilter, setStatusFilter] = useState<'all' | ContactTicketStatus>('all');
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 15;

    const [activeTicket, setActiveTicket] = useState<AdminContactMessageDto | null>(null);
    const [ticketStatus, setTicketStatus] = useState<ContactTicketStatus>(
        ContactTicketStatus.IN_PROGRESS,
    );
    const [ticketNote, setTicketNote] = useState('');
    const dialogRef = useRef<HTMLDialogElement>(null);
    const dialogTitleId = useId();

    useEffect(() => {
        const t = setTimeout(() => {
            setAppliedSearch(searchText.trim());
            setPage(0);
        }, 250);
        return () => clearTimeout(t);
    }, [searchText]);

    useEffect(() => {
        const d = dialogRef.current;
        if (!d) return;
        if (activeTicket && !d.open) d.showModal();
        else if (!activeTicket && d.open) d.close();
    }, [activeTicket]);

    const { data, isLoading } = useQuery({
        queryKey: [...QUERY_KEYS.adminContacts, page + 1, pageSize, statusFilter, appliedSearch],
        queryFn: () =>
            adminApi.getContactMessages({
                page: page + 1,
                limit: pageSize,
                status: statusFilter,
                search: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const updateTicketMutation = useMutation({
        mutationFn: () => {
            if (!activeTicket) throw new Error('Chưa chọn yêu cầu liên hệ.');
            return adminApi.updateContactTicket(activeTicket.id, {
                status: ticketStatus,
                staffNote: ticketNote.trim() || null,
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminContacts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
            setActiveTicket(null);
            showToast('success', 'Đã cập nhật trạng thái & ghi chú xử lý yêu cầu khách hàng.');
        },
        onError: (err: unknown) =>
            showToast('error', err instanceof ApiClientError ? err.message : 'Cập nhật thất bại.'),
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

    const openTicketModal = (msg: AdminContactMessageDto) => {
        setActiveTicket(msg);
        setTicketStatus(
            msg.status === ContactTicketStatus.NEW ? ContactTicketStatus.IN_PROGRESS : msg.status,
        );
        setTicketNote(msg.staffNote ?? '');
    };

    const items = data?.items ?? [];
    const pageCount = Math.max(1, data?.totalPages ?? 1);

    return (
        <div role="tabpanel">
            <style>{`
                dialog.admin-ticket-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 540px;
                    width: calc(100% - 32px);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
                }
                dialog.admin-ticket-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.admin-ticket-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.45);
                }
            `}</style>

            <dialog
                ref={dialogRef}
                className="admin-ticket-dialog"
                aria-labelledby={dialogTitleId}
                onClose={() => setActiveTicket(null)}
            >
                {activeTicket && (
                    <form
                        className="p-4"
                        onSubmit={(e) => {
                            e.preventDefault();
                            updateTicketMutation.mutate();
                        }}
                    >
                        <h1 id={dialogTitleId} className="h5 mb-2">
                            Xử lý yêu cầu hỗ trợ — {activeTicket.name}
                        </h1>
                        <div className="small text-muted mb-2">
                            {activeTicket.email}{' '}
                            {activeTicket.phone ? `· ${activeTicket.phone}` : ''}
                        </div>
                        <div className="alert alert-light border small mb-3">
                            <strong>Nội dung khách gửi:</strong>
                            <div className="mt-1" style={{ whiteSpace: 'pre-wrap' }}>
                                {activeTicket.message}
                            </div>
                        </div>

                        <div className="form-group">
                            <label htmlFor="ticket-status">Trạng thái xử lý</label>
                            <select
                                id="ticket-status"
                                className="form-control form-control-sm"
                                value={ticketStatus}
                                onChange={(e) =>
                                    setTicketStatus(e.target.value as ContactTicketStatus)
                                }
                            >
                                <option value={ContactTicketStatus.NEW}>Mới tiếp nhận (NEW)</option>
                                <option value={ContactTicketStatus.IN_PROGRESS}>
                                    Đang xử lý (IN_PROGRESS)
                                </option>
                                <option value={ContactTicketStatus.RESOLVED}>
                                    Đã giải quyết (RESOLVED)
                                </option>
                            </select>
                        </div>

                        <div className="form-group">
                            <label htmlFor="ticket-note">
                                Ghi chú xử lý / Kết quả hỗ trợ khách hàng
                            </label>
                            <textarea
                                id="ticket-note"
                                rows={3}
                                className="form-control form-control-sm"
                                placeholder="VD: Đã gọi điện hướng dẫn khách theo dõi đơn WS-... và xác nhận giao hàng."
                                value={ticketNote}
                                autoFocus
                                onChange={(e) => setTicketNote(e.target.value)}
                            />
                        </div>

                        <div className="d-flex justify-content-end">
                            <button
                                type="button"
                                className="btn btn-sm btn-secondary mr-2"
                                onClick={() => setActiveTicket(null)}
                            >
                                Đóng
                            </button>
                            <button
                                type="submit"
                                className="btn btn-sm btn-primary"
                                disabled={updateTicketMutation.isPending}
                            >
                                {updateTicketMutation.isPending
                                    ? 'Đang lưu...'
                                    : 'Lưu trạng thái hỗ trợ'}
                            </button>
                        </div>
                    </form>
                )}
            </dialog>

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
                            aria-label="Lọc trạng thái yêu cầu liên hệ"
                            value={statusFilter}
                            onChange={(e) => {
                                setStatusFilter(e.target.value as 'all' | ContactTicketStatus);
                                setPage(0);
                            }}
                        >
                            <option value="all">Tất cả yêu cầu liên hệ</option>
                            <option value={ContactTicketStatus.NEW}>Mới tiếp nhận (NEW)</option>
                            <option value={ContactTicketStatus.IN_PROGRESS}>
                                Đang xử lý (IN_PROGRESS)
                            </option>
                            <option value={ContactTicketStatus.RESOLVED}>
                                Đã giải quyết (RESOLVED)
                            </option>
                        </select>
                    </div>
                    <div className="col-md-8 mb-2">
                        <input
                            type="search"
                            className="form-control form-control-sm"
                            placeholder="Tìm theo tên, email, SĐT, nội dung hoặc ghi chú xử lý..."
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                        />
                    </div>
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
                            <th>Trạng thái</th>
                            <th>Nội dung &amp; Ghi chú hỗ trợ</th>
                            <th>Thao tác</th>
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
                                    Chưa có tin nhắn liên hệ nào phù hợp.
                                </td>
                            </tr>
                        ) : (
                            items.map((msg) => {
                                const meta =
                                    TICKET_STATUS_META[msg.status] ??
                                    TICKET_STATUS_META[ContactTicketStatus.NEW];
                                return (
                                    <tr key={msg.id}>
                                        <td className="text-nowrap">
                                            {formatOrderDateTimeVi(msg.createdAt)}
                                        </td>
                                        <td>
                                            <div className="font-weight-bold">{msg.name}</div>
                                            <div className="small">{msg.email}</div>
                                            {msg.phone && (
                                                <div className="small text-muted">{msg.phone}</div>
                                            )}
                                        </td>
                                        <td className="text-nowrap">
                                            <span className={meta.badge}>{meta.label}</span>
                                            {msg.handledAt && (
                                                <div className="font-12 text-muted mt-1">
                                                    Cập nhật: {formatOrderDateTimeVi(msg.handledAt)}
                                                </div>
                                            )}
                                        </td>
                                        <td style={{ maxWidth: 420 }}>
                                            <div style={{ whiteSpace: 'pre-wrap' }}>
                                                {msg.message}
                                            </div>
                                            {msg.staffNote && (
                                                <div className="small text-primary mt-1 border-top pt-1">
                                                    <strong>Ghi chú CSKH:</strong> {msg.staffNote}
                                                </div>
                                            )}
                                        </td>
                                        <td className="text-center text-nowrap">
                                            <button
                                                type="button"
                                                className="btn btn-xs btn-primary mr-1"
                                                onClick={() => openTicketModal(msg)}
                                            >
                                                Xử lý
                                            </button>
                                            {isAdmin && (
                                                <button
                                                    type="button"
                                                    className="btn btn-xs btn-danger"
                                                    disabled={deleteMutation.isPending}
                                                    onClick={() => deleteMutation.mutate(msg.id)}
                                                    aria-label={`Delete message from ${msg.name}`}
                                                >
                                                    <i className="fas fa-trash"></i>
                                                </button>
                                            )}
                                        </td>
                                    </tr>
                                );
                            })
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
