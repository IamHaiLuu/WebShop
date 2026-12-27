import React from 'react';
import { PaginatedData, ProductDto } from '@webshop/contracts';
import { HomeCatalogView } from '../../../features/products/HomeCatalogView';
import { normalizeHomeCatalogParams } from '../../../features/products/catalog-params';
import { catalogApi } from '../../../services/catalog.service';

export const dynamic = 'force-dynamic';

export default async function LegacyIndexAliasPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string; size?: string; cid?: string }>;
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
        initialCatalogData = await catalogApi.getProducts(
            {
                page: safePage0 + 1,
                limit: safeSize,
                categoryId: normalizedCid,
            },
            { cache: 'no-store' },
        );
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
