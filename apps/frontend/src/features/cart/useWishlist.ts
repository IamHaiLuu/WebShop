'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { WishlistDto } from '@webshop/contracts';
import { useRouter } from 'next/navigation';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { ApiClientError } from '../../lib/api-client';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { shoppingApi } from '../../services/shopping.service';
import { useToastStore } from '../../stores/toast.store';
import { useAuthSession } from '../auth/useAuth';

export function useWishlist(enabled = true) {
    return useQuery({
        queryKey: QUERY_KEYS.wishlist,
        queryFn: () => shoppingApi.getWishlist(),
        enabled,
    });
}

export function useWishlistActions() {
    const queryClient = useQueryClient();
    const router = useRouter();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const { data: wishlist } = useWishlist(Boolean(session?.authenticated));

    const toggleMutation = useMutation({
        mutationFn: (productId: number) => shoppingApi.toggleWishlist(productId),
        onMutate: async (productId) => {
            await queryClient.cancelQueries({ queryKey: QUERY_KEYS.wishlist });
            const previous = queryClient.getQueryData<WishlistDto>(QUERY_KEYS.wishlist);
            if (previous) {
                const exists = previous.productIds.includes(productId);
                const nextIds = exists
                    ? previous.productIds.filter((id) => id !== productId)
                    : [...previous.productIds, productId];
                const nextItems = exists
                    ? previous.items.filter((it) => it.id !== productId)
                    : previous.items;
                queryClient.setQueryData<WishlistDto>(QUERY_KEYS.wishlist, {
                    ...previous,
                    productIds: nextIds,
                    items: nextItems,
                    count: nextIds.length,
                });
            }
            return { previous };
        },
        onSuccess: (res) => {
            showToast('success', res.message);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
        },
        onError: (err: unknown, _vars, context) => {
            if (context?.previous) {
                queryClient.setQueryData(QUERY_KEYS.wishlist, context.previous);
            }
            const msg = err instanceof ApiClientError ? err.message : 'Có lỗi xảy ra';
            showToast('error', msg);
        },
    });

    const removeMutation = useMutation({
        mutationFn: (productId: number) => shoppingApi.removeWishlist(productId),
        onMutate: async (productId) => {
            await queryClient.cancelQueries({ queryKey: QUERY_KEYS.wishlist });
            const previous = queryClient.getQueryData<WishlistDto>(QUERY_KEYS.wishlist);
            if (previous) {
                const nextIds = previous.productIds.filter((id) => id !== productId);
                const nextItems = previous.items.filter((it) => it.id !== productId);
                queryClient.setQueryData<WishlistDto>(QUERY_KEYS.wishlist, {
                    ...previous,
                    productIds: nextIds,
                    items: nextItems,
                    count: nextIds.length,
                });
            }
            return { previous };
        },
        onSuccess: (res) => {
            showToast('success', res.message);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
        },
        onError: (err: unknown, _vars, context) => {
            if (context?.previous) {
                queryClient.setQueryData(QUERY_KEYS.wishlist, context.previous);
            }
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
                router.push(buildLoginUrlWithReturn());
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
