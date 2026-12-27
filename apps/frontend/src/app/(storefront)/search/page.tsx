import React, { Suspense } from 'react';
import { SearchCatalogView } from '../../../features/catalog/SearchCatalogView';

export default function SearchPage() {
    return (
        <Suspense fallback={<div className="py-5 text-center">Đang tải...</div>}>
            <SearchCatalogView />
        </Suspense>
    );
}
