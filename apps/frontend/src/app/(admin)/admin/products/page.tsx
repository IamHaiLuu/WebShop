'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ProductDto } from '@webshop/contracts';
import { formatUsdPrice, matchesIgnoringAccents } from '@webshop/shared-utils';
import { catalogApi } from '../../../../services/catalog.service';
import { QUERY_KEYS, useCategories } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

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

export default function AdminProductsPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const [activeTab, setActiveTab] = useState<'edit' | 'list'>('list');
    const [form, setForm] = useState<ProductFormState>(DEFAULT_FORM);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [searchText, setSearchText] = useState('');
    const [page, setPage] = useState(0);
    const pageSize = 10;

    const { data: cates = [] } = useCategories();
    const { data: productsData, isLoading } = useQuery({
        queryKey: QUERY_KEYS.adminProducts,
        queryFn: () => catalogApi.getProducts({ page: 1, limit: 200 }),
    });

    const allItems = productsData?.items ?? [];

    const filteredItems = useMemo(() => {
        if (!searchText.trim()) return allItems;
        return allItems.filter(
            (item) =>
                matchesIgnoringAccents(item.name, searchText) ||
                matchesIgnoringAccents(String(item.id), searchText) ||
                matchesIgnoringAccents(item.category.name, searchText) ||
                matchesIgnoringAccents(item.price, searchText),
        );
    }, [allItems, searchText]);

    const pageCount = Math.max(1, Math.ceil(filteredItems.length / pageSize));
    const safePage = Math.min(page, pageCount - 1);
    const pagedItems = filteredItems.slice(safePage * pageSize, (safePage + 1) * pageSize);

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
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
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

    const deleteMutation = useMutation({
        mutationFn: (id: number) => catalogApi.deleteProduct(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminProducts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            resetForm();
            showToast('success', 'Xóa sản phẩm thành công!');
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
                                        <a href="/admin">Julie</a>
                                    </li>
                                    <li className="breadcrumb-item active">Products</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Products</h4>
                        </div>
                    </div>
                </div>

                <nav>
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
                            LISTS
                        </a>
                    </div>
                </nav>

                <div className="tab-content" id="nav-tabContent">
                    {activeTab === 'edit' ? (
                        <div className="tab-pane fade show active" id="edit" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-md-4 text-center py-3">
                                    <div className="card">
                                        <div className="card-body">
                                            <img
                                                src={form.imagePreview}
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
                                    <div className="d-flex justify-content-end mb-3">
                                        <input
                                            type="search"
                                            className="form-control"
                                            style={{ maxWidth: 280 }}
                                            placeholder="Search products (không dấu)..."
                                            value={searchText}
                                            onChange={(e) => {
                                                setSearchText(e.target.value);
                                                setPage(0);
                                            }}
                                        />
                                    </div>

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
                                                            <td className="align-center w-25">
                                                                {item.name}
                                                            </td>
                                                            <td className="align-center">
                                                                {formatUsdPrice(item.price)}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.quantity}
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
                                                                />
                                                            </td>
                                                            <td className="align-center">
                                                                {item.category.name}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.available ? 'Yes' : 'No'}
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
                                            className="btn btn-danger mr-1"
                                            aria-label="First page"
                                        >
                                            <i className="fas fa-step-backward"></i>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setPage((p) => (p - 1 < 0 ? pageCount - 1 : p - 1))
                                            }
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
                                                setPage((p) => (p + 1 >= pageCount ? 0 : p + 1))
                                            }
                                            className="btn btn-primary mr-1"
                                            aria-label="Next page"
                                        >
                                            <i className="fas fa-chevron-right"></i>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setPage(pageCount - 1)}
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
