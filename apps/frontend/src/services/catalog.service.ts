import {
    CategoryDto,
    MediaDto,
    PaginatedData,
    ProductDetailDto,
    ProductDto,
    ProductReviewDto,
    ProductReviewsResponseDto,
    ProductSortOption,
    SiteSettingsDto,
    UpsertProductReviewPayload,
} from '@webshop/contracts';
import { apiFetch, type ApiFetchOptions } from '../lib/api-client';

export const catalogApi = {
    getCategories: () => apiFetch<CategoryDto[]>('/categories'),

    getPublicSiteSettings: () => apiFetch<SiteSettingsDto>('/settings/public'),

    createCategory: (payload: { id?: string; name: string; note?: string; description?: string }) =>
        apiFetch<CategoryDto>('/categories', {
            method: 'POST',
            body: payload,
        }),

    updateCategory: (id: string, payload: { name?: string; note?: string; description?: string }) =>
        apiFetch<CategoryDto>(`/categories/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: payload,
        }),

    deleteCategory: (id: string) =>
        apiFetch<{ deleted: boolean }>(`/categories/${encodeURIComponent(id)}`, {
            method: 'DELETE',
        }),

    getProducts: (
        params: {
            page?: number;
            limit?: number;
            categoryId?: string;
            keyword?: string;
            available?: boolean;
            minPrice?: number;
            maxPrice?: number;
            sort?: ProductSortOption;
        } = {},
        options?: ApiFetchOptions,
    ) => {
        const qs = new URLSearchParams();
        if (params.page) qs.set('page', String(params.page));
        if (params.limit) qs.set('limit', String(params.limit));
        if (params.categoryId) qs.set('categoryId', params.categoryId);
        if (params.keyword) qs.set('keyword', params.keyword);
        if (params.available !== undefined) qs.set('available', String(params.available));
        if (params.minPrice !== undefined && Number.isFinite(params.minPrice)) {
            qs.set('minPrice', String(params.minPrice));
        }
        if (params.maxPrice !== undefined && Number.isFinite(params.maxPrice)) {
            qs.set('maxPrice', String(params.maxPrice));
        }
        if (params.sort) qs.set('sort', params.sort);
        const query = qs.toString();
        return apiFetch<PaginatedData<ProductDto>>(`/products${query ? `?${query}` : ''}`, options);
    },

    getProductDetail: (id: number | string) =>
        apiFetch<ProductDetailDto>(`/products/${encodeURIComponent(String(id))}`, {
            cache: 'no-store',
        }),

    getProductReviews: (productId: number | string) =>
        apiFetch<ProductReviewsResponseDto>(
            `/products/${encodeURIComponent(String(productId))}/reviews`,
            { cache: 'no-store' },
        ),

    upsertProductReview: (productId: number | string, payload: UpsertProductReviewPayload) =>
        apiFetch<ProductReviewDto>(`/products/${encodeURIComponent(String(productId))}/reviews`, {
            method: 'POST',
            body: payload,
        }),

    deleteProductReview: (productId: number | string, reviewId: string) =>
        apiFetch<{ deleted: boolean }>(
            `/products/${encodeURIComponent(String(productId))}/reviews/${encodeURIComponent(reviewId)}`,
            { method: 'DELETE' },
        ),

    createProduct: (payload: {
        name: string;
        price: number;
        quantity: number;
        categoryId: string;
        available: boolean;
        primaryMediaId?: string | null;
        createDate?: string;
    }) =>
        apiFetch<ProductDto>('/products', {
            method: 'POST',
            body: payload,
        }),

    updateProduct: (
        id: number,
        payload: {
            name?: string;
            price?: number;
            quantity?: number;
            categoryId?: string;
            available?: boolean;
            primaryMediaId?: string | null;
            createDate?: string;
        },
    ) =>
        apiFetch<ProductDto>(`/products/${id}`, {
            method: 'PUT',
            body: payload,
        }),

    deleteProduct: (id: number) =>
        apiFetch<{ deleted: boolean }>(`/products/${id}`, {
            method: 'DELETE',
        }),

    uploadMedia: (file: File, purpose: 'PRODUCT' | 'CATEGORY' | 'AVATAR' = 'PRODUCT') => {
        const formData = new FormData();
        formData.append('file', file);
        return apiFetch<MediaDto>(`/media/upload?purpose=${purpose}`, {
            method: 'POST',
            body: formData,
        });
    },

    submitContact: (payload: { name: string; email: string; phone?: string; message: string }) =>
        apiFetch<{ id: string; message: string }>('/notifications/contact', {
            method: 'POST',
            body: payload,
        }),

    subscribeNewsletter: (email: string) =>
        apiFetch<{ id: string; email: string; alreadySubscribed: boolean; message: string }>(
            '/notifications/newsletter',
            {
                method: 'POST',
                body: { email },
            },
        ),
};
