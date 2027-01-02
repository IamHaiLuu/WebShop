'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PaginatedData, ProductDto, ProductSortOption } from '@webshop/contracts';
import { withBasePath } from '../../lib/base-path';
import { HomeHeroBanner } from './HomeHeroBanner';
import { HomeProductGrid } from './HomeProductGrid';
import { HomeCatalogPagination } from './HomeCatalogPagination';
import { RecentlyViewedStrip } from './RecentlyViewedStrip';
import { normalizeHomeCatalogParams } from './catalog-params';
import { useHomeCatalogQuery } from './useCatalog';

const BRAND_LOGOS = [
    '/assets/img/brand/1.jpg',
    '/assets/img/brand/2.jpg',
    '/assets/img/brand/3.jpg',
    '/assets/img/brand/4.jpg',
    '/assets/img/brand/5.jpg',
    '/assets/img/brand/1.jpg',
].map((src) => withBasePath(src));

export function HomeCatalogView({
    page0 = 0,
    size = 10,
    cid,
    initialCatalogData,
    initialQueryKey,
}: {
    page0?: number;
    size?: number;
    cid?: string;
    initialCatalogData?: PaginatedData<ProductDto>;
    initialQueryKey?: string;
}) {
    const { safePage0, safeSize, normalizedCid } = normalizeHomeCatalogParams({
        page0,
        size,
        cid,
    });

    const currentQueryKey = `${safePage0}:${safeSize}:${normalizedCid ?? 'all'}`;
    const matchesInitialData =
        Boolean(initialCatalogData) &&
        (!initialQueryKey || initialQueryKey === currentQueryKey) &&
        initialCatalogData?.page === safePage0 + 1 &&
        initialCatalogData?.limit === safeSize;

    const [sort, setSort] = useState<ProductSortOption>('id_asc');

    const { data, isLoading, isError, error, refetch } = useHomeCatalogQuery({
        safePage0,
        safeSize,
        normalizedCid,
        sort,
        initialData: matchesInitialData ? initialCatalogData : undefined,
    });

    const items = data?.items ?? [];
    const totalPages = data?.totalPages ?? 1;

    const buildPageHref = (targetPage0: number) => {
        const qs = new URLSearchParams();
        if (normalizedCid) qs.set('cid', normalizedCid);
        qs.set('page', String(targetPage0));
        qs.set('size', String(safeSize));
        return `${normalizedCid ? '/index' : '/'}?${qs.toString()}`;
    };

    return (
        <>
            <HomeHeroBanner />

            <div className="container" id="products">
                <div className="d-flex flex-wrap justify-content-between align-items-center pt-4 gap-2">
                    <div className="small text-muted">
                        Hiển thị <strong>{items.length}</strong> /{' '}
                        <strong>{data?.totalItems ?? items.length}</strong> sản phẩm
                    </div>
                    <div className="d-flex flex-wrap align-items-center gap-2">
                        <label htmlFor="home-sort-select" className="small text-muted mb-0">
                            Sắp xếp:
                        </label>
                        <select
                            id="home-sort-select"
                            className="form-select form-select-sm"
                            style={{ width: 'auto' }}
                            value={sort}
                            onChange={(e) => setSort(e.target.value as ProductSortOption)}
                        >
                            <option value="id_asc">Mặc định</option>
                            <option value="newest">Mới nhất</option>
                            <option value="price_asc">Giá thấp → cao</option>
                            <option value="price_desc">Giá cao → thấp</option>
                        </select>
                        <Link
                            href={
                                normalizedCid
                                    ? `/search?cid=${encodeURIComponent(normalizedCid)}`
                                    : '/search'
                            }
                            className="btn btn-outline-secondary btn-sm"
                        >
                            Lọc nâng cao
                        </Link>
                    </div>
                </div>

                <HomeProductGrid
                    items={items}
                    isLoading={isLoading}
                    isError={isError}
                    error={error}
                    onRetry={() => void refetch()}
                />

                {!isError && (
                    <HomeCatalogPagination
                        currentPage={safePage0}
                        totalPages={totalPages}
                        buildPageHref={buildPageHref}
                    />
                )}

                <RecentlyViewedStrip />

                <section className="feature-area">
                    <div className="container pb-1">
                        <div className="row">
                            <div className="col-md-6 col-lg-4">
                                <div className="feature-icon-box">
                                    <div className="inner-content">
                                        <div className="icon-box">
                                            <i
                                                className="icon zmdi zmdi-pin"
                                                aria-hidden="true"
                                            ></i>
                                        </div>
                                        <div className="content">
                                            <h5 className="title">Miễn phí vận chuyển toàn cầu</h5>
                                            <p>Miễn phí vận chuyển cho đơn hàng trên $100</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="col-md-6 col-lg-4">
                                <div className="feature-icon-box">
                                    <div className="inner-content">
                                        <div className="icon-box">
                                            <i
                                                className="icon zmdi zmdi-headset"
                                                aria-hidden="true"
                                            ></i>
                                        </div>
                                        <div className="content">
                                            <h5 className="title">Hỗ trợ 24/7</h5>
                                            <p>Liên hệ với chúng tôi 24 giờ mỗi ngày</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="col-md-6 col-lg-4">
                                <div className="feature-icon-box">
                                    <div className="inner-content mb-0">
                                        <div className="icon-box">
                                            <i
                                                className="icon zmdi zmdi-card"
                                                aria-hidden="true"
                                            ></i>
                                        </div>
                                        <div className="content">
                                            <h5 className="title">100% thanh toán an toàn</h5>
                                            <p>Thanh toán của bạn được bảo mật với chúng tôi.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <section className="brand-logo-area">
                    <div className="container">
                        <div className="brand-logo-content">
                            <div className="row align-items-center">
                                {BRAND_LOGOS.map((src, idx) => (
                                    <div className="col-6 col-sm-4 col-lg-2 text-center" key={idx}>
                                        <div className="brand-logo-item">
                                            <img
                                                src={src}
                                                alt={`Partner Brand ${idx + 1}`}
                                                loading="lazy"
                                                decoding="async"
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </>
    );
}
