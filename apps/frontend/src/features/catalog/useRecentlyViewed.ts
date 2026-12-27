'use client';

import { useCallback, useEffect, useState } from 'react';
import { ProductDto } from '@webshop/contracts';

const STORAGE_KEY = 'julie_recently_viewed_v1';
const MAX_ITEMS = 8;

export interface RecentlyViewedProductSummary {
    id: number;
    name: string;
    price: string;
    priceNumber: number;
    quantity: number;
    available: boolean;
    imageUrl: string;
    thumbnailUrl: string;
    categoryName: string;
    averageRating?: number;
    reviewCount?: number;
}

function readStored(): RecentlyViewedProductSummary[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (x): x is RecentlyViewedProductSummary =>
                Boolean(x) && typeof x.id === 'number' && typeof x.name === 'string',
        );
    } catch {
        return [];
    }
}

export function recordRecentlyViewedProduct(product: ProductDto): void {
    if (typeof window === 'undefined') return;
    const entry: RecentlyViewedProductSummary = {
        id: product.id,
        name: product.name,
        price: product.price,
        priceNumber: product.priceNumber,
        quantity: product.quantity,
        available: product.available,
        imageUrl: product.imageUrl,
        thumbnailUrl: product.thumbnailUrl,
        categoryName: product.category?.name ?? '',
        averageRating: product.averageRating,
        reviewCount: product.reviewCount,
    };
    const next = [entry, ...readStored().filter((item) => item.id !== product.id)].slice(
        0,
        MAX_ITEMS,
    );
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
        // ignore storage quota errors
    }
}

export function useRecentlyViewed(excludeProductId?: number) {
    const [items, setItems] = useState<RecentlyViewedProductSummary[]>([]);

    const refresh = useCallback(() => {
        const list = readStored();
        setItems(
            excludeProductId !== undefined ? list.filter((it) => it.id !== excludeProductId) : list,
        );
    }, [excludeProductId]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const clearAll = useCallback(() => {
        try {
            window.localStorage.removeItem(STORAGE_KEY);
        } catch {
            // ignore
        }
        setItems([]);
    }, []);

    return { items, clearAll };
}
