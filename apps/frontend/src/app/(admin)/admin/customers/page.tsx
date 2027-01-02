'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleCode, UserDto } from '@webshop/contracts';
import { adminApi } from '../../../../services/admin.service';
import { catalogApi } from '../../../../services/catalog.service';
import { QUERY_KEYS, useAuthSession } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';
import { withBasePath } from '../../../../lib/base-path';
import { CustomerSupport360Panel } from '../../../../features/admin-customers/CustomerSupport360Panel';

interface CustomerFormState {
    id: number | null;
    username: string;
    password: string;
    fullname: string;
    email: string;
    isActive: boolean;
    requiresPasswordReset: boolean;
    avatarPreview: string;
    avatarMediaId: string | null;
}

const DEFAULT_CUSTOMER_FORM = (): CustomerFormState => ({
    id: null,
    username: '',
    password: '',
    fullname: '',
    email: '',
    isActive: true,
    requiresPasswordReset: false,
    avatarPreview: '/assetss/img/avatar.jpg',
    avatarMediaId: null,
});

export default function AdminCustomersPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const [activeTab, setActiveTab] = useState<'edit' | 'list' | 'support'>('list');
    const [supportUserId, setSupportUserId] = useState<number | null>(null);
    const [form, setForm] = useState<CustomerFormState>(DEFAULT_CUSTOMER_FORM);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'locked' | 'deleted'>(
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

    const { data, isLoading } = useQuery({
        queryKey: [...QUERY_KEYS.adminUsers, page + 1, pageSize, statusFilter, appliedSearch],
        queryFn: () =>
            adminApi.getUsers({
                page: page + 1,
                limit: pageSize,
                status: statusFilter,
                search: appliedSearch || undefined,
            }),
        placeholderData: (prev) => prev,
    });

    const items = data?.items ?? [];
    const totalItems = data?.totalItems ?? 0;
    const pageCount = Math.max(1, data?.totalPages ?? 1);
    const safePage = Math.min(page, pageCount - 1);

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
            isActive: user.isActive,
            requiresPasswordReset: user.requiresPasswordReset,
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

    const invalidateCustomerQueries = () => {
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminUsers });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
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
                ...(isAdmin
                    ? {
                          isActive: form.isActive,
                          requiresPasswordReset: form.requiresPasswordReset,
                      }
                    : {}),
                ...(form.password.trim() ? { password: form.password } : {}),
            });
        },
        onSuccess: (_res, mode) => {
            invalidateCustomerQueries();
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

    const toggleLockMutation = useMutation({
        mutationFn: ({ id, nextActive }: { id: number; nextActive: boolean }) =>
            adminApi.updateUser(id, { isActive: nextActive }),
        onSuccess: (updated) => {
            invalidateCustomerQueries();
            showToast(
                'success',
                updated.isActive
                    ? `Đã mở khóa tài khoản ${updated.username}.`
                    : `Đã khóa tài khoản ${updated.username} và thu hồi phiên đăng nhập.`,
            );
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể đổi trạng thái tài khoản.',
            );
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: number) => adminApi.deleteUser(id),
        onSuccess: () => {
            invalidateCustomerQueries();
            resetForm();
            showToast('success', 'Đã xóa mềm tài khoản (lịch sử đơn hàng được bảo toàn)!');
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi xóa tài khoản!';
            showToast('error', msg);
        },
    });

    const restoreMutation = useMutation({
        mutationFn: (id: number) => adminApi.restoreUser(id),
        onSuccess: (restored) => {
            invalidateCustomerQueries();
            showToast('success', `Đã khôi phục tài khoản ${restored.username}!`);
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể khôi phục tài khoản.',
            );
        },
    });

    const revokeSessionsMutation = useMutation({
        mutationFn: (id: number) => adminApi.revokeUserSessions(id),
        onSuccess: () => {
            invalidateCustomerQueries();
            showToast('success', 'Đã đăng xuất toàn bộ phiên hoạt động của tài khoản!');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể thu hồi phiên đăng nhập.',
            );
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
                                        <a href={withBasePath('/admin')}>Julie</a>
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
                            LISTS ({totalItems})
                        </a>
                        <a
                            href="#support"
                            className={`nav-link ${activeTab === 'support' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'support'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('support');
                            }}
                        >
                            SUPPORT 360°
                        </a>
                    </div>
                </nav>

                <div className="tab-content" id="nav-tabContent">
                    {activeTab === 'support' ? (
                        <CustomerSupport360Panel
                            userId={supportUserId}
                            isAdmin={isAdmin}
                            onSwitchToList={() => setActiveTab('list')}
                        />
                    ) : activeTab === 'edit' ? (
                        <div className="tab-pane fade show active" id="edit" role="tabpanel">
                            <div className="row mx-0 bg-white">
                                <div className="col-md-4 text-center py-3">
                                    <div className="card">
                                        <div className="card-body">
                                            <img
                                                src={withBasePath(form.avatarPreview)}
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

                                        {isAdmin && form.id && (
                                            <div className="border rounded p-3 bg-light mt-2">
                                                <div className="small font-weight-bold text-danger mb-2">
                                                    KIỂM SOÁT NGOẠI LỆ TÀI KHOẢN (ADMIN)
                                                </div>
                                                <div className="custom-control custom-checkbox mb-2">
                                                    <input
                                                        type="checkbox"
                                                        className="custom-control-input"
                                                        id="cust-active"
                                                        checked={form.isActive}
                                                        onChange={(e) =>
                                                            setForm((p) => ({
                                                                ...p,
                                                                isActive: e.target.checked,
                                                            }))
                                                        }
                                                    />
                                                    <label
                                                        className="custom-control-label"
                                                        htmlFor="cust-active"
                                                    >
                                                        Tài khoản đang hoạt động (bỏ chọn để khóa
                                                        tài khoản &amp; ngắt phiên)
                                                    </label>
                                                </div>
                                                <div className="custom-control custom-checkbox">
                                                    <input
                                                        type="checkbox"
                                                        className="custom-control-input"
                                                        id="cust-force-reset"
                                                        checked={form.requiresPasswordReset}
                                                        onChange={(e) =>
                                                            setForm((p) => ({
                                                                ...p,
                                                                requiresPasswordReset:
                                                                    e.target.checked,
                                                            }))
                                                        }
                                                    />
                                                    <label
                                                        className="custom-control-label"
                                                        htmlFor="cust-force-reset"
                                                    >
                                                        Bắt buộc đặt lại mật khẩu
                                                        (requiresPasswordReset)
                                                    </label>
                                                </div>
                                            </div>
                                        )}
                                    </form>
                                </div>
                            </div>

                            <div className="card-header text-center">
                                <button
                                    type="button"
                                    onClick={() => saveMutation.mutate('create')}
                                    disabled={saveMutation.isPending || !isAdmin}
                                    className="btn btn-primary mr-1"
                                >
                                    <i className="fas fa-plus mr-1"></i> Create
                                </button>
                                <button
                                    type="button"
                                    onClick={() => saveMutation.mutate('update')}
                                    disabled={saveMutation.isPending || !form.id || !isAdmin}
                                    className="btn btn-success mr-1"
                                >
                                    <i className="far fa-save mr-1"></i> Update
                                </button>
                                {isAdmin && form.id && (
                                    <button
                                        type="button"
                                        onClick={() => revokeSessionsMutation.mutate(form.id!)}
                                        disabled={revokeSessionsMutation.isPending}
                                        className="btn btn-warning mr-1"
                                    >
                                        <i className="fas fa-sign-out-alt mr-1"></i> Ngắt tất cả
                                        phiên
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => form.id && deleteMutation.mutate(form.id)}
                                    disabled={deleteMutation.isPending || !form.id || !isAdmin}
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
                                            <div className="col-md-4 mb-2">
                                                <select
                                                    className="form-control form-control-sm"
                                                    aria-label="Lọc trạng thái tài khoản"
                                                    value={statusFilter}
                                                    onChange={(e) => {
                                                        setStatusFilter(
                                                            e.target.value as
                                                                | 'all'
                                                                | 'active'
                                                                | 'locked'
                                                                | 'deleted',
                                                        );
                                                        setPage(0);
                                                    }}
                                                >
                                                    <option value="all">
                                                        Tất cả tài khoản hiện có
                                                    </option>
                                                    <option value="active">Đang hoạt động</option>
                                                    <option value="locked">Đang bị khóa</option>
                                                    <option value="deleted">
                                                        Đã xóa mềm (Khôi phục)
                                                    </option>
                                                </select>
                                            </div>
                                            <div className="col-md-8 mb-2">
                                                <div className="input-group input-group-sm">
                                                    <input
                                                        type="search"
                                                        className="form-control"
                                                        placeholder="Tìm theo username, họ tên hoặc email..."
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
                                        aria-label="Customers Table"
                                        tabIndex={0}
                                    >
                                        <table className="table table-collapse table-bordered">
                                            <thead>
                                                <tr>
                                                    <th>Username</th>
                                                    <th>Fullname</th>
                                                    <th>Email</th>
                                                    <th>Roles</th>
                                                    <th>Trạng thái</th>
                                                    <th>Photo</th>
                                                    <th>#</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {isLoading ? (
                                                    <tr>
                                                        <td colSpan={7} className="text-center">
                                                            Loading customers...
                                                        </td>
                                                    </tr>
                                                ) : items.length === 0 ? (
                                                    <tr>
                                                        <td
                                                            colSpan={7}
                                                            className="text-center text-muted"
                                                        >
                                                            Không có tài khoản phù hợp bộ lọc.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    items.map((item) => (
                                                        <tr key={item.id}>
                                                            <td className="align-center font-weight-bold">
                                                                {item.username}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.fullname}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.email}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.roles.map((r) => (
                                                                    <span
                                                                        key={r}
                                                                        className={`badge mr-1 ${
                                                                            r === RoleCode.ADMIN
                                                                                ? 'badge-danger'
                                                                                : r ===
                                                                                    RoleCode.STAFF
                                                                                  ? 'badge-info'
                                                                                  : 'badge-secondary'
                                                                        }`}
                                                                    >
                                                                        {r}
                                                                    </span>
                                                                ))}
                                                            </td>
                                                            <td className="align-center">
                                                                {item.deletedAt ? (
                                                                    <span className="badge badge-dark">
                                                                        Đã xóa mềm
                                                                    </span>
                                                                ) : item.isActive ? (
                                                                    <span className="badge badge-success">
                                                                        Hoạt động
                                                                    </span>
                                                                ) : (
                                                                    <span className="badge badge-warning">
                                                                        Đã khóa
                                                                    </span>
                                                                )}
                                                                {item.requiresPasswordReset && (
                                                                    <div className="mt-1">
                                                                        <span className="badge badge-info">
                                                                            Cần đổi MK
                                                                        </span>
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="align-center">
                                                                <img
                                                                    src={withBasePath(
                                                                        item.avatarUrl,
                                                                    )}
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
                                                                {item.deletedAt ? (
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-xs btn-success"
                                                                        disabled={
                                                                            !isAdmin ||
                                                                            restoreMutation.isPending
                                                                        }
                                                                        onClick={() =>
                                                                            restoreMutation.mutate(
                                                                                item.id,
                                                                            )
                                                                        }
                                                                    >
                                                                        <i className="fas fa-undo mr-1"></i>
                                                                        Khôi phục
                                                                    </button>
                                                                ) : (
                                                                    <div className="btn-group btn-group-xs">
                                                                        <button
                                                                            type="button"
                                                                            aria-label={`Support 360 for ${item.username}`}
                                                                            title="Hỗ trợ 360° (Đơn hàng, Giỏ, Reset MK)"
                                                                            onClick={() => {
                                                                                setSupportUserId(
                                                                                    item.id,
                                                                                );
                                                                                setActiveTab(
                                                                                    'support',
                                                                                );
                                                                            }}
                                                                            className="btn btn-info mr-1"
                                                                        >
                                                                            <i className="fa fa-xs fa-headset"></i>
                                                                        </button>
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
                                                                        {isAdmin && (
                                                                            <button
                                                                                type="button"
                                                                                aria-label={
                                                                                    item.isActive
                                                                                        ? `Lock ${item.username}`
                                                                                        : `Unlock ${item.username}`
                                                                                }
                                                                                title={
                                                                                    item.isActive
                                                                                        ? 'Khóa tài khoản'
                                                                                        : 'Mở khóa tài khoản'
                                                                                }
                                                                                disabled={
                                                                                    toggleLockMutation.isPending
                                                                                }
                                                                                onClick={() =>
                                                                                    toggleLockMutation.mutate(
                                                                                        {
                                                                                            id: item.id,
                                                                                            nextActive:
                                                                                                !item.isActive,
                                                                                        },
                                                                                    )
                                                                                }
                                                                                className={`btn mr-1 ${
                                                                                    item.isActive
                                                                                        ? 'btn-warning'
                                                                                        : 'btn-success'
                                                                                }`}
                                                                            >
                                                                                <i
                                                                                    className={`fa fa-xs ${
                                                                                        item.isActive
                                                                                            ? 'fa-lock'
                                                                                            : 'fa-unlock'
                                                                                    }`}
                                                                                ></i>
                                                                            </button>
                                                                        )}
                                                                        {isAdmin && (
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
                                                                        )}
                                                                    </div>
                                                                )}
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
                                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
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
                    )}
                </div>
            </div>
        </div>
    );
}
