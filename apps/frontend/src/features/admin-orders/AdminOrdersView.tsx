'use client';

import React from 'react';
import Link from 'next/link';
import { AdminOrdersFilterBar } from './AdminOrdersFilterBar';
import { AdminOrdersTable } from './AdminOrdersTable';
import { AdminOrderDetailPanel } from './AdminOrderDetailPanel';
import { AdminOrderCancelDialog, AdminOrderRefundDialog } from './AdminOrderActionDialogs';
import { useAdminOrdersController } from './useAdminOrdersController';

export function AdminOrdersView() {
    const {
        isAdmin,
        activeTab,
        setActiveTab,
        orderStatusFilter,
        setOrderStatusFilter,
        paymentStatusFilter,
        setPaymentStatusFilter,
        searchText,
        setSearchText,
        submitSearchNow,
        ordersData,
        pagedOrders,
        totalItems,
        pageCount,
        safePage,
        setPage,
        isLoading,
        isError,
        error,
        refetch,
        selectedOrder,
        pendingCancelOrder,
        setPendingCancelOrder,
        pendingRefundOrder,
        setPendingRefundOrder,
        handleInspectOrder,
        requestStatusTransition,
        confirmCancelOrder,
        confirmRefundOrder,
        submitAdminOverride,
        submitSupportNote,
        isTransitionPending,
        isRefundPendingAction,
        isOverridePending,
        isSupportNotePending,
        exportCurrentPageCsv,
    } = useAdminOrdersController();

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
                onConfirmCancel={confirmCancelOrder}
                onDismiss={() => setPendingCancelOrder(null)}
            />

            <AdminOrderRefundDialog
                order={pendingRefundOrder}
                onConfirmRefund={confirmRefundOrder}
                onDismiss={() => setPendingRefundOrder(null)}
            />

            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <Link href="/admin">Julie</Link>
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
                            onClick={exportCurrentPageCsv}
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
                            isTransitionPending={isTransitionPending}
                            isRefundPendingAction={isRefundPendingAction}
                            isOverridePending={isOverridePending}
                            isSupportNotePending={isSupportNotePending}
                            onSwitchToList={() => setActiveTab('list')}
                            onRequestStatusTransition={requestStatusTransition}
                            onOpenRefundDialog={(order) => setPendingRefundOrder(order)}
                            onSubmitAdminOverride={submitAdminOverride}
                            onSubmitSupportNote={submitSupportNote}
                        />
                    ) : (
                        <div className="tab-pane fade show active" id="list" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-12 py-3">
                                    <AdminOrdersFilterBar
                                        orderStatusFilter={orderStatusFilter}
                                        paymentStatusFilter={paymentStatusFilter}
                                        searchText={searchText}
                                        onOrderStatusChange={setOrderStatusFilter}
                                        onPaymentStatusChange={setPaymentStatusFilter}
                                        onSearchTextChange={setSearchText}
                                        onSearchSubmit={submitSearchNow}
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
                                        isTransitionPending={isTransitionPending}
                                        isRefundPendingAction={isRefundPendingAction}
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
