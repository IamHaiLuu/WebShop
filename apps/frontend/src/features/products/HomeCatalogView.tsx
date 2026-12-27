'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '../../services/catalog.service';
import { HomeHeroBanner } from './HomeHeroBanner';
import { HomeProductGrid } from './HomeProductGrid';
import { HomeCatalogPagination } from './HomeCatalogPagination';

const BRAND_LOGOS = [
    '/assets/img/brand/1.jpg',
    '/assets/img/brand/2.jpg',
    '/assets/img/brand/3.jpg',
    '/assets/img/brand/4.jpg',
    '/assets/img/brand/5.jpg',
    '/assets/img/brand/1.jpg',
];

export function HomeCatalogView({
    page0 = 0,
    size = 10,
    cid,
}: {
    page0?: number;
    size?: number;
    cid?: string;
}) {
    const safePage0 = Number.isFinite(page0) && page0 >= 0 ? page0 : 0;
    const safeSize = Number.isFinite(size) && size > 0 ? Math.min(size, 50) : 10;

    const { data, isLoading, isError, error, refetch } = useQuery({
        queryKey: ['catalog', 'home-products', safePage0, safeSize, cid ?? 'all'],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                categoryId: cid,
            }),
    });

    const items = data?.items ?? [];
    const totalPages = data?.totalPages ?? 1;

    const buildPageHref = (targetPage0: number) => {
        const qs = new URLSearchParams();
        if (cid) qs.set('cid', cid);
        qs.set('page', String(targetPage0));
        qs.set('size', String(safeSize));
        return `${cid ? '/index' : '/'}?${qs.toString()}`;
    };

    return (
        <>
            <HomeHeroBanner />

            <div className="container" id="products">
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
