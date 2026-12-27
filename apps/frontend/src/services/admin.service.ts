import {
    AdminContactMessageDto,
    AdminInventoryAdjustPayload,
    AdminNewsletterSubscriberDto,
    AdminOrderOverridePayload,
    AuditLogDto,
    CategoryDto,
    ContactTicketStatus,
    CouponDto,
    CreateCouponPayload,
    CustomerSupportSummaryDto,
    DashboardSummaryDto,
    InventorySummaryDto,
    InventoryTransactionDto,
    InventoryTxType,
    OrderDto,
    OrderStatus,
    OrderSupportNotePayload,
    PaginatedData,
    PaymentStatus,
    ProductDto,
    RoleCode,
    RoleDto,
    SiteSettingsDto,
    UpdateContactTicketPayload,
    UpdateCouponPayload,
    UpdateSiteSettingsPayload,
    UserAuthorityEntryDto,
    UserDto,
} from '@webshop/contracts';
import { apiFetch } from '../lib/api-client';

export const adminApi = {
    getDashboardSummary: (days?: 7 | 30 | 90) => {
        const qs = days ? `?days=${days}` : '';
        return apiFetch<DashboardSummaryDto>(`/dashboard/summary${qs}`, { cache: 'no-store' });
    },

    clearSystemCache: () =>
        apiFetch<{ clearedPrefixes: string[]; clearedAt: string }>('/dashboard/clear-cache', {
            method: 'POST',
        }),

    getUsers: (
        params: {
            page?: number;
            limit?: number;
            search?: string;
            status?: 'all' | 'active' | 'locked' | 'deleted';
        } = {},
    ) => {
        const qs = new URLSearchParams();
        if (params.page) qs.set('page', String(params.page));
        if (params.limit) qs.set('limit', String(params.limit));
        if (params.search && params.search.trim()) qs.set('search', params.search.trim());
        if (params.status && params.status !== 'all') qs.set('status', params.status);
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
            requiresPasswordReset?: boolean;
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

    restoreUser: (id: number) =>
        apiFetch<UserDto>(`/users/${id}/restore`, {
            method: 'POST',
        }),

    revokeUserSessions: (id: number) =>
        apiFetch<{ revoked: boolean }>(`/users/${id}/revoke-sessions`, {
            method: 'POST',
        }),

    getCustomerSupportSummary: (userId: number) =>
        apiFetch<CustomerSupportSummaryDto>(`/users/${userId}/support-summary`, {
            cache: 'no-store',
        }),

    sendCustomerPasswordReset: (userId: number) =>
        apiFetch<{
            email: string;
            resetLink: string;
            expiresAt: string;
            deliveryMode: 'smtp' | 'console';
        }>(`/users/${userId}/send-password-reset`, {
            method: 'POST',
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
            search?: string;
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 10));
        if (params.orderStatus) qs.set('orderStatus', params.orderStatus);
        if (params.paymentStatus) qs.set('paymentStatus', params.paymentStatus);
        if (params.search && params.search.trim()) qs.set('search', params.search.trim());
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

    adminOverrideOrder: (orderId: number, payload: AdminOrderOverridePayload) =>
        apiFetch<OrderDto>(`/orders/${orderId}/admin-override`, {
            method: 'PATCH',
            body: payload,
        }),

    updateOrderSupportNote: (orderId: number, payload: OrderSupportNotePayload) =>
        apiFetch<OrderDto>(`/orders/${orderId}/support-note`, {
            method: 'PATCH',
            body: payload,
        }),

    getInventorySummary: () =>
        apiFetch<InventorySummaryDto>('/inventory/summary', { cache: 'no-store' }),

    getAdminProducts: (
        params: {
            page?: number;
            limit?: number;
            categoryId?: string;
            keyword?: string;
            stockStatus?: 'all' | 'low' | 'out' | 'hidden' | 'deleted';
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 15));
        if (params.categoryId) qs.set('categoryId', params.categoryId);
        if (params.keyword && params.keyword.trim()) qs.set('keyword', params.keyword.trim());
        if (params.stockStatus && params.stockStatus !== 'all') {
            qs.set('stockStatus', params.stockStatus);
        }
        return apiFetch<PaginatedData<ProductDto>>(`/products/admin/list?${qs.toString()}`, {
            cache: 'no-store',
        });
    },

    restoreProduct: (productId: number) =>
        apiFetch<ProductDto>(`/products/${productId}/restore`, {
            method: 'POST',
        }),

    getInventoryTransactions: (
        params: {
            page?: number;
            limit?: number;
            productId?: number;
            orderId?: number;
            type?: InventoryTxType;
            search?: string;
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 15));
        if (params.productId) qs.set('productId', String(params.productId));
        if (params.orderId) qs.set('orderId', String(params.orderId));
        if (params.type) qs.set('type', params.type);
        if (params.search && params.search.trim()) qs.set('search', params.search.trim());
        return apiFetch<PaginatedData<InventoryTransactionDto>>(
            `/inventory/transactions?${qs.toString()}`,
            { cache: 'no-store' },
        );
    },

    adjustInventory: (payload: AdminInventoryAdjustPayload) =>
        apiFetch<ProductDto>('/inventory/adjust', {
            method: 'POST',
            body: payload,
        }),

    releaseExpiredReservations: () =>
        apiFetch<{ releasedCount: number }>('/inventory/release-expired', {
            method: 'POST',
        }),

    getDeletedCategories: () =>
        apiFetch<CategoryDto[]>('/categories/admin/deleted', { cache: 'no-store' }),

    restoreCategory: (categoryId: string) =>
        apiFetch<CategoryDto>(`/categories/${encodeURIComponent(categoryId)}/restore`, {
            method: 'POST',
        }),

    getAuditLogs: (
        params: {
            page?: number;
            limit?: number;
            action?: string;
            entityType?: string;
            entityId?: string;
            search?: string;
            fromDate?: string;
            toDate?: string;
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 20));
        if (params.action && params.action.trim()) qs.set('action', params.action.trim());
        if (params.entityType && params.entityType.trim()) {
            qs.set('entityType', params.entityType.trim());
        }
        if (params.entityId && params.entityId.trim()) qs.set('entityId', params.entityId.trim());
        if (params.search && params.search.trim()) qs.set('search', params.search.trim());
        if (params.fromDate) qs.set('fromDate', params.fromDate);
        if (params.toDate) qs.set('toDate', params.toDate);
        return apiFetch<PaginatedData<AuditLogDto>>(`/audit-logs?${qs.toString()}`, {
            cache: 'no-store',
        });
    },

    getContactMessages: (
        params: {
            page?: number;
            limit?: number;
            search?: string;
            status?: 'all' | ContactTicketStatus;
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 15));
        if (params.search && params.search.trim()) qs.set('search', params.search.trim());
        if (params.status && params.status !== 'all') qs.set('status', params.status);
        return apiFetch<PaginatedData<AdminContactMessageDto>>(
            `/notifications/contacts?${qs.toString()}`,
            { cache: 'no-store' },
        );
    },

    updateContactTicket: (id: string, payload: UpdateContactTicketPayload) =>
        apiFetch<AdminContactMessageDto>(`/notifications/contacts/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: payload,
        }),

    getSiteSettings: () => apiFetch<SiteSettingsDto>('/settings/admin', { cache: 'no-store' }),

    updateSiteSettings: (payload: UpdateSiteSettingsPayload) =>
        apiFetch<SiteSettingsDto>('/settings/admin', {
            method: 'PATCH',
            body: payload,
        }),

    resetSiteSettings: () =>
        apiFetch<SiteSettingsDto>('/settings/admin/reset', {
            method: 'POST',
        }),

    deleteContactMessage: (id: string) =>
        apiFetch<{ deleted: boolean }>(`/notifications/contacts/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        }),

    getNewsletterSubscribers: (
        params: {
            page?: number;
            limit?: number;
            search?: string;
            status?: 'all' | 'active' | 'inactive';
        } = {},
    ) => {
        const qs = new URLSearchParams();
        qs.set('page', String(params.page ?? 1));
        qs.set('limit', String(params.limit ?? 20));
        if (params.search && params.search.trim()) qs.set('search', params.search.trim());
        if (params.status && params.status !== 'all') qs.set('status', params.status);
        return apiFetch<PaginatedData<AdminNewsletterSubscriberDto>>(
            `/notifications/subscribers?${qs.toString()}`,
            { cache: 'no-store' },
        );
    },

    updateSubscriberStatus: (id: string, isActive: boolean) =>
        apiFetch<AdminNewsletterSubscriberDto>(
            `/notifications/subscribers/${encodeURIComponent(id)}`,
            {
                method: 'PATCH',
                body: { isActive },
            },
        ),

    getCoupons: () => apiFetch<CouponDto[]>('/coupons', { cache: 'no-store' }),

    createCoupon: (payload: CreateCouponPayload) =>
        apiFetch<CouponDto>('/coupons', {
            method: 'POST',
            body: payload,
        }),

    updateCoupon: (id: string, payload: UpdateCouponPayload) =>
        apiFetch<CouponDto>(`/coupons/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: payload,
        }),

    deleteCoupon: (id: string) =>
        apiFetch<{ deleted: boolean }>(`/coupons/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        }),
};
