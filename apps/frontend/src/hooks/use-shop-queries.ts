'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { authApi } from '../services/auth.service';
import { catalogApi } from '../services/catalog.service';
import { shoppingApi } from '../services/shopping.service';
import { useToastStore } from '../stores/toast.store';
import { ApiClientError } from '../lib/api-client';

export const QUERY_KEYS = {
    session: ['auth', 'session'] as const,
    siteSettings: ['site', 'settings'] as const,
    categories: ['catalog', 'categories'] as const,
    cart: ['shopping', 'cart'] as const,
    wishlist: ['shopping', 'wishlist'] as const,
    myOrders: ['shopping', 'my-orders'] as const,
    dashboard: ['admin', 'dashboard'] as const,
    adminProducts: ['admin', 'products'] as const,
    adminOrders: ['admin', 'orders'] as const,
    adminUsers: ['admin', 'users'] as const,
    adminRoles: ['admin', 'roles'] as const,
    adminAuthorities: ['admin', 'authorities'] as const,
    adminInventorySummary: ['admin', 'inventory', 'summary'] as const,
    adminInventoryProducts: ['admin', 'inventory', 'products'] as const,
    adminInventoryTx: ['admin', 'inventory', 'transactions'] as const,
    adminAuditLogs: ['admin', 'audit-logs'] as const,
    adminContacts: ['admin', 'contacts'] as const,
    adminSubscribers: ['admin', 'subscribers'] as const,
    adminDeletedCategories: ['admin', 'deleted-categories'] as const,
    adminSiteSettings: ['admin', 'site-settings'] as const,
    adminCustomerSupport: ['admin', 'customer-support'] as const,
};

export function useSiteSettings() {
    return useQuery({
        queryKey: QUERY_KEYS.siteSettings,
        queryFn: () => catalogApi.getPublicSiteSettings(),
        staleTime: 60_000,
        retry: 0,
    });
}

export function useAuthSession() {
    return useQuery({
        queryKey: QUERY_KEYS.session,
        queryFn: () => authApi.getSession(),
        staleTime: 30_000,
    });
}

export function useCategories() {
    return useQuery({
        queryKey: QUERY_KEYS.categories,
        queryFn: () => catalogApi.getCategories(),
        staleTime: 60_000,
    });
}

export function useCart(enabled = true) {
    return useQuery({
        queryKey: QUERY_KEYS.cart,
        queryFn: () => shoppingApi.getCart(),
        enabled,
    });
}

export function useWishlist(enabled = true) {
    return useQuery({
        queryKey: QUERY_KEYS.wishlist,
        queryFn: () => shoppingApi.getWishlist(),
        enabled,
    });
}

export function useCartActions() {
    const queryClient = useQueryClient();
    const router = useRouter();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();

    const ensureLoggedIn = (): boolean => {
        if (!session?.authenticated) {
            showToast('warning', 'Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng!');
            router.push('/auth/login/form');
            return false;
        }
        return true;
    };

    const addMutation = useMutation({
        mutationFn: ({ productId, quantity }: { productId: number; quantity?: number }) =>
            shoppingApi.addToCart(productId, quantity ?? 1),
        onSuccess: (updatedCart) => {
            queryClient.setQueryData(QUERY_KEYS.cart, updatedCart);
            showToast('success', 'Đã thêm sản phẩm vào giỏ hàng!');
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError ? err.message : 'Lỗi khi thêm sản phẩm vào giỏ hàng!';
            showToast('error', msg);
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({ productId, quantity }: { productId: number; quantity: number }) =>
            shoppingApi.updateCartQuantity(productId, quantity),
        onSuccess: (updatedCart) => {
            queryClient.setQueryData(QUERY_KEYS.cart, updatedCart);
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi khi cập nhật số lượng!';
            showToast('error', msg);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
        },
    });

    const removeMutation = useMutation({
        mutationFn: (productId: number) => shoppingApi.removeFromCart(productId),
        onSuccess: (updatedCart) => {
            queryClient.setQueryData(QUERY_KEYS.cart, updatedCart);
            showToast('success', 'Đã xóa sản phẩm khỏi giỏ hàng!');
        },
        onError: () => {
            showToast('error', 'Lỗi khi xóa sản phẩm!');
        },
    });

    const clearMutation = useMutation({
        mutationFn: () => shoppingApi.clearCart(),
        onSuccess: (updatedCart) => {
            queryClient.setQueryData(QUERY_KEYS.cart, updatedCart);
            showToast('success', 'Đã xóa tất cả sản phẩm trong giỏ hàng!');
        },
        onError: () => {
            showToast('error', 'Lỗi khi xóa giỏ hàng!');
        },
    });

    return {
        addToCart: (productId: number, quantity = 1) => {
            if (!ensureLoggedIn()) return;
            addMutation.mutate({ productId, quantity });
        },
        addAndGoToCart: async (productId: number) => {
            if (!ensureLoggedIn()) return;
            try {
                const updatedCart = await addMutation.mutateAsync({ productId, quantity: 1 });
                queryClient.setQueryData(QUERY_KEYS.cart, updatedCart);
                setTimeout(() => {
                    router.push('/cart/view');
                }, 600);
            } catch {
                // handled in onError
            }
        },
        updateQuantity: (productId: number, quantity: number) => {
            if (!session?.authenticated) return;
            if (quantity <= 0) {
                removeMutation.mutate(productId);
                return;
            }
            updateMutation.mutate({ productId, quantity });
        },
        removeFromCart: (productId: number) => {
            if (!session?.authenticated) return;
            removeMutation.mutate(productId);
        },
        clearCart: () => {
            if (!session?.authenticated) return;
            clearMutation.mutate();
        },
        isPending:
            addMutation.isPending ||
            updateMutation.isPending ||
            removeMutation.isPending ||
            clearMutation.isPending,
    };
}

export function useWishlistActions() {
    const queryClient = useQueryClient();
    const router = useRouter();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const { data: wishlist } = useWishlist(Boolean(session?.authenticated));

    const toggleMutation = useMutation({
        mutationFn: (productId: number) => shoppingApi.toggleWishlist(productId),
        onSuccess: (res) => {
            showToast('success', res.message);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
        },
        onError: (err: unknown) => {
            const msg = err instanceof ApiClientError ? err.message : 'Có lỗi xảy ra';
            showToast('error', msg);
        },
    });

    const removeMutation = useMutation({
        mutationFn: (productId: number) => shoppingApi.removeWishlist(productId),
        onSuccess: (res) => {
            showToast('success', res.message);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
        },
        onError: (err: unknown) => {
            const msg =
                err instanceof ApiClientError ? err.message : 'Có lỗi xảy ra khi xóa sản phẩm';
            showToast('error', msg);
        },
    });

    const isFavorite = (productId: number): boolean => {
        if (!session?.authenticated || !wishlist) return false;
        return wishlist.productIds.includes(productId);
    };

    return {
        isFavorite,
        toggleFavorite: (productId: number) => {
            if (!session?.authenticated) {
                showToast('warning', 'Bạn cần đăng nhập để sử dụng tính năng này');
                router.push('/auth/login/form');
                return;
            }
            toggleMutation.mutate(productId);
        },
        removeFromFavorites: (productId: number) => {
            if (!session?.authenticated) return;
            removeMutation.mutate(productId);
        },
        isPending: toggleMutation.isPending || removeMutation.isPending,
    };
}
