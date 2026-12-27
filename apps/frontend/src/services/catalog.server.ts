import {
    PaginatedData,
    ProductDetailDto,
    ProductDto,
    ProductSortOption,
    SiteSettingsDto,
} from '@webshop/contracts';
import { serverApiFetch } from '../lib/server-api';

export async function fetchProductsServer(
    params: {
        page?: number;
        limit?: number;
        categoryId?: string;
        keyword?: string;
        available?: boolean;
        sort?: ProductSortOption;
    } = {},
): Promise<PaginatedData<ProductDto>> {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.categoryId) qs.set('categoryId', params.categoryId);
    if (params.keyword) qs.set('keyword', params.keyword);
    if (params.available !== undefined) qs.set('available', String(params.available));
    if (params.sort) qs.set('sort', params.sort);
    const query = qs.toString();
    return serverApiFetch<PaginatedData<ProductDto>>(`/products${query ? `?${query}` : ''}`);
}

export async function fetchProductDetailServer(id: number | string): Promise<ProductDetailDto> {
    return serverApiFetch<ProductDetailDto>(`/products/${encodeURIComponent(String(id))}`);
}

export async function fetchPublicSiteSettingsServer(): Promise<SiteSettingsDto> {
    return serverApiFetch<SiteSettingsDto>('/settings/public');
}
