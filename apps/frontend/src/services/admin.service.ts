import {
    DashboardSummaryDto,
    OrderDto,
    OrderStatus,
    PaginatedData,
    PaymentStatus,
    RoleCode,
    RoleDto,
    UserAuthorityEntryDto,
    UserDto,
} from '@webshop/contracts';
import { apiFetch } from '../lib/api-client';

export const adminApi = {
    getDashboardSummary: () =>
        apiFetch<DashboardSummaryDto>('/dashboard/summary', { cache: 'no-store' }),

    getUsers: (params: { page?: number; limit?: number; search?: string } = {}) => {
        const qs = new URLSearchParams();
        if (params.page) qs.set('page', String(params.page));
        if (params.limit) qs.set('limit', String(params.limit));
        if (params.search) qs.set('search', params.search);
        const q = qs.toString();
        return apiFetch<PaginatedData<UserDto>>(`/users${q ? `?${q}` : ''}`, { cache: 'no-store' });
    },

    createUser: (payload: {
        username: string;
        password: string;
        fullname: string;
        email: string;
        avatarMediaId?: string | null;
    }) =>
        apiFetch<UserDto>('/users', {
            method: 'POST',
            body: payload,
        }),

    updateUser: (
        id: number,
        payload: {
            username?: string;
            password?: string;
            fullname?: string;
            email?: string;
            avatarMediaId?: string | null;
            isActive?: boolean;
        },
    ) =>
        apiFetch<UserDto>(`/users/${id}`, {
            method: 'PATCH',
            body: payload,
        }),

    deleteUser: (id: number) =>
        apiFetch<{ deleted: boolean }>(`/users/${id}`, {
            method: 'DELETE',
        }),

    getRoles: () => apiFetch<RoleDto[]>('/roles'),

    getAuthorities: () =>
        apiFetch<UserAuthorityEntryDto[]>('/users/authorities', { cache: 'no-store' }),

    grantRole: (userId: number, roleCode: RoleCode) =>
        apiFetch<UserAuthorityEntryDto>(`/users/${userId}/roles`, {
            method: 'POST',
            body: { roleCode },
        }),

    revokeRole: (userId: number, roleCode: RoleCode) =>
        apiFetch<{ revoked: boolean }>(`/users/${userId}/roles/${roleCode}`, {
            method: 'DELETE',
        }),

    getAllOrders: (
        params: {
            page?: number;
            limit?: number;
            orderStatus?: OrderStatus;
            paymentStatus?: PaymentStatus;
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 100));
        if (params.orderStatus) qs.set('orderStatus', params.orderStatus);
        if (params.paymentStatus) qs.set('paymentStatus', params.paymentStatus);
        return apiFetch<PaginatedData<OrderDto>>(`/orders?${qs.toString()}`, {
            cache: 'no-store',
        });
    },

    getOrderDetail: (orderId: number) =>
        apiFetch<OrderDto>(`/orders/${orderId}`, {
            cache: 'no-store',
        }),

    updateOrderStatus: (orderId: number, orderStatus: OrderStatus) =>
        apiFetch<OrderDto>(`/orders/${orderId}/status`, {
            method: 'PATCH',
            body: { orderStatus },
        }),

    confirmOrderRefund: (
        orderId: number,
        payload: { externalRefundTransactionId?: string; reason?: string } = {},
    ) =>
        apiFetch<OrderDto>(`/orders/${orderId}/refund`, {
            method: 'POST',
            body: payload,
        }),
};
