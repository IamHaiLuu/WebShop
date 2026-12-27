'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
    PaginatedData,
    ProductDetailDto,
    ProductDto,
    ProductSortOption,
    UpsertProductReviewPayload,
} from '@webshop/contracts';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { ApiClientError } from '../../lib/api-client';
import { catalogApi } from '../../services/catalog.service';
import { useToastStore } from '../../stores/toast.store';

export function useSiteSettings() {
    return useQuery({
        queryKey: QUERY_KEYS.siteSettings,
        queryFn: () => catalogApi.getPublicSiteSettings(),
        staleTime: 60_000,
        retry: 0,
    });
}

export function useCategories() {
    return useQuery({
        queryKey: QUERY_KEYS.categories,
        queryFn: () => catalogApi.getCategories(),
        staleTime: 60_000,
    });
}

export function useHomeCatalogQuery(params: {
    safePage0: number;
    safeSize: number;
    normalizedCid?: string;
    sort?: ProductSortOption;
    initialData?: PaginatedData<ProductDto>;
}) {
    const { safePage0, safeSize, normalizedCid, sort = 'id_asc', initialData } = params;
    return useQuery({
        queryKey: [...QUERY_KEYS.homeProducts, safePage0, safeSize, normalizedCid ?? 'all', sort],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                categoryId: normalizedCid,
                sort,
            }),
        initialData: sort === 'id_asc' ? initialData : undefined,
        staleTime: 30_000,
    });
}

export function useSearchCatalogQuery(params: {
    keyword: string;
    cid?: string;
    sort?: ProductSortOption;
    availableOnly?: boolean;
    minPrice?: number;
    maxPrice?: number;
    safePage0: number;
    safeSize: number;
}) {
    const {
        keyword,
        cid,
        sort = 'id_asc',
        availableOnly = false,
        minPrice,
        maxPrice,
        safePage0,
        safeSize,
    } = params;
    return useQuery({
        queryKey: [
            ...QUERY_KEYS.searchProducts,
            keyword,
            cid ?? 'all',
            sort,
            availableOnly ? 'avail' : 'all',
            minPrice ?? '',
            maxPrice ?? '',
            safePage0,
            safeSize,
        ],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                keyword: keyword || undefined,
                categoryId: cid,
                sort,
                available: availableOnly ? true : undefined,
                minPrice,
                maxPrice,
            }),
    });
}

export function useProductDetailQuery(initialProduct: ProductDetailDto) {
    return useQuery({
        queryKey: [...QUERY_KEYS.productDetail, String(initialProduct.id)],
        queryFn: () => catalogApi.getProductDetail(initialProduct.id),
        initialData: initialProduct,
    });
}

export function useProductReviewsQuery(productId: number) {
    return useQuery({
        queryKey: [...QUERY_KEYS.productReviews, productId],
        queryFn: () => catalogApi.getProductReviews(productId),
        staleTime: 30_000,
    });
}

export function useProductReviewActions(productId: number) {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const submitReviewMutation = useMutation({
        mutationFn: (payload: UpsertProductReviewPayload) =>
            catalogApi.upsertProductReview(productId, payload),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: [...QUERY_KEYS.productReviews, productId],
            });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.homeProducts });
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.searchProducts });
            showToast('success', 'Cảm ơn bạn! Đánh giá sản phẩm đã được lưu.');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể gửi đánh giá sản phẩm.',
            );
        },
    });

    const deleteReviewMutation = useMutation({
        mutationFn: (reviewId: string) => catalogApi.deleteProductReview(productId, reviewId),
        onSuccess: () => {
            void queryClient.invalidateQueries({
                queryKey: [...QUERY_KEYS.productReviews, productId],
            });
            showToast('success', 'Đã xóa đánh giá sản phẩm.');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể xóa đánh giá.',
            );
        },
    });

    return { submitReviewMutation, deleteReviewMutation };
}
