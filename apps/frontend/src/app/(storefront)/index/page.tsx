import React from 'react';
import { HomeCatalogView } from '../../../features/products/HomeCatalogView';

export default async function LegacyIndexAliasPage({
    searchParams,
}: {
    searchParams: Promise<{ page?: string; size?: string; cid?: string }>;
}) {
    const sp = await searchParams;
    const page0 = sp.page ? Number(sp.page) : 0;
    const size = sp.size ? Number(sp.size) : 10;
    return <HomeCatalogView page0={page0} size={size} cid={sp.cid} />;
}
