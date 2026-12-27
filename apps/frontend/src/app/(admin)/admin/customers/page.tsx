'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserDto } from '@webshop/contracts';
import { adminApi } from '../../../../services/admin.service';
import { catalogApi } from '../../../../services/catalog.service';
import { QUERY_KEYS } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

interface CustomerFormState {
    id: number | null;
    username: string;
    password: string;
    fullname: string;
    email: string;
    avatarPreview: string;
    avatarMediaId: string | null;
}

const DEFAULT_CUSTOMER_FORM = (): CustomerFormState => ({
    id: null,
    username: '',
    password: '',
    fullname: '',
    email: '',
    avatarPreview: '/assetss/img/avatar.jpg',
    avatarMediaId: null,
});

export default function AdminCustomersPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const [activeTab, setActiveTab] = useState<'edit' | 'list'>('list');
    const [form, setForm] = useState<CustomerFormState>(DEFAULT_CUSTOMER_FORM);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [page, setPage] = useState(0);
    const pageSize = 10;

    const { data, isLoading } = useQuery({
        queryKey: QUERY_KEYS.adminUsers,
        queryFn: () => adminApi.getUsers({ page: 1, limit: 200 }),
    });

    const items = data?.items ?? [];
    const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
    const safePage = Math.min(page, pageCount - 1);
    const pagedItems = items.slice(safePage * pageSize, (safePage + 1) * pageSize);

    const resetForm = () => {
        setForm(DEFAULT_CUSTOMER_FORM());
        setSelectedFile(null);
    };

    const handleEdit = (user: UserDto) => {
        setForm({
            id: user.id,
            username: user.username,
            password: '',
            fullname: user.fullname,
            email: user.email,
            avatarPreview: user.avatarUrl,
            avatarMediaId: user.avatarMediaId,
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
        setSelectedFile(file);
        setForm((p) => ({ ...p, avatarPreview: URL.createObjectURL(file) }));
    };

    const saveMutation = useMutation({
        mutationFn: async (mode: 'create' | 'update') => {
            if (!form.username.trim() || !form.fullname.trim() || !form.email.trim()) {
                throw new Error('Vui lòng điền đầy đủ thông tin!');
            }
            if (mode === 'create' && form.password.length < 6) {
                throw new Error('Mật khẩu tài khoản mới phải từ 6 ký tự trở lên!');
            }

            let avatarMediaId = form.avatarMediaId;
            if (selectedFile) {
                const uploaded = await catalogApi.uploadMedia(selectedFile, 'AVATAR');
                avatarMediaId = uploaded.id;
            }

            if (mode === 'create') {
                return adminApi.createUser({
                    username: form.username.trim(),
                    password: form.password,
                    fullname: form.fullname.trim(),
                    email: form.email.trim(),
                    avatarMediaId,
                });
            }

            if (!form.id) {
                throw new Error('Không thể cập nhật tài khoản không có ID!');
            }

            return adminApi.updateUser(form.id, {
                username: form.username.trim(),
                fullname: form.fullname.trim(),
                email: form.email.trim(),
                avatarMediaId,
                ...(form.password.trim() ? { password: form.password } : {}),
            });
        },
        onSuccess: (_res, mode) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminUsers });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            resetForm();
            showToast(
                'success',
                mode === 'create' ? 'Thêm mới thành công!' : 'Cập nhật tài khoản thành công!',
            );
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : 'Lỗi lưu tài khoản!';
            showToast('error', msg);
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: number) => adminApi.deleteUser(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminUsers });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            resetForm();
            showToast('success', 'Xóa tài khoản thành công!');
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi xóa tài khoản!';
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
                                    <li className="breadcrumb-item active">Customers</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Customers</h4>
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
                                                src={form.avatarPreview}
                                                className="img-fluid img-thumbnail"
                                                style={{
                                                    maxHeight: 300,
                                                    width: '100%',
                                                    objectFit: 'cover',
                                                }}
                                                alt="Customer Avatar"
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className="col-md-8">
                                    <form className="form p-3" onSubmit={(e) => e.preventDefault()}>
                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cust-username">
                                                Username
                                            </label>
                                            <input
                                                id="cust-username"
                                                type="text"
                                                className="form-control"
                                                value={form.username}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        username: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter username"
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cust-password">
                                                Password {form.id ? '(Để trống nếu không đổi)' : ''}
                                            </label>
                                            <input
                                                id="cust-password"
                                                type="password"
                                                autoComplete="new-password"
                                                className="form-control"
                                                value={form.password}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        password: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter password (Argon2id hashed)"
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cust-fullname">
                                                Fullname
                                            </label>
                                            <input
                                                id="cust-fullname"
                                                type="text"
                                                className="form-control"
                                                value={form.fullname}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        fullname: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter fullname"
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cust-email">
                                                Email
                                            </label>
                                            <input
                                                id="cust-email"
                                                type="email"
                                                className="form-control"
                                                value={form.email}
                                                onChange={(e) =>
                                                    setForm((p) => ({
                                                        ...p,
                                                        email: e.target.value,
                                                    }))
                                                }
                                                placeholder="Enter email"
                                            />
                                        </div>

                                        <div className="form-group row">
                                            <label className="form-label" htmlFor="cust-photo">
                                                Photo
                                            </label>
                                            <div className="custom-file">
                                                <input
                                                    type="file"
                                                    className="custom-file-input"
                                                    id="cust-photo"
                                                    accept="image/*"
                                                    onChange={handleFileChange}
                                                />
                                                <label
                                                    className="custom-file-label"
                                                    htmlFor="cust-photo"
                                                >
                                                    {selectedFile
                                                        ? selectedFile.name
                                                        : 'Choose file'}
                                                </label>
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
                                    <div
                                        className="table-responsive"
                                        role="region"
                                        aria-label="Customers Table"
                                        tabIndex={0}
                                    >
                                        <table className="table table-collapse table-bordered">
                                            <thead>
                                                <tr>
                                                    <th>Username</th>
                                                    <th>Password</th>
                                                    <th>Fullname</th>
                                                    <th>Email</th>
                                                    <th>Photo</th>
                                                    <th>#</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {isLoading ? (
                                                    <tr>
                                                        <td colSpan={6} className="text-center">
                                                            Loading customers...
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    pagedItems.map((item) => (
                                                        <tr key={item.id}>
                                                            <td className="align-center">
                                                                {item.username}
                                                            </td>
                                                            <td className="align-center text-muted">
                                                                ••••••••
                                                            </td>
                                                            <td className="align-center">
                                                                {item.fullname}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.email}
                                                            </td>
                                                            <td className="align-center">
                                                                <img
                                                                    src={item.avatarUrl}
                                                                    style={{
                                                                        maxWidth: 44,
                                                                        maxHeight: 44,
                                                                        borderRadius: '50%',
                                                                    }}
                                                                    alt={item.fullname}
                                                                    loading="lazy"
                                                                />
                                                            </td>
                                                            <td className="align-center">
                                                                <div className="btn-group btn-group-xs">
                                                                    <button
                                                                        type="button"
                                                                        aria-label={`Edit ${item.username}`}
                                                                        onClick={() =>
                                                                            handleEdit(item)
                                                                        }
                                                                        className="btn btn-icon mr-1"
                                                                    >
                                                                        <i className="fa fa-xs fa-pen"></i>
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        aria-label={`Delete ${item.username}`}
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
                                    onClick={() => setPage((p) => (p + 1 >= pageCount ? 0 : p + 1))}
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
                    )}
                </div>
            </div>
        </div>
    );
}
