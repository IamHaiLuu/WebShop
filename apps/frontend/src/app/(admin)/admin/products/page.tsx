'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ProductDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { adminApi } from '../../../../services/admin.service';
import { catalogApi } from '../../../../services/catalog.service';
import { QUERY_KEYS, useCategories } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';
import { withBasePath } from '../../../../lib/base-path';
import { handleProductImageError } from '../../../../lib/media-url';

interface ProductFormState {
    id: number | null;
    name: string;
    price: string;
    quantity: string;
    categoryId: string;
    createDate: string;
    available: boolean;
    imagePreview: string;
    primaryMediaId: string | null;
}

const DEFAULT_FORM = (): ProductFormState => ({
    id: null,
    name: '',
    price: '',
    quantity: '10',
    categoryId: '1000',
    createDate: new Date().toISOString().slice(0, 10),
    available: true,
    imagePreview: '/assets/img/logo.png',
    primaryMediaId: null,
});

function formatDdMmYyyy(dateStr: string): string {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return dateStr;
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function downloadProductsCsv(items: ProductDto[]) {
    const headers = ['ID', 'Name', 'Category', 'PriceUSD', 'Quantity', 'Available', 'CreateDate'];
    const esc = (v: unknown) => {
        const s = String(v ?? '');
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = items.map((p) =>
        [
            p.id,
            p.name,
            p.category.name,
            p.price,
            p.quantity,
            p.available ? 'Yes' : 'No',
            p.createDate,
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
    a.download = `julie-products-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

function AdminProductsContent() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const searchParams = useSearchParams();
    const initialCategoryId = searchParams?.get('categoryId') ?? '';

    const [activeTab, setActiveTab] = useState<'edit' | 'list'>('list');
    const [form, setForm] = useState<ProductFormState>(DEFAULT_FORM);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [categoryFilter, setCategoryFilter] = useState(initialCategoryId);
    const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'low' | 'out' | 'hidden'>(
        'all',
    );
    const [searchText, setSearchText] = useState('');
    const [appliedSearch, setAppliedSearch] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 10;

    useEffect(() => {
        const t = setTimeout(() => {
            setAppliedSearch(searchText.trim());
            setPage(0);
        }, 250);
        return () => clearTimeout(t);
    }, [searchText]);

    const { data: cates = [] } = useCategories();
    const { data: productsData, isLoading } = useQuery({
        queryKey: [
            ...QUERY_KEYS.adminProducts,
            page + 1,
            pageSize,
            categoryFilter,
            stockStatusFilter,
            appliedSearch,
        ],
        queryFn: () =>
            adminApi.getAdminProducts({
                page: page + 1,
                limit: pageSize,
                categoryId: categoryFilter || undefined,
                stockStatus: stockStatusFilter,
                keyword: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const pagedItems = productsData?.items ?? [];
    const totalItems = productsData?.totalItems ?? 0;
    const pageCount = Math.max(1, productsData?.totalPages ?? 1);
    const safePage = Math.min(page, pageCount - 1);

    const resetForm = () => {
        setForm({
            ...DEFAULT_FORM(),
            categoryId: cates[0]?.id ?? '1000',
        });
        setSelectedFile(null);
    };

    const handleEdit = (item: ProductDto) => {
        setForm({
            id: item.id,
            name: item.name,
            price: item.price,
            quantity: String(item.quantity),
            categoryId: item.categoryId,
            createDate: item.createDate,
            available: item.available,
            imagePreview: item.imageUrl,
            primaryMediaId: item.primaryMediaId,
        });
        setSelectedFile(null);
        setActiveTab('edit');
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            showToast('warning', 'Vui lòng chọn file hình ảnh!');
            return;
        }
        if (file.size >= 10 * 1024 * 1024) {
            showToast('warning', 'File quá lớn! Vui lòng chọn file nhỏ hơn 10MB!');
            return;
        }
        setSelectedFile(file);
        const objectUrl = URL.createObjectURL(file);
        setForm((prev) => ({ ...prev, imagePreview: objectUrl }));
    };

    const invalidateProductQueries = () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventoryProducts });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventorySummary });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    };

    const saveMutation = useMutation({
        mutationFn: async (mode: 'create' | 'update') => {
            if (!form.name.trim() || form.price === '' || !form.categoryId) {
                throw new Error('Vui lòng điền đầy đủ thông tin!');
            }
            const numericPrice = Number(form.price);
            const numericQty = Number(form.quantity);
            if (!Number.isFinite(numericPrice) || numericPrice < 0) {
                throw new Error('Giá sản phẩm không hợp lệ!');
            }
            if (!Number.isInteger(numericQty) || numericQty < 0) {
                throw new Error('Số lượng tồn kho phải là số nguyên không âm!');
            }

            let mediaId = form.primaryMediaId;
            if (selectedFile) {
                const uploaded = await catalogApi.uploadMedia(selectedFile, 'PRODUCT');
                mediaId = uploaded.id;
            }

            const payload = {
                name: form.name.trim(),
                price: numericPrice,
                quantity: numericQty,
                categoryId: form.categoryId,
                available: form.available,
                primaryMediaId: mediaId,
                createDate: form.createDate,
            };

            if (mode === 'create') {
                return catalogApi.createProduct(payload);
            }
            if (!form.id) {
                throw new Error('Không thể cập nhật sản phẩm không có ID!');
            }
            return catalogApi.updateProduct(form.id, payload);
        },
        onSuccess: (_res, mode) => {
            invalidateProductQueries();
            resetForm();
            showToast(
                'success',
                mode === 'create' ? 'Thêm mới thành công!' : 'Cập nhật sản phẩm thành công!',
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : 'Lỗi lưu sản phẩm!';
            showToast('error', msg);
        },
    });

    const toggleAvailableMutation = useMutation({
        mutationFn: ({ id, available }: { id: number; available: boolean }) =>
            catalogApi.updateProduct(id, { available }),
        onSuccess: (updated) => {
            invalidateProductQueries();
            showToast(
                'success',
                `${updated.name} → ${updated.available ? 'Đang mở bán' : 'Đã tạm ẩn'}.`,
            );
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể đổi trạng thái bán.',
            );
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: number) => catalogApi.deleteProduct(id),
        onSuccess: () => {
            invalidateProductQueries();
            resetForm();
            showToast('success', 'Đã chuyển sản phẩm sang trạng thái xóa mềm!');
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi xóa sản phẩm!';
            showToast('error', msg);
        },
    });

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
                                    <li className="breadcrumb-item active">Products</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Products</h4>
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
                    {activeTab === 'list' && (
                        <div className="mb-1">
                            <Link
                                href="/admin/inventory"
                                className="btn btn-sm btn-outline-warning mr-2"
                            >
                                <i className="fas fa-boxes mr-1"></i> Kho &amp; Khôi phục
                            </Link>
                            <button
                                type="button"
                                className="btn btn-sm btn-outline-success"
                                disabled={pagedItems.length === 0}
                                onClick={() => downloadProductsCsv(pagedItems)}
                            >
                                <i className="fas fa-file-csv mr-1"></i> Xuất CSV
                            </button>
                        </div>
                    )}
                </nav>

                <div className="tab-content" id="nav-tabContent">
                    {activeTab === 'edit' ? (
                        <div className="tab-pane fade show active" id="edit" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-md-4 text-center py-3">
                                    <div className="card">
                                        <div className="card-body">
                                            <img
                                                src={withBasePath(form.imagePreview)}
                                                className="img-fluid img-thumbnail"
                                                style={{
                                                    maxHeight: 300,
                                                    width: '100%',
                                                    objectFit: 'contain',
                                                }}
                                                alt="Product Preview"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="col-md-8">
                                    <form className="form p-3" onSubmit={(e) => e.preventDefault()}>
                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="prod-name">
                                                Name
                                            </label>
                                            <input
                                                id="prod-name"
                                                type="text"
                                                className="form-control"
                                                value={form.name}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, name: e.target.value }))
                                                }
                                                placeholder="Enter name"
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="prod-price">
                                                Price
                                            </label>
                                            <div className="input-group">
                                                <div className="input-group-prepend">
                                                    <span className="input-group-text">$</span>
                                                </div>
                                                <input
                                                    id="prod-price"
                                                    type="number"
                                                    step="0.01"
                                                    min="0"
                                                    className="form-control"
                                                    value={form.price}
                                                    onChange={(e) =>
                                                        setForm((p) => ({
                                                            ...p,
                                                            price: e.target.value,
                                                        }))
                                                    }
                                                    placeholder="Enter price"
                                                />
                                            </div>
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="prod-qty">
                                                Quantity
                                            </label>
                                            <input
                                                id="prod-qty"
                                                type="number"
                                                step="1"
                                                min="0"
                                                className="form-control"
                                                value={form.quantity}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        quantity: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter stock quantity"
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="prod-image">
                                                Image (WebP via Garage)
                                            </label>
                                            <div className="custom-file">
                                                <input
                                                    type="file"
                                                    className="custom-file-input"
                                                    id="prod-image"
                                                    accept="image/*"
                                                    onChange={handleFileChange}
                                                />
                                                <label
                                                    className="custom-file-label"
                                                    htmlFor="prod-image"
                                                >
                                                    {selectedFile
                                                        ? selectedFile.name
                                                        : 'Choose file'}
                                                </label>
                                            </div>
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="prod-cat">
                                                Category
                                            </label>
                                            <select
                                                id="prod-cat"
                                                className="custom-select"
                                                value={form.categoryId}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        categoryId: e.target.value,
                                                    }))
                                                }
                                            >
                                                {cates.map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="prod-date">
                                                Create Date
                                            </label>
                                            <input
                                                id="prod-date"
                                                type="date"
                                                className="form-control"
                                                value={form.createDate}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        createDate: e.target.value,
                                                    }))
                                                }
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="col-md-2 px-0 control-label">
                                                Available
                                            </label>
                                            <div className="col-md-10">
                                                <div className="form-check-inline pr-3">
                                                    <div className="custom-control custom-radio">
                                                        <input
                                                            type="radio"
                                                            className="custom-control-input"
                                                            id="prod-avail-yes"
                                                            name="available"
                                                            checked={form.available === true}
                                                            onChange={() =>
                                                                setForm((p) => ({
                                                                    ...p,
                                                                    available: true,
                                                                }))
                                                            }
                                                        />
                                                        <label
                                                            className="custom-control-label"
                                                            htmlFor="prod-avail-yes"
                                                        >
                                                            Yes
                                                        </label>
                                                    </div>
                                                </div>
                                                <div className="form-check-inline">
                                                    <div className="custom-control custom-radio">
                                                        <input
                                                            type="radio"
                                                            className="custom-control-input"
                                                            id="prod-avail-no"
                                                            name="available"
                                                            checked={form.available === false}
                                                            onChange={() =>
                                                                setForm((p) => ({
                                                                    ...p,
                                                                    available: false,
                                                                }))
                                                            }
                                                        />
                                                        <label
                                                            className="custom-control-label"
                                                            htmlFor="prod-avail-no"
                                                        >
                                                            No
                                                        </label>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </form>
                                </div>
                            </div>

                            <div className="card-header text-center">
                                <button
                                    type="button"
                                    onClick={() => saveMutation.mutate('create')}
                                    disabled={saveMutation.isPending}
                                    className="btn btn-primary mr-1"
                                >
                                    <i className="fas fa-plus mr-1"></i> Create
                                </button>
                                <button
                                    type="button"
                                    onClick={() => saveMutation.mutate('update')}
                                    disabled={saveMutation.isPending || !form.id}
                                    className="btn btn-success mr-1"
                                >
                                    <i className="far fa-save mr-1"></i> Update
                                </button>
                                <button
                                    type="button"
                                    onClick={() => form.id && deleteMutation.mutate(form.id)}
                                    disabled={deleteMutation.isPending || !form.id}
                                    className="btn btn-danger mr-1"
                                >
                                    <i className="fas fa-trash mr-1"></i> Delete
                                </button>
                                <button
                                    type="button"
                                    onClick={resetForm}
                                    className="btn btn-secondary"
                                >
                                    <i className="fas fa-redo mr-1"></i> Reset
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="tab-pane fade show active" id="list" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-12 py-3">
                                    <search>
                                        <form
                                            className="row mb-3"
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                setAppliedSearch(searchText.trim());
                                                setPage(0);
                                            }}
                                        >
                                            <div className="col-md-3 mb-2">
                                                <select
                                                    className="form-control form-control-sm"
                                                    aria-label="Lọc danh mục sản phẩm"
                                                    value={categoryFilter}
                                                    onChange={(e) => {
                                                        setCategoryFilter(e.target.value);
                                                        setPage(0);
                                                    }}
                                                >
                                                    <option value="">Tất cả danh mục</option>
                                                    {cates.map((c) => (
                                                        <option key={c.id} value={c.id}>
                                                            {c.name}
                                                        </option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="col-md-3 mb-2">
                                                <select
                                                    className="form-control form-control-sm"
                                                    aria-label="Lọc trạng thái tồn kho"
                                                    value={stockStatusFilter}
                                                    onChange={(e) => {
                                                        setStockStatusFilter(
                                                            e.target.value as
                                                                'all' | 'low' | 'out' | 'hidden',
                                                        );
                                                        setPage(0);
                                                    }}
                                                >
                                                    <option value="all">Tất cả sản phẩm</option>
                                                    <option value="low">Sắp hết hàng</option>
                                                    <option value="out">Hết hàng (= 0)</option>
                                                    <option value="hidden">Đang tạm ẩn</option>
                                                </select>
                                            </div>
                                            <div className="col-md-6 mb-2">
                                                <div className="input-group input-group-sm">
                                                    <input
                                                        type="search"
                                                        className="form-control"
                                                        placeholder="Tìm toàn bộ kho theo tên (không dấu), ID, danh mục..."
                                                        value={searchText}
                                                        onChange={(e) =>
                                                            setSearchText(e.target.value)
                                                        }
                                                    />
                                                    <div className="input-group-append">
                                                        <button
                                                            type="submit"
                                                            className="btn btn-primary"
                                                        >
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
                                        aria-label="Products Table"
                                        tabIndex={0}
                                    >
                                        <table className="table table-collapse table-bordered">
                                            <thead>
                                                <tr>
                                                    <th>Id</th>
                                                    <th>Name</th>
                                                    <th>Price</th>
                                                    <th>Qty</th>
                                                    <th>Create Date</th>
                                                    <th>Image</th>
                                                    <th>Category</th>
                                                    <th>Available</th>
                                                    <th>#</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {isLoading ? (
                                                    <tr>
                                                        <td colSpan={9} className="text-center">
                                                            Loading products...
                                                        </td>
                                                    </tr>
                                                ) : pagedItems.length === 0 ? (
                                                    <tr>
                                                        <td colSpan={9} className="text-center">
                                                            No data available in table
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    pagedItems.map((item) => (
                                                        <tr key={item.id}>
                                                            <td className="align-center">
                                                                {item.id}
                                                            </td>
                                                            <td className="align-center w-25 font-weight-bold">
                                                                {item.name}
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
                                                                {formatDdMmYyyy(item.createDate)}
                                                            </td>
                                                            <td className="align-center">
                                                                <img
                                                                    src={item.thumbnailUrl}
                                                                    style={{
                                                                        maxWidth: 64,
                                                                        maxHeight: 64,
                                                                    }}
                                                                    alt={item.name}
                                                                    loading="lazy"
                                                                    onError={
                                                                        handleProductImageError
                                                                    }
                                                                />
                                                            </td>
                                                            <td className="align-center">
                                                                {item.category.name}
                                                            </td>
                                                            <td className="align-center">
                                                                <button
                                                                    type="button"
                                                                    className={`btn btn-xs ${
                                                                        item.available
                                                                            ? 'btn-success'
                                                                            : 'btn-secondary'
                                                                    }`}
                                                                    disabled={
                                                                        toggleAvailableMutation.isPending
                                                                    }
                                                                    onClick={() =>
                                                                        toggleAvailableMutation.mutate(
                                                                            {
                                                                                id: item.id,
                                                                                available:
                                                                                    !item.available,
                                                                            },
                                                                        )
                                                                    }
                                                                >
                                                                    {item.available ? 'Yes' : 'No'}
                                                                </button>
                                                            </td>
                                                            <td className="align-center">
                                                                <div className="btn-group btn-group-xs">
                                                                    <button
                                                                        type="button"
                                                                        aria-label={`Edit ${item.name}`}
                                                                        onClick={() =>
                                                                            handleEdit(item)
                                                                        }
                                                                        className="btn btn-icon mr-1"
                                                                    >
                                                                        <i className="fa fa-xs fa-pen"></i>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        aria-label={`Delete ${item.name}`}
                                                                        onClick={() =>
                                                                            deleteMutation.mutate(
                                                                                item.id,
                                                                            )
                                                                        }
                                                                        className="btn btn-danger"
                                                                    >
                                                                        <i className="fa fa-xs fa-times"></i>
                                                                    </button>
                                                                </div>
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
                                            disabled={safePage === 0}
                                            className="btn btn-danger mr-1"
                                            aria-label="First page"
                                        >
                                            <i className="fas fa-step-backward"></i>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPage((p) => Math.max(0, p - 1))}
                                            disabled={safePage === 0}
                                            className="btn btn-primary mr-1"
                                            aria-label="Previous page"
                                        >
                                            <i className="fas fa-chevron-left"></i>
                                        </button>
                                        <button type="button" className="btn btn-success mr-1">
                                            {safePage + 1} of {pageCount}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPage((p) => Math.min(pageCount - 1, p + 1))
                                            }
                                            disabled={safePage >= pageCount - 1}
                                            className="btn btn-primary mr-1"
                                            aria-label="Next page"
                                        >
                                            <i className="fas fa-chevron-right"></i>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPage(pageCount - 1)}
                                            disabled={safePage >= pageCount - 1}
                                            className="btn btn-danger"
                                            aria-label="Last page"
                                        >
                                            <i className="fas fa-step-forward"></i>
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function AdminProductsPage() {
    return (
        <Suspense fallback={<div className="p-5 text-center text-muted">Đang tải sản phẩm...</div>}>
            <AdminProductsContent />
        </Suspense>
    );
}
