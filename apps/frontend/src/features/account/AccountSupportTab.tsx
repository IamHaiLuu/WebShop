'use client';

import React from 'react';
import Link from 'next/link';
import { ContactTicketStatus } from '@webshop/contracts';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { useMyContacts } from './useAccount';

const TICKET_META: Record<ContactTicketStatus, { label: string; badgeClass: string }> = {
    [ContactTicketStatus.NEW]: { label: 'Đã tiếp nhận', badgeClass: 'badge bg-warning text-dark' },
    [ContactTicketStatus.IN_PROGRESS]: {
        label: 'Đang xử lý',
        badgeClass: 'badge bg-info text-dark',
    },
    [ContactTicketStatus.RESOLVED]: { label: 'Đã giải quyết', badgeClass: 'badge bg-success' },
};

function formatViDateTime(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    });
}

export function AccountSupportTab() {
    const { data: contacts = [], isLoading, isError, error, refetch } = useMyContacts(true);

    return (
        <div className="account-form-wrap">
            <div className="login-form">
                <div className="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                    <div className="content mb-0">
                        <h4 className="title mb-1">Yêu cầu hỗ trợ & phản hồi từ Julie</h4>
                        <p className="mb-0">
                            Theo dõi trạng thái các tin nhắn bạn đã gửi qua trang Liên hệ.
                        </p>
                    </div>
                    <Link href="/contact" className="btn-theme px-3 py-2">
                        Gửi yêu cầu mới
                    </Link>
                </div>

                {isLoading ? (
                    <div className="py-4 text-center text-muted">
                        Đang tải lịch sử yêu cầu hỗ trợ...
                    </div>
                ) : isError ? (
                    <ListLoadErrorState
                        title="Không thể tải yêu cầu hỗ trợ"
                        error={error}
                        fallbackMessage="Đã xảy ra lỗi khi tải danh sách yêu cầu hỗ trợ của bạn."
                        onRetry={() => void refetch()}
                    />
                ) : contacts.length === 0 ? (
                    <div className="text-center py-4 text-muted">
                        Bạn chưa gửi yêu cầu hỗ trợ nào bằng email tài khoản này.
                    </div>
                ) : (
                    <div className="d-flex flex-column gap-3">
                        {contacts.map((c) => {
                            const meta =
                                TICKET_META[c.status] ?? TICKET_META[ContactTicketStatus.NEW];
                            return (
                                <div key={c.id} className="border rounded p-3">
                                    <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                                        <span className={meta.badgeClass}>{meta.label}</span>
                                        <small className="text-muted">
                                            Gửi lúc {formatViDateTime(c.createdAt)}
                                        </small>
                                    </div>
                                    <p className="mb-2">{c.message}</p>
                                    {c.staffNote && (
                                        <div className="alert alert-info py-2 px-3 mb-0 small">
                                            <strong>Phản hồi từ cửa hàng:</strong> {c.staffNote}
                                            {c.handledAt && (
                                                <div className="text-muted mt-1">
                                                    Cập nhật lúc {formatViDateTime(c.handledAt)}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
