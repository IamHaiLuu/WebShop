'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AuditLogDto } from '@webshop/contracts';
import { adminApi } from '../../services/admin.service';
import { QUERY_KEYS } from '../../hooks/use-shop-queries';
import { formatOrderDateTimeVi } from '../admin-orders/order-admin-meta';

function downloadAuditCsv(logs: AuditLogDto[]) {
    const headers = ['Timestamp', 'Actor', 'IP', 'Action', 'EntityType', 'EntityId', 'Metadata'];
    const esc = (v: unknown) => {
        const s = String(v ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = logs.map((l) =>
        [
            l.createdAt,
            l.actorUsername ?? 'System',
            l.ipAddress ?? '',
            l.action,
            l.entityType,
            l.entityId ?? '',
            l.metadata ? JSON.stringify(l.metadata) : '',
        ]
            .map(esc)
            .join(','),
    );
    const blob = new Blob([`\uFEFF${headers.join(',')}\n${rows.join('\n')}`], {
        type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `julie-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

export function AdminAuditLogsTab() {
    const [entityType, setEntityType] = useState('');
    const [actionFilter, setActionFilter] = useState('');
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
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
        queryKey: [
            ...QUERY_KEYS.adminAuditLogs,
            page + 1,
            pageSize,
            entityType,
            actionFilter,
            appliedSearch,
            fromDate,
            toDate,
        ],
        queryFn: () =>
            adminApi.getAuditLogs({
                page: page + 1,
                limit: pageSize,
                entityType: entityType || undefined,
                action: actionFilter || undefined,
                search: appliedSearch || undefined,
                fromDate: fromDate || undefined,
                toDate: toDate || undefined,
            }),
        placeholderData: (prev) => prev,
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
                    <div className="col-md-2 mb-2">
                        <select
                            className="form-control form-control-sm"
                            aria-label="Lọc đối tượng"
                            value={entityType}
                            onChange={(e) => {
                                setEntityType(e.target.value);
                                setPage(0);
                            }}
                        >
                            <option value="">Tất cả đối tượng</option>
                            <option value="Order">Order</option>
                            <option value="Product">Product</option>
                            <option value="Category">Category</option>
                            <option value="User">User</option>
                            <option value="UserRole">UserRole</option>
                            <option value="Payment">Payment</option>
                            <option value="Inventory">Inventory</option>
                            <option value="ContactMessage">ContactMessage</option>
                            <option value="NewsletterSubscriber">NewsletterSubscriber</option>
                            <option value="System">System</option>
                        </select>
                    </div>
                    <div className="col-md-2 mb-2">
                        <input
                            type="text"
                            className="form-control form-control-sm"
                            placeholder="Mã hành động (VD: ADMIN_)"
                            value={actionFilter}
                            onChange={(e) => {
                                setActionFilter(e.target.value);
                                setPage(0);
                            }}
                        />
                    </div>
                    <div className="col-md-2 mb-2">
                        <input
                            type="date"
                            className="form-control form-control-sm"
                            aria-label="Từ ngày"
                            value={fromDate}
                            onChange={(e) => {
                                setFromDate(e.target.value);
                                setPage(0);
                            }}
                        />
                    </div>
                    <div className="col-md-2 mb-2">
                        <input
                            type="date"
                            className="form-control form-control-sm"
                            aria-label="Đến ngày"
                            value={toDate}
                            onChange={(e) => {
                                setToDate(e.target.value);
                                setPage(0);
                            }}
                        />
                    </div>
                    <div className="col-md-4 mb-2">
                        <div className="input-group input-group-sm">
                            <input
                                type="search"
                                className="form-control"
                                placeholder="Tìm username, entity ID, IP..."
                                value={searchText}
                                onChange={(e) => setSearchText(e.target.value)}
                            />
                            <div className="input-group-append">
                                <button type="submit" className="btn btn-primary">
                                    Lọc
                                </button>
                                <button
                                    type="button"
                                    className="btn btn-outline-success"
                                    disabled={items.length === 0}
                                    onClick={() => downloadAuditCsv(items)}
                                >
                                    CSV
                                </button>
                            </div>
                        </div>
                    </div>
                </form>
            </search>

            <div
                className="table-responsive"
                role="region"
                aria-label="System Audit Logs Table"
                tabIndex={0}
            >
                <table className="table table-bordered table-sm">
                    <thead>
                        <tr>
                            <th>Thời gian</th>
                            <th>Người thao tác / IP</th>
                            <th>Hành động</th>
                            <th>Đối tượng</th>
                            <th>Metadata (Trước / Sau / Lý do)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={5} className="text-center">
                                    Đang tải nhật ký kiểm toán...
                                </td>
                            </tr>
                        ) : items.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="text-center text-muted">
                                    Không có nhật ký kiểm toán phù hợp bộ lọc.
                                </td>
                            </tr>
                        ) : (
                            items.map((log) => (
                                <tr key={log.id}>
                                    <td className="text-nowrap">
                                        {formatOrderDateTimeVi(log.createdAt)}
                                    </td>
                                    <td>
                                        <div className="font-weight-bold">
                                            {log.actorUsername || 'System'}
                                        </div>
                                        {log.ipAddress && (
                                            <div className="text-muted font-12">
                                                {log.ipAddress}
                                            </div>
                                        )}
                                    </td>
                                    <td>
                                        <span
                                            className={`badge ${
                                                log.action.startsWith('ADMIN_')
                                                    ? 'badge-danger'
                                                    : log.action.includes('FAILED') ||
                                                        log.action.includes('MISMATCH')
                                                      ? 'badge-warning'
                                                      : 'badge-primary'
                                            }`}
                                        >
                                            {log.action}
                                        </span>
                                    </td>
                                    <td className="text-nowrap">
                                        {log.entityType === 'Order' &&
                                        log.entityId &&
                                        /^\d+$/.test(log.entityId) ? (
                                            <Link
                                                href={`/admin/orders?orderId=${log.entityId}`}
                                                className="text-primary font-weight-bold"
                                            >
                                                Order #{log.entityId}
                                            </Link>
                                        ) : (
                                            <>
                                                {log.entityType}
                                                {log.entityId ? ` #${log.entityId}` : ''}
                                            </>
                                        )}
                                    </td>
                                    <td style={{ maxWidth: 420 }}>
                                        {log.metadata ? (
                                            <details>
                                                <summary className="small text-primary">
                                                    {typeof log.metadata.overrideReason === 'string'
                                                        ? `Lý do: ${log.metadata.overrideReason}`
                                                        : typeof log.metadata.note === 'string'
                                                          ? `Ghi chú: ${log.metadata.note}`
                                                          : 'Xem chi tiết JSON'}
                                                </summary>
                                                <pre
                                                    className="bg-light p-2 mt-1 mb-0 small"
                                                    style={{
                                                        maxHeight: 200,
                                                        overflow: 'auto',
                                                        whiteSpace: 'pre-wrap',
                                                    }}
                                                >
                                                    {JSON.stringify(log.metadata, null, 2)}
                                                </pre>
                                            </details>
                                        ) : (
                                            <span className="text-muted">-</span>
                                        )}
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
                    onClick={() => setPage(0)}
                    disabled={page === 0}
                    className="btn btn-danger mr-1"
                    aria-label="First page"
                >
                    <i className="fas fa-step-backward"></i>
                </button>
                <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={page === 0}
                    className="btn btn-primary mr-1"
                    aria-label="Previous page"
                >
                    <i className="fas fa-chevron-left"></i>
                </button>
                <button type="button" className="btn btn-success mr-1">
                    {page + 1} of {pageCount} ({data?.totalItems ?? 0} bản ghi)
                </button>
                <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    disabled={page >= pageCount - 1}
                    className="btn btn-primary mr-1"
                    aria-label="Next page"
                >
                    <i className="fas fa-chevron-right"></i>
                </button>
                <button
                    type="button"
                    onClick={() => setPage(pageCount - 1)}
                    disabled={page >= pageCount - 1}
                    className="btn btn-danger"
                    aria-label="Last page"
                >
                    <i className="fas fa-step-forward"></i>
                </button>
            </div>
        </div>
    );
}
