import React from 'react';
import { notFound } from 'next/navigation';
import { ProductDetailDto } from '@webshop/contracts';
import { ApiClientError } from '../../../../../lib/api-client';
import { catalogApi } from '../../../../../services/catalog.service';
import { ProductDetailView } from './ProductDetailView';

export const dynamic = 'force-dynamic';

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    if (!/^\d+$/.test(id) || Number(id) <= 0) {
        notFound();
    }

    let product: ProductDetailDto;
    try {
        product = await catalogApi.getProductDetail(id);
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
