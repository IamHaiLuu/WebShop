import React from 'react';
import {
    type HomeCatalogSearchParams,
    HomeCatalogServerPage,
} from '../../features/catalog/HomeCatalogServerPage';

export const dynamic = 'force-dynamic';

export default async function HomePage({
    searchParams,
}: {
    searchParams: Promise<HomeCatalogSearchParams>;
}) {
    return <HomeCatalogServerPage searchParams={searchParams} />;
}
