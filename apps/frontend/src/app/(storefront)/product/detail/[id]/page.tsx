import React from 'react';
import { notFound } from 'next/navigation';
import { ProductDetailDto } from '@webshop/contracts';
import { ApiClientError } from '../../../../../lib/server-api';
import { fetchProductDetailServer } from '../../../../../services/catalog.server';
import { ProductDetailView } from '../../../../../features/catalog/ProductDetailView';

export const dynamic = 'force-dynamic';

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    if (!/^\d+$/.test(id) || Number(id) <= 0) {
        notFound();
    }

    let product: ProductDetailDto;
    try {
        product = await fetchProductDetailServer(id);
    } catch (err) {
        if (err instanceof ApiClientError && (err.statusCode === 404 || err.statusCode === 400)) {
            notFound();
        }
        throw err;
    }

    if (!product) {
        notFound();
    }

    return <ProductDetailView initialProduct={product} />;
}
