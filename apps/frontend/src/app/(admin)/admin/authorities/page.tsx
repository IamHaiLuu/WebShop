'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleCode } from '@webshop/contracts';
import { adminApi } from '../../../../services/admin.service';
import { QUERY_KEYS, useAuthSession } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

export default function AdminAuthoritiesPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();

    const [page, setPage] = useState(0);
    const pageSize = 10;

    const { data: roles = [] } = useQuery({
        queryKey: QUERY_KEYS.adminRoles,
        queryFn: () => adminApi.getRoles(),
    });

    const { data: usersData, isLoading } = useQuery({
        queryKey: QUERY_KEYS.adminUsers,
        queryFn: () => adminApi.getUsers({ page: 1, limit: 200 }),
    });

    const { data: authorities = [] } = useQuery({
        queryKey: QUERY_KEYS.adminAuthorities,
        queryFn: () => adminApi.getAuthorities(),
    });

    const users = usersData?.items ?? [];
    const pageCount = Math.max(1, Math.ceil(users.length / pageSize));
    const safePage = Math.min(page, pageCount - 1);
    const pagedUsers = users.slice(safePage * pageSize, (safePage + 1) * pageSize);

    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const hasAuthority = (userId: number, roleCode: RoleCode): boolean =>
        authorities.some((a) => a.userId === userId && a.roleCode === roleCode);

    const toggleMutation = useMutation({
        mutationFn: async ({
            userId,
            roleCode,
            currentlyGranted,
        }: {
            userId: number;
            roleCode: RoleCode;
            currentlyGranted: boolean;
        }) => {
            if (currentlyGranted) {
                await adminApi.revokeRole(userId, roleCode);
                return 'Thu hồi quyền sử dụng thành công!';
            }
            await adminApi.grantRole(userId, roleCode);
            return 'Cấp quyền sử dụng thành công!';
        },
        onSuccess: (msg) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuthorities });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminUsers });
            showToast('success', msg);
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError ? err.message : 'Thay đổi quyền sử dụng thất bại!';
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
                                    <li className="breadcrumb-item active">Authorities</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Authorities</h4>
                        </div>
                    </div>
                </div>

                {!isAdmin && (
                    <div className="alert alert-warning mb-3">
                        Chế độ chỉ xem: Chỉ Quản trị viên cấp cao (Directors / ADMIN) mới được thay
                        đổi phân quyền.
                    </div>
                )}

                <div
                    className="table-responsive"
                    role="region"
                    aria-label="Authorities Matrix"
                    tabIndex={0}
                >
                    <table className="table table-collapse table-bordered bg-white mb-0">
                        <thead>
                            <tr>
                                <th>Username</th>
                                <th>Fullname</th>
                                <th>Email</th>
                                {roles.map((role) => (
                                    <th key={role.code} className="text-center">
                                        {role.name}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {isLoading ? (
                                <tr>
                                    <td colSpan={3 + roles.length} className="text-center">
                                        Loading authorities...
                                    </td>
                                </tr>
                            ) : (
                                pagedUsers.map((user) => (
                                    <tr key={user.id}>
                                        <td className="align-center">{user.username}</td>
                                        <td className="align-center">{user.fullname}</td>
                                        <td className="align-center">{user.email}</td>
                                        {roles.map((role) => {
                                            const checked = hasAuthority(user.id, role.code);
                                            const checkboxId = `authority-${user.username}-${role.code}`;
                                            return (
                                                <td
                                                    key={role.code}
                                                    className="align-center text-center"
                                                    style={{ width: '12%' }}
                                                >
                                                    <div className="custom-control custom-checkbox">
                                                        <input
                                                            type="checkbox"
                                                            className="custom-control-input"
                                                            id={checkboxId}
                                                            checked={checked}
                                                            disabled={
                                                                !isAdmin || toggleMutation.isPending
                                                            }
                                                            onChange={() =>
                                                                toggleMutation.mutate({
                                                                    userId: user.id,
                                                                    roleCode: role.code,
                                                                    currentlyGranted: checked,
                                                                })
                                                            }
                                                        />
                                                        <label
                                                            className="custom-control-label"
                                                            htmlFor={checkboxId}
                                                            aria-label={`${role.name} for ${user.username}`}
                                                        ></label>
                                                    </div>
                                                </td>
                                            );
                                        })}
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                <div className="card-footer text-center">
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
                        onClick={() => setPage((p) => (p - 1 < 0 ? pageCount - 1 : p - 1))}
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
        </div>
    );
}
