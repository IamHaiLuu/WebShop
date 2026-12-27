'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    AdminOrderOverridePayload,
    OrderDto,
    OrderStatus,
    OrderSupportNotePayload,
    PaymentStatus,
    RoleCode,
} from '@webshop/contracts';
import { adminApi } from '../../../../services/admin.service';
import { QUERY_KEYS, useAuthSession } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';
import { AdminOrdersFilterBar } from '../../../../features/admin-orders/AdminOrdersFilterBar';
import { AdminOrdersTable } from '../../../../features/admin-orders/AdminOrdersTable';
import { AdminOrderDetailPanel } from '../../../../features/admin-orders/AdminOrderDetailPanel';
import {
    AdminOrderCancelDialog,
    AdminOrderRefundDialog,
} from '../../../../features/admin-orders/AdminOrderActionDialogs';

function downloadOrdersCsv(orders: OrderDto[]) {
    const headers = [
        'ID',
        'OrderCode',
        'Customer',
        'Email',
        'Address',
        'Country',
        'OrderStatus',
        'PaymentStatus',
        'TotalUSD',
        'ExternalTxnId',
        'CreatedAt',
    ];
    const escapeCell = (val: unknown) => {
        const s = String(val ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = orders.map((o) =>
        [
            o.id,
            o.orderCode,
            o.customerFullname,
            o.customerEmail,
            o.address,
            o.country ?? 'Vietnam',
            o.orderStatus,
            o.paymentStatus,
            o.totalAmount,
            o.vnpayTransactionId ?? '',
            o.createdAt,
        ]
            .map(escapeCell)
            .join(','),
    );
    const csv = `\uFEFF${headers.join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `julie-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

function AdminOrdersContent() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const searchParams = useSearchParams();
    const { data: session } = useAuthSession();
    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const initialOrderIdParam = searchParams?.get('orderId');
    const initialPaymentFilter = searchParams?.get('paymentStatus');
    const initialOrderFilter = searchParams?.get('orderStatus');

    const [activeTab, setActiveTab] = useState<'edit' | 'list'>(
        initialOrderIdParam && /^\d+$/.test(initialOrderIdParam) ? 'edit' : 'list',
    );
    const [selectedOrderId, setSelectedOrderId] = useState<number | null>(
        initialOrderIdParam && /^\d+$/.test(initialOrderIdParam)
            ? Number(initialOrderIdParam)
            : null,
    );
    const [orderStatusFilter, setOrderStatusFilter] = useState<OrderStatus | ''>(
        initialOrderFilter && Object.values(OrderStatus).includes(initialOrderFilter as OrderStatus)
            ? (initialOrderFilter as OrderStatus)
            : '',
    );
    const [paymentStatusFilter, setPaymentStatusFilter] = useState<PaymentStatus | ''>(
        initialPaymentFilter &&
            Object.values(PaymentStatus).includes(initialPaymentFilter as PaymentStatus)
            ? (initialPaymentFilter as PaymentStatus)
            : '',
    );
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 10;

    const [pendingCancelOrder, setPendingCancelOrder] = useState<OrderDto | null>(null);
    const [pendingRefundOrder, setPendingRefundOrder] = useState<OrderDto | null>(null);

    useEffect(() => {
        const timer = setTimeout(() => {
            const next = searchText.trim();
            setAppliedSearch((prev) => {
                if (prev !== next) {
                    setPage(0);
                }
                return next;
            });
        }, 250);
        return () => clearTimeout(timer);
    }, [searchText]);

    const {
        data: ordersData,
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: [
            ...QUERY_KEYS.adminOrders,
            page + 1,
            pageSize,
            orderStatusFilter,
            paymentStatusFilter,
            appliedSearch,
        ],
        queryFn: () =>
            adminApi.getAllOrders({
                page: page + 1,
                limit: pageSize,
                orderStatus: orderStatusFilter || undefined,
                paymentStatus: paymentStatusFilter || undefined,
                search: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const pagedOrders = ordersData?.items ?? [];
    const totalItems = ordersData?.totalItems ?? 0;
    const pageCount = Math.max(1, ordersData?.totalPages ?? 1);
    const safePage = Math.min(page, pageCount - 1);

    useEffect(() => {
        if (page > pageCount - 1) {
            setPage(Math.max(0, pageCount - 1));
        }
    }, [page, pageCount]);

    const orderFromCurrentPage = useMemo(
        () => pagedOrders.find((o) => o.id === selectedOrderId) ?? undefined,
        [pagedOrders, selectedOrderId],
    );

    const { data: selectedOrderDetail } = useQuery({
        queryKey: [...QUERY_KEYS.adminOrders, 'detail', selectedOrderId],
        queryFn: () => adminApi.getOrderDetail(selectedOrderId!),
        enabled: selectedOrderId !== null,
        initialData: orderFromCurrentPage,
    });

    const selectedOrder =
        selectedOrderId !== null ? (selectedOrderDetail ?? orderFromCurrentPage ?? null) : null;

    const transitionMutation = useMutation({
        mutationFn: ({ orderId, nextStatus }: { orderId: number; nextStatus: OrderStatus }) =>
            adminApi.updateOrderStatus(orderId, nextStatus),
        onSuccess: (updatedOrder) => {
            queryClient.setQueryData(
                [...QUERY_KEYS.adminOrders, 'detail', updatedOrder.id],
                updatedOrder,
            );
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
            setSelectedOrderId(updatedOrder.id);
            showToast(
                'success',
                `Đã cập nhật đơn ${updatedOrder.orderCode} sang ${updatedOrder.orderStatus} (thanh toán: ${updatedOrder.paymentStatus}).`,
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Không thể cập nhật trạng thái đơn hàng.';
            showToast('error', msg);
        },
    });

    const refundMutation = useMutation({
        mutationFn: ({
            orderId,
            externalRefundTransactionId,
            reason,
        }: {
            orderId: number;
            externalRefundTransactionId?: string;
            reason?: string;
        }) =>
            adminApi.confirmOrderRefund(orderId, {
                externalRefundTransactionId: externalRefundTransactionId || undefined,
                reason: reason || undefined,
            }),
        onSuccess: (updatedOrder) => {
            queryClient.setQueryData(
                [...QUERY_KEYS.adminOrders, 'detail', updatedOrder.id],
                updatedOrder,
            );
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
            setSelectedOrderId(updatedOrder.id);
            showToast(
                'success',
                `Đã xác nhận hoàn tiền đơn ${updatedOrder.orderCode} -> trạng thái ${updatedOrder.paymentStatus}.`,
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Chưa thể xác nhận hoàn tiền (đơn vẫn ở trạng thái REFUND_PENDING).';
            showToast('error', msg);
        },
    });

    const adminOverrideMutation = useMutation({
        mutationFn: ({
            orderId,
            payload,
        }: {
            orderId: number;
            payload: AdminOrderOverridePayload;
        }) => adminApi.adminOverrideOrder(orderId, payload),
        onSuccess: (updatedOrder) => {
            queryClient.setQueryData(
                [...QUERY_KEYS.adminOrders, 'detail', updatedOrder.id],
                updatedOrder,
            );
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventorySummary });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventoryTx });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
            setSelectedOrderId(updatedOrder.id);
            showToast(
                'success',
                `ADMIN đã lưu can thiệp ngoại lệ cho đơn ${updatedOrder.orderCode} (${updatedOrder.orderStatus} / ${updatedOrder.paymentStatus}).`,
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Không thể lưu can thiệp ngoại lệ đơn hàng.';
            showToast('error', msg);
        },
    });

    const supportNoteMutation = useMutation({
        mutationFn: ({ orderId, payload }: { orderId: number; payload: OrderSupportNotePayload }) =>
            adminApi.updateOrderSupportNote(orderId, payload),
        onSuccess: (updatedOrder) => {
            queryClient.setQueryData(
                [...QUERY_KEYS.adminOrders, 'detail', updatedOrder.id],
                updatedOrder,
            );
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
            showToast(
                'success',
                `Đã lưu ghi chú vận hành / mã vận đơn cho ${updatedOrder.orderCode}.`,
            );
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể lưu ghi chú đơn hàng.',
            );
        },
    });

    const handleInspectOrder = (order: OrderDto) => {
        setSelectedOrderId(order.id);
        setActiveTab('edit');
    };

    const requestStatusTransition = (order: OrderDto, targetStatus: OrderStatus) => {
        if (targetStatus === OrderStatus.CANCELLED) {
            setPendingCancelOrder(order);
            return;
        }
        transitionMutation.mutate({ orderId: order.id, nextStatus: targetStatus });
    };

    return (
        <div className="page-content-wrapper">
            <style>{`
                dialog.admin-confirm-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 560px;
                    width: calc(100% - 32px);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
                }
                dialog.admin-confirm-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.admin-confirm-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.45);
                }
            `}</style>

            <AdminOrderCancelDialog
                order={pendingCancelOrder}
                onConfirmCancel={(order) =>
                    transitionMutation.mutate({
                        orderId: order.id,
                        nextStatus: OrderStatus.CANCELLED,
                    })
                }
                onDismiss={() => setPendingCancelOrder(null)}
            />

            <AdminOrderRefundDialog
                order={pendingRefundOrder}
                onConfirmRefund={(payload) => refundMutation.mutate(payload)}
                onDismiss={() => setPendingRefundOrder(null)}
            />

            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <a href="/admin">Julie</a>
                                    </li>
                                    <li className="breadcrumb-item active">Orders</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Orders</h4>
                        </div>
                    </div>
                </div>

                <nav className="d-flex flex-wrap justify-content-between align-items-center">
                    <div className="nav nav-tabs" id="nav-tab" role="tablist">
                        <a
                            href="#edit"
                            className={`nav-link ${activeTab === 'edit' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'edit'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('edit');
                            }}
                        >
                            EDITION
                        </a>
                        <a
                            href="#list"
                            className={`nav-link ${activeTab === 'list' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'list'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('list');
                            }}
                        >
                            LISTS ({totalItems})
                        </a>
                    </div>
                    {activeTab === 'list' && pagedOrders.length > 0 && (
                        <button
                            type="button"
                            className="btn btn-sm btn-outline-success mb-1"
                            onClick={() => downloadOrdersCsv(pagedOrders)}
                        >
                            <i className="fas fa-file-csv mr-1" aria-hidden="true"></i>
                            Xuất CSV trang này
                        </button>
                    )}
                </nav>

                <div className="tab-content" id="nav-tabContent">
                    {activeTab === 'edit' ? (
                        <AdminOrderDetailPanel
                            selectedOrder={selectedOrder}
                            isAdmin={isAdmin}
                            isTransitionPending={transitionMutation.isPending}
                            isRefundPendingAction={refundMutation.isPending}
                            isOverridePending={adminOverrideMutation.isPending}
                            isSupportNotePending={supportNoteMutation.isPending}
                            onSwitchToList={() => setActiveTab('list')}
                            onRequestStatusTransition={requestStatusTransition}
                            onOpenRefundDialog={(order) => setPendingRefundOrder(order)}
                            onSubmitAdminOverride={(orderId, payload) =>
                                adminOverrideMutation.mutate({ orderId, payload })
                            }
                            onSubmitSupportNote={(orderId, payload) =>
                                supportNoteMutation.mutate({ orderId, payload })
                            }
                        />
                    ) : (
                        <div className="tab-pane fade show active" id="list" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-12 py-3">
                                    <AdminOrdersFilterBar
                                        orderStatusFilter={orderStatusFilter}
                                        paymentStatusFilter={paymentStatusFilter}
                                        searchText={searchText}
                                        onOrderStatusChange={(next) => {
                                            setOrderStatusFilter(next);
                                            setPage(0);
                                        }}
                                        onPaymentStatusChange={(next) => {
                                            setPaymentStatusFilter(next);
                                            setPage(0);
                                        }}
                                        onSearchTextChange={(next) => {
                                            setSearchText(next);
                                            setPage(0);
                                        }}
                                        onSearchSubmit={() => {
                                            setAppliedSearch(searchText.trim());
                                            setPage(0);
                                        }}
                                    />

                                    <AdminOrdersTable
                                        orders={pagedOrders}
                                        hasData={Boolean(ordersData)}
                                        isLoading={isLoading}
                                        isError={isError}
                                        error={error}
                                        safePage={safePage}
                                        pageCount={pageCount}
                                        totalItems={totalItems}
                                        isTransitionPending={transitionMutation.isPending}
                                        isRefundPendingAction={refundMutation.isPending}
                                        onRetry={() => void refetch()}
                                        onPageChange={(nextPage) => setPage(nextPage)}
                                        onInspectOrder={handleInspectOrder}
                                        onRequestStatusTransition={requestStatusTransition}
                                        onOpenRefundDialog={(order) => setPendingRefundOrder(order)}
                                    />
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function AdminOrdersPage() {
    return (
        <Suspense fallback={<div className="p-5 text-center text-muted">Đang tải đơn hàng...</div>}>
            <AdminOrdersContent />
        </Suspense>
    );
}
