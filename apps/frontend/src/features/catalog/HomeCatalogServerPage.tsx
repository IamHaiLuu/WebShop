import React from 'react';
import { PaginatedData, ProductDto } from '@webshop/contracts';
import { fetchProductsServer } from '../../services/catalog.server';
import { HomeCatalogView } from './HomeCatalogView';
import { normalizeHomeCatalogParams } from './catalog-params';

export interface HomeCatalogSearchParams {
    page?: string;
    size?: string;
    cid?: string;
}

export async function HomeCatalogServerPage({
    searchParams,
}: {
    searchParams: Promise<HomeCatalogSearchParams>;
}) {
    const sp = await searchParams;
    const rawPage0 = sp.page !== undefined ? Number(sp.page) : 0;
    const rawSize = sp.size !== undefined ? Number(sp.size) : 10;
    const { safePage0, safeSize, normalizedCid } = normalizeHomeCatalogParams({
        page0: rawPage0,
        size: rawSize,
        cid: sp.cid,
    });

    let initialCatalogData: PaginatedData<ProductDto> | undefined;
    try {
        initialCatalogData = await fetchProductsServer({
            page: safePage0 + 1,
            limit: safeSize,
            categoryId: normalizedCid,
        });
    } catch {
        initialCatalogData = undefined;
    }

    return (
        <HomeCatalogView
            page0={safePage0}
            size={safeSize}
            cid={normalizedCid}
            initialCatalogData={initialCatalogData}
            initialQueryKey={`${safePage0}:${safeSize}:${normalizedCid ?? 'all'}`}
        />
    );
}
