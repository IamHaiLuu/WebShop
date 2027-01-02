'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CategoryDto } from '@webshop/contracts';
import { matchesIgnoringAccents } from '@webshop/shared-utils';
import { catalogApi } from '../../../../services/catalog.service';
import { QUERY_KEYS, useCategories } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

interface CategoryFormState {
    id: string;
    name: string;
    note: string;
    description: string;
    isExisting: boolean;
}

const EMPTY_CATEGORY = (): CategoryFormState => ({
    id: '',
    name: '',
    note: '',
    description: '',
    isExisting: false,
});

export default function AdminCategoriesPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const [activeTab, setActiveTab] = useState<'edit' | 'list'>('list');
    const [form, setForm] = useState<CategoryFormState>(EMPTY_CATEGORY);
    const [searchText, setSearchText] = useState('');

    const { data: items = [], isLoading } = useCategories();

    const filteredItems = useMemo(() => {
        if (!searchText.trim()) return items;
        return items.filter(
            (c) =>
                matchesIgnoringAccents(c.id, searchText) ||
                matchesIgnoringAccents(c.name, searchText) ||
                matchesIgnoringAccents(c.note, searchText) ||
                matchesIgnoringAccents(c.description, searchText),
        );
    }, [items, searchText]);

    const handleEdit = (item: CategoryDto) => {
        setForm({
            id: item.id,
            name: item.name,
            note: item.note,
            description: item.description,
            isExisting: true,
        });
        setActiveTab('edit');
    };

    const resetForm = () => setForm(EMPTY_CATEGORY());

    const createMutation = useMutation({
        mutationFn: () => {
            if (!form.name.trim()) throw new Error('Tên danh mục không được để trống!');
            return catalogApi.createCategory({
                id: form.id.trim() || undefined,
                name: form.name.trim(),
                note: form.note.trim(),
                description: form.description.trim(),
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            resetForm();
            showToast('success', 'Thêm mới thành công!');
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : 'Lỗi thêm mới danh mục!';
            showToast('error', msg);
        },
    });

    const updateMutation = useMutation({
        mutationFn: () => {
            if (!form.id.trim()) throw new Error('Vui lòng chọn danh mục cần cập nhật!');
            return catalogApi.updateCategory(form.id.trim(), {
                name: form.name.trim(),
                note: form.note.trim(),
                description: form.description.trim(),
            });
        },
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
            resetForm();
            showToast('success', 'Cập nhật danh mục thành công!');
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi cập nhật danh mục!';
            showToast('error', msg);
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => catalogApi.deleteCategory(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.categories });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            resetForm();
            showToast('success', 'Xóa danh mục thành công!');
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi xóa danh mục!';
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
                                    <li className="breadcrumb-item active">Categories</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Categories</h4>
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
                                <div className="col-md-12">
                                    <form className="form p-3" onSubmit={(e) => e.preventDefault()}>
                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cat-id">
                                                Id
                                            </label>
                                            <input
                                                id="cat-id"
                                                type="text"
                                                className="form-control"
                                                value={form.id}
                                                readOnly={form.isExisting}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, id: e.target.value }))
                                                }
                                                placeholder="Enter id (leave blank to auto-generate)"
                                            />
                                        </div>
                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cat-name">
                                                Name
                                            </label>
                                            <input
                                                id="cat-name"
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
                                            <label className="form-label" htmlFor="cat-note">
                                                Note
                                            </label>
                                            <input
                                                id="cat-note"
                                                type="text"
                                                className="form-control"
                                                value={form.note}
                                                onChange={(e) =>
                                                    setForm((p) => ({ ...p, note: e.target.value }))
                                                }
                                                placeholder="Enter note"
                                            />
                                        </div>
                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cat-desc">
                                                Description
                                            </label>
                                            <input
                                                id="cat-desc"
                                                type="text"
                                                className="form-control"
                                                value={form.description}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        description: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter description"
                                            />
                                        </div>
                                    </form>
                                </div>
                            </div>

                            <div className="card-header text-center">
                                <button
                                    type="button"
                                    onClick={() => createMutation.mutate()}
                                    disabled={createMutation.isPending}
                                    className="btn btn-primary mr-1"
                                >
                                    <i className="fas fa-plus mr-1"></i> Create
                                </button>
                                <button
                                    type="button"
                                    onClick={() => updateMutation.mutate()}
                                    disabled={updateMutation.isPending || !form.id}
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
                                            placeholder="Search categories..."
                                            value={searchText}
                                            onChange={(e) => setSearchText(e.target.value)}
                                        />
                                    </div>

                                    <div
                                        className="table-responsive"
                                        role="region"
                                        aria-label="Categories Table"
                                        tabIndex={0}
                                    >
                                        <table className="table table-collapse table-bordered">
                                            <thead>
                                                <tr>
                                                    <th>Id</th>
                                                    <th>Name</th>
                                                    <th>Products</th>
                                                    <th>Note</th>
                                                    <th>Description</th>
                                                    <th>#</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {isLoading ? (
                                                    <tr>
                                                        <td colSpan={6} className="text-center">
                                                            Loading categories...
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    filteredItems.map((item) => (
                                                        <tr key={item.id}>
                                                            <td className="align-center">
                                                                {item.id}
                                                            </td>
                                                            <td className="align-center font-weight-bold">
                                                                {item.name}
                                                            </td>
                                                            <td className="align-center">
                                                                <Link
                                                                    href={`/admin/products?categoryId=${encodeURIComponent(item.id)}`}
                                                                    className="badge badge-info p-2"
                                                                >
                                                                    {item.productCount ?? 0} SP
                                                                </Link>
                                                            </td>
                                                            <td className="align-center">
                                                                {item.note}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.description}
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
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
