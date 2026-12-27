'use client';

import React from 'react';
import Link from 'next/link';
import { formatUsdPrice } from '@webshop/shared-utils';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../lib/media-url';
import { useRecentlyViewed } from './useRecentlyViewed';

export function RecentlyViewedStrip({
    excludeProductId,
    title = 'Sản phẩm bạn vừa xem',
}: {
    excludeProductId?: number;
    title?: string;
}) {
    const { items, clearAll } = useRecentlyViewed(excludeProductId);

    if (items.length === 0) {
        return null;
    }

    return (
        <section className="py-4 border-top mt-4" aria-label={title}>
            <div className="container">
                <div className="d-flex justify-content-between align-items-center mb-3">
                    <h4 className="mb-0" style={{ fontSize: '18px', fontWeight: 600 }}>
                        {title}
                    </h4>
                    <button
                        type="button"
                        className="btn btn-link btn-sm text-muted text-decoration-none p-0"
                        onClick={clearAll}
                    >
                        Xóa lịch sử xem
                    </button>
                </div>

                <div className="row g-3">
                    {items.slice(0, 4).map((prod) => (
                        <div className="col-6 col-md-3" key={prod.id}>
                            <div className="border bg-white p-2 h-100 d-flex flex-column">
                                <Link
                                    href={`/product/detail/${prod.id}`}
                                    className="d-block text-center mb-2"
                                    title={prod.name}
                                >
                                    <img
                                        src={resolveBackendThumbnailUrl(prod)}
                                        alt={prod.name}
                                        width={180}
                                        height={120}
                                        loading="lazy"
                                        decoding="async"
                                        onError={handleProductImageError}
                                        style={{
                                            width: '100%',
                                            height: '120px',
                                            objectFit: 'contain',
                                        }}
                                    />
                                </Link>
                                <Link
                                    href={`/product/detail/${prod.id}`}
                                    className="text-dark text-decoration-none small fw-semibold text-truncate mb-1"
                                    title={prod.name}
                                >
                                    {prod.name}
                                </Link>
                                <div className="d-flex justify-content-between align-items-center mt-auto">
                                    <span className="fw-bold small" style={{ color: '#f76b6a' }}>
                                        {formatUsdPrice(prod.price)}
                                    </span>
                                    <span className="small text-muted" style={{ fontSize: '11px' }}>
                                        {prod.available && prod.quantity > 0
                                            ? 'Còn hàng'
                                            : 'Hết hàng'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
