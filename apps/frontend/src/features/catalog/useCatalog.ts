'use client';

import { useQuery } from '@tanstack/react-query';
import { PaginatedData, ProductDetailDto, ProductDto } from '@webshop/contracts';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { catalogApi } from '../../services/catalog.service';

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
    initialData?: PaginatedData<ProductDto>;
}) {
    const { safePage0, safeSize, normalizedCid, initialData } = params;
    return useQuery({
        queryKey: [...QUERY_KEYS.homeProducts, safePage0, safeSize, normalizedCid ?? 'all'],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                categoryId: normalizedCid,
            }),
        initialData,
        staleTime: 30_000,
    });
}

export function useSearchCatalogQuery(params: {
    keyword: string;
    cid?: string;
    safePage0: number;
    safeSize: number;
}) {
    const { keyword, cid, safePage0, safeSize } = params;
    return useQuery({
        queryKey: [...QUERY_KEYS.searchProducts, keyword, cid ?? 'all', safePage0, safeSize],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                keyword: keyword || undefined,
                categoryId: cid,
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
