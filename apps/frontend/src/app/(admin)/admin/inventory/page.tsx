'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { InventoryTxType, ProductDto, RoleCode } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { adminApi } from '../../../../services/admin.service';
import { QUERY_KEYS, useAuthSession, useCategories } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';
import { handleProductImageError } from '../../../../lib/media-url';
import { formatOrderDateTimeVi } from '../../../../features/admin-orders/order-admin-meta';

const TX_TYPE_BADGE: Record<InventoryTxType, string> = {
    [InventoryTxType.INITIAL_SEED]: 'badge badge-secondary',
    [InventoryTxType.RESERVE]: 'badge badge-warning',
    [InventoryTxType.COMMIT]: 'badge badge-primary',
    [InventoryTxType.RELEASE]: 'badge badge-info',
    [InventoryTxType.ADMIN_ADJUST]: 'badge badge-danger',
};

export default function AdminInventoryPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const [activeTab, setActiveTab] = useState<'stock' | 'ledger'>('stock');

    // Stock tab filters
    const [stockStatus, setStockStatus] = useState<'all' | 'low' | 'out' | 'hidden' | 'deleted'>(
        'all',
    );
    const [categoryId, setCategoryId] = useState('');
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [stockPage, setStockPage] = useState(0);
    const stockPageSize = 15;

    // Ledger tab filters
    const [txTypeFilter, setTxTypeFilter] = useState<InventoryTxType | ''>('');
    const [txSearch, setTxSearch] = useState('');
    const [appliedTxSearch, setAppliedTxSearch] = useState('');
    const [txPage, setTxPage] = useState(0);
    const txPageSize = 20;

    // ADMIN Adjust dialog state
    const [adjustTarget, setAdjustTarget] = useState<ProductDto | null>(null);
    const [adjustMode, setAdjustMode] = useState<'DELTA' | 'SET'>('DELTA');
    const [adjustQty, setAdjustQty] = useState('0');
    const [adjustAvailable, setAdjustAvailable] = useState(true);
    const [adjustNote, setAdjustNote] = useState('');
    const [adjustError, setAdjustError] = useState<string | null>(null);
    const adjustDialogRef = useRef<HTMLDialogElement>(null);
    const dialogTitleId = useId();
    const dialogErrId = useId();

    useEffect(() => {
        const t = setTimeout(() => {
            setAppliedSearch(searchText.trim());
            setStockPage(0);
        }, 250);
        return () => clearTimeout(t);
    }, [searchText]);

    useEffect(() => {
        const t = setTimeout(() => {
            setAppliedTxSearch(txSearch.trim());
            setTxPage(0);
        }, 250);
        return () => clearTimeout(t);
    }, [txSearch]);

    useEffect(() => {
        const dialog = adjustDialogRef.current;
        if (!dialog) return;
        if (adjustTarget && !dialog.open) {
            dialog.showModal();
        } else if (!adjustTarget && dialog.open) {
            dialog.close();
        }
    }, [adjustTarget]);

    const { data: categories = [] } = useCategories();

    const { data: summary } = useQuery({
        queryKey: QUERY_KEYS.adminInventorySummary,
        queryFn: () => adminApi.getInventorySummary(),
    });

    const { data: stockData, isLoading: stockLoading } = useQuery({
        queryKey: [
            ...QUERY_KEYS.adminInventoryProducts,
            stockPage + 1,
            stockPageSize,
            stockStatus,
            categoryId,
            appliedSearch,
        ],
        queryFn: () =>
            adminApi.getAdminProducts({
                page: stockPage + 1,
                limit: stockPageSize,
                stockStatus,
                categoryId: categoryId || undefined,
                keyword: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const { data: txData, isLoading: txLoading } = useQuery({
        queryKey: [
            ...QUERY_KEYS.adminInventoryTx,
            txPage + 1,
            txPageSize,
            txTypeFilter,
            appliedTxSearch,
        ],
        queryFn: () =>
            adminApi.getInventoryTransactions({
                page: txPage + 1,
                limit: txPageSize,
                type: txTypeFilter || undefined,
                search: appliedTxSearch || undefined,
            }),
        enabled: activeTab === 'ledger',
        placeholderData: (prev) => prev,
    });

    const invalidateInventoryQueries = () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventorySummary });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventoryProducts });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventoryTx });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
    };

    const adjustMutation = useMutation({
        mutationFn: () => {
            if (!adjustTarget) throw new Error('Chưa chọn sản phẩm.');
            const qtyNum = Number(adjustQty);
            if (!Number.isInteger(qtyNum)) {
                throw new Error('Số lượng điều chỉnh phải là số nguyên.');
            }
            if (adjustMode === 'SET' && qtyNum < 0) {
                throw new Error('Số dư tồn kho tuyệt đối không được âm.');
            }
            if (adjustNote.trim().length < 3) {
                throw new Error('Vui lòng nhập lý do điều chỉnh tồn kho (tối thiểu 3 ký tự).');
            }
            return adminApi.adjustInventory({
                productId: adjustTarget.id,
                mode: adjustMode,
                quantity: qtyNum,
                note: adjustNote.trim(),
                available: adjustAvailable,
            });
        },
        onSuccess: (updated) => {
            invalidateInventoryQueries();
            setAdjustTarget(null);
            showToast(
                'success',
                `Đã điều chỉnh tồn kho "${updated.name}" → ${updated.quantity} (${updated.available ? 'Đang bán' : 'Tạm ẩn'}).`,
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : 'Điều chỉnh tồn kho thất bại.';
            setAdjustError(msg);
            showToast('error', msg);
        },
    });

    const restoreProductMutation = useMutation({
        mutationFn: (productId: number) => adminApi.restoreProduct(productId),
        onSuccess: (restored) => {
            invalidateInventoryQueries();
            showToast('success', `Đã khôi phục sản phẩm "${restored.name}" (#${restored.id}).`);
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể khôi phục sản phẩm.',
            );
        },
    });

    const releaseExpiredMutation = useMutation({
        mutationFn: () => adminApi.releaseExpiredReservations(),
        onSuccess: (res) => {
            invalidateInventoryQueries();
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminOrders });
            showToast(
                'success',
                res.releasedCount > 0
                    ? `Đã nhả tồn kho cho ${res.releasedCount} đơn hàng hết hạn giữ chỗ.`
                    : 'Không có đơn quá hạn nào cần giải phóng tồn kho.',
            );
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Lỗi khi nhả tồn kho quá hạn.',
            );
        },
    });

    const openAdjustDialog = (product: ProductDto) => {
        setAdjustTarget(product);
        setAdjustMode('DELTA');
        setAdjustQty('0');
        setAdjustAvailable(product.available);
        setAdjustNote('');
        setAdjustError(null);
    };

    const stockItems = stockData?.items ?? [];
    const stockPageCount = Math.max(1, stockData?.totalPages ?? 1);
    const txItems = txData?.items ?? [];
    const txPageCount = Math.max(1, txData?.totalPages ?? 1);

    return (
        <div className="page-content-wrapper">
            <style>{`
                dialog.admin-confirm-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 520px;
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

            <dialog
                ref={adjustDialogRef}
                className="admin-confirm-dialog"
                aria-labelledby={dialogTitleId}
                onClose={() => setAdjustTarget(null)}
            >
                {adjustTarget && (
                    <form
                        className="p-4"
                        onSubmit={(e) => {
                            e.preventDefault();
                            setAdjustError(null);
                            adjustMutation.mutate();
                        }}
                        noValidate
                    >
                        <h1 id={dialogTitleId} className="h5 mb-2">
                            Điều chỉnh tồn kho — #{adjustTarget.id} {adjustTarget.name}
                        </h1>
                        <p className="small text-muted mb-3">
                            Tồn kho hiện tại: <strong>{adjustTarget.quantity}</strong> · Trạng thái:{' '}
                            <strong>{adjustTarget.available ? 'Đang bán' : 'Tạm ẩn'}</strong>
                        </p>

                        <div className="form-group">
                            <label htmlFor="inv-mode">Chế độ điều chỉnh</label>
                            <select
                                id="inv-mode"
                                className="form-control form-control-sm"
                                value={adjustMode}
                                onChange={(e) => setAdjustMode(e.target.value as 'DELTA' | 'SET')}
                            >
                                <option value="DELTA">
                                    Cộng / Trừ biến động (+/- so với hiện tại)
                                </option>
                                <option value="SET">
                                    Đặt số dư tồn kho tuyệt đối (Kiểm kê kho)
                                </option>
                            </select>
                        </div>

                        <div className="form-group">
                            <label htmlFor="inv-qty">
                                {adjustMode === 'DELTA'
                                    ? 'Số lượng thay đổi (VD: +10 hoặc -2)'
                                    : 'Số dư tồn kho mới (>= 0)'}
                            </label>
                            <input
                                id="inv-qty"
                                type="number"
                                step="1"
                                className="form-control form-control-sm"
                                value={adjustQty}
                                autoFocus
                                onChange={(e) => {
                                    setAdjustError(null);
                                    setAdjustQty(e.target.value);
                                }}
                                required
                            />
                            {Number.isInteger(Number(adjustQty)) && (
                                <small className="form-text text-muted">
                                    Số dư dự kiến sau lưu:{' '}
                                    <strong>
                                        {adjustMode === 'SET'
                                            ? Number(adjustQty)
                                            : adjustTarget.quantity + Number(adjustQty)}
                                    </strong>
                                </small>
                            )}
                        </div>

                        <div className="form-group">
                            <div className="custom-control custom-checkbox">
                                <input
                                    type="checkbox"
                                    className="custom-control-input"
                                    id="inv-available"
                                    checked={adjustAvailable}
                                    onChange={(e) => setAdjustAvailable(e.target.checked)}
                                />
                                <label className="custom-control-label" htmlFor="inv-available">
                                    Hiển thị &amp; cho phép đặt mua trên Storefront (Available)
                                </label>
                            </div>
                        </div>

                        <div className="form-group">
                            <label htmlFor="inv-note">
                                Lý do kiểm kê / xử lý ngoại lệ{' '}
                                <span className="text-danger">*</span>
                            </label>
                            <input
                                id="inv-note"
                                type="text"
                                className="form-control form-control-sm"
                                placeholder="VD: Nhập lô mới, kiểm kê lệch thực tế, hủy hàng lỗi..."
                                value={adjustNote}
                                aria-invalid={Boolean(adjustError)}
                                aria-describedby={adjustError ? dialogErrId : undefined}
                                onChange={(e) => {
                                    setAdjustError(null);
                                    setAdjustNote(e.target.value);
                                }}
                                required
                            />
                        </div>

                        {adjustError && (
                            <div
                                id={dialogErrId}
                                role="alert"
                                className="alert alert-danger py-2 px-3 small"
                            >
                                {adjustError}
                            </div>
                        )}

                        <div className="d-flex justify-content-end mt-3">
                            <button
                                type="button"
                                className="btn btn-sm btn-secondary mr-2"
                                onClick={() => setAdjustTarget(null)}
                            >
                                Đóng
                            </button>
                            <button
                                type="submit"
                                className="btn btn-sm btn-primary"
                                disabled={adjustMutation.isPending}
                            >
                                {adjustMutation.isPending ? 'Đang lưu...' : 'Lưu điều chỉnh kho'}
                            </button>
                        </div>
                    </form>
                )}
            </dialog>

            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <Link href="/admin">Julie</Link>
                                    </li>
                                    <li className="breadcrumb-item active">Inventory</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Inventory &amp; Stock Control</h4>
                        </div>
                    </div>
                </div>

                {/* Summary KPI Row */}
                <div className="row">
                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3">
                                <div className="text-muted font-12">SKU hoạt động / Tổng tồn</div>
                                <h5 className="mb-1 mt-1">
                                    {summary?.activeSkuCount ?? 0} SKU ·{' '}
                                    <span className="text-primary">
                                        {summary?.totalStockUnits ?? 0}
                                    </span>
                                </h5>
                                <div className="font-12 text-muted">
                                    Đang ẩn: {summary?.hiddenProductCount ?? 0} · Xóa mềm:{' '}
                                    {summary?.deletedProductCount ?? 0}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3">
                                <div className="text-muted font-12">Sắp hết hàng (1–5)</div>
                                <h5 className="mb-1 mt-1 text-warning">
                                    {summary?.lowStockCount ?? 0} sản phẩm
                                </h5>
                                <button
                                    type="button"
                                    className="btn btn-link btn-sm p-0"
                                    onClick={() => {
                                        setActiveTab('stock');
                                        setStockStatus('low');
                                        setStockPage(0);
                                    }}
                                >
                                    Lọc danh sách sắp hết →
                                </button>
                            </div>
                        </div>
                    </div>
                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3">
                                <div className="text-muted font-12">Hết hàng (0)</div>
                                <h5 className="mb-1 mt-1 text-danger">
                                    {summary?.outOfStockCount ?? 0} sản phẩm
                                </h5>
                                <button
                                    type="button"
                                    className="btn btn-link btn-sm p-0 text-danger"
                                    onClick={() => {
                                        setActiveTab('stock');
                                        setStockStatus('out');
                                        setStockPage(0);
                                    }}
                                >
                                    Lọc danh sách hết hàng →
                                </button>
                            </div>
                        </div>
                    </div>
                    <div className="col-lg-3 col-md-6">
                        <div className="card">
                            <div className="card-body py-3 d-flex justify-content-between align-items-center">
                                <div>
                                    <div className="text-muted font-12">Đơn quá hạn giữ chỗ</div>
                                    <h5 className="mb-1 mt-1 text-info">
                                        {summary?.expiredReservationOrderCount ?? 0} đơn
                                    </h5>
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-sm btn-warning"
                                    disabled={releaseExpiredMutation.isPending}
                                    onClick={() => releaseExpiredMutation.mutate()}
                                >
                                    <i className="fas fa-unlock mr-1" aria-hidden="true"></i>
                                    Nhả kho
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                {!isAdmin && (
                    <div className="alert alert-warning mb-3">
                        Chế độ chỉ xem cho điều chỉnh ngoại lệ: Chỉ quyền <strong>ADMIN</strong> mới
                        được điều chỉnh tồn kho trực tiếp hoặc khôi phục sản phẩm đã xóa mềm.
                    </div>
                )}

                <nav>
                    <div className="nav nav-tabs" role="tablist">
                        <a
                            href="#stock"
                            className={`nav-link ${activeTab === 'stock' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'stock'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('stock');
                            }}
                        >
                            STOCK CONTROL ({stockData?.totalItems ?? 0})
                        </a>
                        <a
                            href="#ledger"
                            className={`nav-link ${activeTab === 'ledger' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'ledger'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('ledger');
                            }}
                        >
                            INVENTORY LEDGER
                        </a>
                    </div>
                </nav>

                <div className="tab-content bg-white p-3">
                    {activeTab === 'stock' ? (
                        <div role="tabpanel">
                            <search>
                                <form
                                    className="row mb-3"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        setAppliedSearch(searchText.trim());
                                        setStockPage(0);
                                    }}
                                >
                                    <div className="col-md-3 mb-2">
                                        <select
                                            className="form-control form-control-sm"
                                            aria-label="Lọc trạng thái kho"
                                            value={stockStatus}
                                            onChange={(e) => {
                                                setStockStatus(
                                                    e.target.value as
                                                        | 'all'
                                                        | 'low'
                                                        | 'out'
                                                        | 'hidden'
                                                        | 'deleted',
                                                );
                                                setStockPage(0);
                                            }}
                                        >
                                            <option value="all">
                                                Tất cả sản phẩm đang lưu hành
                                            </option>
                                            <option value="low">Sắp hết hàng (1–5)</option>
                                            <option value="out">Hết hàng (= 0)</option>
                                            <option value="hidden">
                                                Đang tạm ẩn (Available=No)
                                            </option>
                                            <option value="deleted">Đã xóa mềm (Khôi phục)</option>
                                        </select>
                                    </div>
                                    <div className="col-md-3 mb-2">
                                        <select
                                            className="form-control form-control-sm"
                                            aria-label="Lọc danh mục"
                                            value={categoryId}
                                            onChange={(e) => {
                                                setCategoryId(e.target.value);
                                                setStockPage(0);
                                            }}
                                        >
                                            <option value="">Tất cả danh mục</option>
                                            {categories.map((c) => (
                                                <option key={c.id} value={c.id}>
                                                    {c.name}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="col-md-6 mb-2">
                                        <div className="input-group input-group-sm">
                                            <input
                                                type="search"
                                                className="form-control"
                                                placeholder="Tìm theo tên sản phẩm, ID hoặc danh mục..."
                                                value={searchText}
                                                onChange={(e) => setSearchText(e.target.value)}
                                            />
                                            <div className="input-group-append">
                                                <button type="submit" className="btn btn-primary">
                                                    Tìm
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </form>
                            </search>

                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Inventory Stock Table"
                                tabIndex={0}
                            >
                                <table className="table table-collapse table-bordered">
                                    <thead>
                                        <tr>
                                            <th>ID</th>
                                            <th>Ảnh</th>
                                            <th>Sản phẩm</th>
                                            <th>Danh mục</th>
                                            <th>Giá bán</th>
                                            <th>Tồn kho</th>
                                            <th>Trạng thái</th>
                                            <th>Thao tác ngoại lệ</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {stockLoading ? (
                                            <tr>
                                                <td colSpan={8} className="text-center">
                                                    Đang tải dữ liệu tồn kho...
                                                </td>
                                            </tr>
                                        ) : stockItems.length === 0 ? (
                                            <tr>
                                                <td colSpan={8} className="text-center text-muted">
                                                    Không có sản phẩm phù hợp bộ lọc.
                                                </td>
                                            </tr>
                                        ) : (
                                            stockItems.map((item) => (
                                                <tr key={item.id}>
                                                    <td className="align-center">#{item.id}</td>
                                                    <td className="align-center">
                                                        <img
                                                            src={item.thumbnailUrl}
                                                            alt={item.name}
                                                            style={{ maxWidth: 48, maxHeight: 48 }}
                                                            loading="lazy"
                                                            onError={handleProductImageError}
                                                        />
                                                    </td>
                                                    <td className="align-center font-weight-bold">
                                                        {item.name}
                                                    </td>
                                                    <td className="align-center">
                                                        {item.category.name}
                                                    </td>
                                                    <td className="align-center">
                                                        {formatUsdPrice(item.price)}
                                                    </td>
                                                    <td className="align-center font-weight-bold">
                                                        <span
                                                            className={
                                                                item.quantity <= 0
                                                                    ? 'text-danger'
                                                                    : item.quantity <= 5
                                                                      ? 'text-warning'
                                                                      : 'text-success'
                                                            }
                                                        >
                                                            {item.quantity}
                                                        </span>
                                                    </td>
                                                    <td className="align-center">
                                                        {item.deletedAt ? (
                                                            <span className="badge badge-dark">
                                                                Đã xóa mềm
                                                            </span>
                                                        ) : item.available ? (
                                                            <span className="badge badge-success">
                                                                Đang bán
                                                            </span>
                                                        ) : (
                                                            <span className="badge badge-secondary">
                                                                Tạm ẩn
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="align-center">
                                                        {item.deletedAt ? (
                                                            <button
                                                                type="button"
                                                                className="btn btn-xs btn-success"
                                                                disabled={
                                                                    !isAdmin ||
                                                                    restoreProductMutation.isPending
                                                                }
                                                                onClick={() =>
                                                                    restoreProductMutation.mutate(
                                                                        item.id,
                                                                    )
                                                                }
                                                            >
                                                                <i className="fas fa-undo mr-1"></i>
                                                                Khôi phục
                                                            </button>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                className="btn btn-xs btn-outline-primary"
                                                                disabled={!isAdmin}
                                                                onClick={() =>
                                                                    openAdjustDialog(item)
                                                                }
                                                            >
                                                                <i className="fas fa-sliders-h mr-1"></i>
                                                                Điều chỉnh kho
                                                            </button>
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
                                    onClick={() => setStockPage(0)}
                                    disabled={stockPage === 0}
                                    className="btn btn-danger mr-1"
                                    aria-label="First page"
                                >
                                    <i className="fas fa-step-backward"></i>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setStockPage((p) => Math.max(0, p - 1))}
                                    disabled={stockPage === 0}
                                    className="btn btn-primary mr-1"
                                    aria-label="Previous page"
                                >
                                    <i className="fas fa-chevron-left"></i>
                                </button>
                                <button type="button" className="btn btn-success mr-1">
                                    {stockPage + 1} of {stockPageCount}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setStockPage((p) => Math.min(stockPageCount - 1, p + 1))
                                    }
                                    disabled={stockPage >= stockPageCount - 1}
                                    className="btn btn-primary mr-1"
                                    aria-label="Next page"
                                >
                                    <i className="fas fa-chevron-right"></i>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setStockPage(stockPageCount - 1)}
                                    disabled={stockPage >= stockPageCount - 1}
                                    className="btn btn-danger"
                                    aria-label="Last page"
                                >
                                    <i className="fas fa-step-forward"></i>
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div role="tabpanel">
                            <search>
                                <form
                                    className="row mb-3"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        setAppliedTxSearch(txSearch.trim());
                                        setTxPage(0);
                                    }}
                                >
                                    <div className="col-md-4 mb-2">
                                        <select
                                            className="form-control form-control-sm"
                                            aria-label="Lọc loại giao dịch kho"
                                            value={txTypeFilter}
                                            onChange={(e) => {
                                                setTxTypeFilter(
                                                    e.target.value as InventoryTxType | '',
                                                );
                                                setTxPage(0);
                                            }}
                                        >
                                            <option value="">Tất cả loại biến động kho</option>
                                            {Object.values(InventoryTxType).map((t) => (
                                                <option key={t} value={t}>
                                                    {t}
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="col-md-8 mb-2">
                                        <div className="input-group input-group-sm">
                                            <input
                                                type="search"
                                                className="form-control"
                                                placeholder="Tìm theo sản phẩm, mã đơn, ghi chú, người thực hiện..."
                                                value={txSearch}
                                                onChange={(e) => setTxSearch(e.target.value)}
                                            />
                                            <div className="input-group-append">
                                                <button type="submit" className="btn btn-primary">
                                                    Lọc
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </form>
                            </search>

                            <div
                                className="table-responsive"
                                role="region"
                                aria-label="Inventory Transactions Ledger"
                                tabIndex={0}
                            >
                                <table className="table table-bordered table-sm">
                                    <thead>
                                        <tr>
                                            <th>Thời gian</th>
                                            <th>Sản phẩm</th>
                                            <th>Loại</th>
                                            <th className="text-right">Biến động</th>
                                            <th className="text-right">Tồn sau GD</th>
                                            <th>Đơn hàng</th>
                                            <th>Người thao tác</th>
                                            <th>Ghi chú</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {txLoading ? (
                                            <tr>
                                                <td colSpan={8} className="text-center">
                                                    Đang tải sổ cái tồn kho...
                                                </td>
                                            </tr>
                                        ) : txItems.length === 0 ? (
                                            <tr>
                                                <td colSpan={8} className="text-center text-muted">
                                                    Chưa có giao dịch tồn kho phù hợp.
                                                </td>
                                            </tr>
                                        ) : (
                                            txItems.map((tx) => (
                                                <tr key={tx.id}>
                                                    <td className="text-nowrap">
                                                        {formatOrderDateTimeVi(tx.createdAt)}
                                                    </td>
                                                    <td>
                                                        <strong>{tx.productName}</strong>{' '}
                                                        <span className="text-muted small">
                                                            (#{tx.productId})
                                                        </span>
                                                    </td>
                                                    <td>
                                                        <span className={TX_TYPE_BADGE[tx.type]}>
                                                            {tx.type}
                                                        </span>
                                                    </td>
                                                    <td
                                                        className={`text-right font-weight-bold ${
                                                            tx.quantityDelta > 0
                                                                ? 'text-success'
                                                                : tx.quantityDelta < 0
                                                                  ? 'text-danger'
                                                                  : 'text-muted'
                                                        }`}
                                                    >
                                                        {tx.quantityDelta > 0
                                                            ? `+${tx.quantityDelta}`
                                                            : tx.quantityDelta}
                                                    </td>
                                                    <td className="text-right font-weight-bold">
                                                        {tx.balanceAfter}
                                                    </td>
                                                    <td>
                                                        {tx.orderId ? (
                                                            <Link
                                                                href={`/admin/orders?orderId=${tx.orderId}`}
                                                                className="text-primary"
                                                            >
                                                                {tx.orderCode || `#${tx.orderId}`}
                                                            </Link>
                                                        ) : (
                                                            '-'
                                                        )}
                                                    </td>
                                                    <td>{tx.actorUsername || 'System'}</td>
                                                    <td className="small">{tx.note || '-'}</td>
                                                </tr>
                                            ))
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            <div className="card-header text-center">
                                <button
                                    type="button"
                                    onClick={() => setTxPage(0)}
                                    disabled={txPage === 0}
                                    className="btn btn-danger mr-1"
                                    aria-label="First page"
                                >
                                    <i className="fas fa-step-backward"></i>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTxPage((p) => Math.max(0, p - 1))}
                                    disabled={txPage === 0}
                                    className="btn btn-primary mr-1"
                                    aria-label="Previous page"
                                >
                                    <i className="fas fa-chevron-left"></i>
                                </button>
                                <button type="button" className="btn btn-success mr-1">
                                    {txPage + 1} of {txPageCount}
                                </button>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setTxPage((p) => Math.min(txPageCount - 1, p + 1))
                                    }
                                    disabled={txPage >= txPageCount - 1}
                                    className="btn btn-primary mr-1"
                                    aria-label="Next page"
                                >
                                    <i className="fas fa-chevron-right"></i>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setTxPage(txPageCount - 1)}
                                    disabled={txPage >= txPageCount - 1}
                                    className="btn btn-danger"
                                    aria-label="Last page"
                                >
                                    <i className="fas fa-step-forward"></i>
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
