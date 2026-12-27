'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CartDto } from '@webshop/contracts';
import { useRouter } from 'next/navigation';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { ApiClientError } from '../../lib/api-client';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { shoppingApi } from '../../services/shopping.service';
import { useToastStore } from '../../stores/toast.store';
import { useAuthSession } from '../auth/useAuth';

export function useCart(enabled = true) {
    return useQuery({
        queryKey: QUERY_KEYS.cart,
        queryFn: () => shoppingApi.getCart(),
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
            router.push(buildLoginUrlWithReturn());
            return false;
        }
        return true;
    };

    const syncCartQueries = (updatedCart: unknown) => {
        queryClient.setQueryData(QUERY_KEYS.cart, updatedCart);
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.checkoutQuote });
    };

    const addMutation = useMutation({
        mutationFn: ({ productId, quantity }: { productId: number; quantity?: number }) =>
            shoppingApi.addToCart(productId, quantity ?? 1),
        onSuccess: (updatedCart) => {
            syncCartQueries(updatedCart);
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
        onMutate: async ({ productId, quantity }) => {
            await queryClient.cancelQueries({ queryKey: QUERY_KEYS.cart });
            const previousCart = queryClient.getQueryData<CartDto>(QUERY_KEYS.cart);
            if (previousCart) {
                const nextItems = previousCart.items.map((item) => {
                    if (item.productId !== productId) return item;
                    const subtotalNum = Number((item.unitPriceNumber * quantity).toFixed(2));
                    return {
                        ...item,
                        quantity,
                        subtotal: subtotalNum.toFixed(2),
                        subtotalNumber: subtotalNum,
                    };
                });
                const totalQuantity = nextItems.reduce((sum, it) => sum + it.quantity, 0);
                const totalAmountNumber = Number(
                    nextItems.reduce((sum, it) => sum + it.subtotalNumber, 0).toFixed(2),
                );
                queryClient.setQueryData<CartDto>(QUERY_KEYS.cart, {
                    ...previousCart,
                    items: nextItems,
                    totalQuantity,
                    totalAmount: totalAmountNumber.toFixed(2),
                    totalAmountNumber,
                });
            }
            return { previousCart };
        },
        onSuccess: (updatedCart) => {
            syncCartQueries(updatedCart);
        },
        onError: (err: unknown, _vars, context) => {
            if (context?.previousCart) {
                queryClient.setQueryData(QUERY_KEYS.cart, context.previousCart);
            }
            const msg = err instanceof ApiClientError ? err.message : 'Lỗi khi cập nhật số lượng!';
            showToast('error', msg);
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
        },
    });

    const removeMutation = useMutation({
        mutationFn: (productId: number) => shoppingApi.removeFromCart(productId),
        onMutate: async (productId) => {
            await queryClient.cancelQueries({ queryKey: QUERY_KEYS.cart });
            const previousCart = queryClient.getQueryData<CartDto>(QUERY_KEYS.cart);
            if (previousCart) {
                const nextItems = previousCart.items.filter((item) => item.productId !== productId);
                const totalQuantity = nextItems.reduce((sum, it) => sum + it.quantity, 0);
                const totalAmountNumber = Number(
                    nextItems.reduce((sum, it) => sum + it.subtotalNumber, 0).toFixed(2),
                );
                queryClient.setQueryData<CartDto>(QUERY_KEYS.cart, {
                    ...previousCart,
                    items: nextItems,
                    totalQuantity,
                    totalAmount: totalAmountNumber.toFixed(2),
                    totalAmountNumber,
                });
            }
            return { previousCart };
        },
        onSuccess: (updatedCart) => {
            syncCartQueries(updatedCart);
            showToast('success', 'Đã xóa sản phẩm khỏi giỏ hàng!');
        },
        onError: (_err, _vars, context) => {
            if (context?.previousCart) {
                queryClient.setQueryData(QUERY_KEYS.cart, context.previousCart);
            }
            showToast('error', 'Lỗi khi xóa sản phẩm!');
        },
    });

    const clearMutation = useMutation({
        mutationFn: () => shoppingApi.clearCart(),
        onSuccess: (updatedCart) => {
            syncCartQueries(updatedCart);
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
        addAndGoToCart: async (productId: number, quantity = 1) => {
            if (!ensureLoggedIn()) return;
            try {
                const updatedCart = await addMutation.mutateAsync({ productId, quantity });
                syncCartQueries(updatedCart);
                setTimeout(() => {
                    router.push('/cart/view');
                }, 400);
            } catch {
                // handled in onError
            }
        },
        addAndCheckout: async (
            productId: number,
            quantity = 1,
            routerOverride?: { push: (href: string) => void },
        ) => {
            if (!ensureLoggedIn()) return;
            try {
                const updatedCart = await shoppingApi.addToCart(productId, quantity);
                syncCartQueries(updatedCart);
                (routerOverride ?? router).push('/cart/checkout');
            } catch (err) {
                const msg =
                    err instanceof ApiClientError
                        ? err.message
                        : 'Không thể thêm sản phẩm để mua ngay.';
                showToast('error', msg);
            }
        },
        addBatchToCart: async (
            entries: Array<{ productId: number; quantity: number }>,
            redirectTo?: string,
        ) => {
            if (!ensureLoggedIn()) return;
            let added = 0;
            let skipped = 0;
            let lastCart: unknown = null;
            for (const entry of entries) {
                try {
                    lastCart = await shoppingApi.addToCart(entry.productId, entry.quantity);
                    added += 1;
                } catch {
                    skipped += 1;
                }
            }
            if (lastCart) {
                syncCartQueries(lastCart);
            } else {
                void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
            }
            if (added > 0 && skipped === 0) {
                showToast('success', `Đã thêm ${added} sản phẩm vào giỏ hàng!`);
                if (redirectTo) router.push(redirectTo);
            } else if (added > 0 && skipped > 0) {
                showToast(
                    'warning',
                    `Đã thêm ${added} sản phẩm vào giỏ (${skipped} sản phẩm tạm hết hàng hoặc vượt tồn kho).`,
                );
                if (redirectTo) router.push(redirectTo);
            } else {
                showToast('error', 'Các sản phẩm này hiện đã hết hàng hoặc ngừng kinh doanh.');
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
