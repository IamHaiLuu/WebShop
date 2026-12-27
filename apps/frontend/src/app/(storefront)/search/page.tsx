'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '../../../services/catalog.service';
import { PageHeaderBanner } from '../../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../../components/shared/ProductCard';
import { ListLoadErrorState } from '../../../components/shared/ListLoadErrorState';
import { HomeCatalogPagination } from '../../../features/products/HomeCatalogPagination';

const DEFAULT_SEARCH_PAGE_SIZE = 12;

function SearchResultsContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const keyword = searchParams?.get('keyword')?.trim() || '';
    const cid = searchParams?.get('cid')?.trim() || undefined;
    const rawPage = searchParams?.get('page');
    const rawSize = searchParams?.get('size');

    const parsedPage0 = rawPage !== null ? Number(rawPage) : 0;
    const safePage0 =
        Number.isFinite(parsedPage0) && parsedPage0 >= 0 ? Math.floor(parsedPage0) : 0;

    const parsedSize = rawSize !== null ? Number(rawSize) : DEFAULT_SEARCH_PAGE_SIZE;
    const safeSize =
        Number.isFinite(parsedSize) && parsedSize > 0
            ? Math.min(Math.floor(parsedSize), 50)
            : DEFAULT_SEARCH_PAGE_SIZE;

    const { data, isLoading, isError, error, refetch } = useQuery({
        queryKey: ['catalog', 'search', keyword, cid ?? 'all', safePage0, safeSize],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                keyword: keyword || undefined,
                categoryId: cid,
            }),
    });

    const items = data?.items ?? [];
    const totalItems = data?.totalItems ?? 0;
    const totalPages = Math.max(1, data?.totalPages ?? 1);

    const buildSearchPageHref = (targetPage0: number) => {
        const qs = new URLSearchParams();
        if (keyword) qs.set('keyword', keyword);
        if (cid) qs.set('cid', cid);
        qs.set('page', String(targetPage0));
        if (rawSize !== null) qs.set('size', String(safeSize));
        return `/search?${qs.toString()}`;
    };

    return (
        <>
            <PageHeaderBanner
                title={keyword ? `Tìm kiếm cho '${keyword}'` : 'Tìm kiếm '}
                breadcrumbCurrent="Search"
            />

            <section className="product-area section-space">
                <div className="container">
                    <div className="row">
                        <div className="col-12">
                            {(keyword || cid) && !isError && (
                                <div className="search-summary mb-4 text-center">
                                    <div
                                        className="search-info p-4"
                                        style={{
                                            background:
                                                'linear-gradient(135deg, #f8f9fa 0%, #e9ecef 100%)',
                                            borderRadius: '10px',
                                            border: '1px solid #dee2e6',
                                        }}
                                    >
                                        <h5 className="mb-2">Kết quả tìm kiếm </h5>
                                        <p className="mb-1">
                                            Tìm thấy{' '}
                                            <span className="fw-bold text-primary">
                                                {totalItems}
                                            </span>{' '}
                                            sản phẩm
                                            {keyword ? (
                                                <>
                                                    {' '}
                                                    cho &quot;
                                                    <span className="text-dark fw-bold">
                                                        {keyword}
                                                    </span>
                                                    &quot;
                                                </>
                                            ) : null}
                                        </p>
                                        <small className="text-muted">
                                            Trang {Math.min(safePage0 + 1, totalPages)} /{' '}
                                            {totalPages}
                                        </small>
                                    </div>
                                </div>
                            )}

                            {isLoading ? (
                                <div className="text-center py-5">Đang tìm kiếm sản phẩm...</div>
                            ) : isError ? (
                                <ListLoadErrorState
                                    title="Không thể tải kết quả tìm kiếm"
                                    error={error}
                                    fallbackMessage="Không kết nối được với máy chủ tìm kiếm sản phẩm. Vui lòng thử lại."
                                    onRetry={() => void refetch()}
                                />
                            ) : items.length === 0 ? (
                                <div className="no-results text-center py-5">
                                    <div className="mb-4">
                                        <i
                                            className="zmdi zmdi-search"
                                            style={{ fontSize: '80px', color: '#ddd' }}
                                            aria-hidden="true"
                                        ></i>
                                    </div>
                                    <h3 className="mb-3">Không tìm thấy sản phẩm</h3>
                                    <p className="text-muted mb-4">
                                        Hãy thử từ khóa khác hoặc duyệt các danh mục của chúng tôi
                                    </p>
                                    {safePage0 > 0 ? (
                                        <Link
                                            href={buildSearchPageHref(0)}
                                            className="btn btn-outline-primary me-2"
                                        >
                                            Về trang kết quả đầu
                                        </Link>
                                    ) : null}
                                    <Link href="/" className="btn btn-primary">
                                        Về trang chủ
                                    </Link>
                                </div>
                            ) : (
                                <>
                                    <div className="row">
                                        {items.map((p) => (
                                            <div className="col-md-3" key={p.id}>
                                                <ProductCard product={p} />
                                            </div>
                                        ))}
                                    </div>

                                    <HomeCatalogPagination
                                        currentPage={safePage0}
                                        totalPages={totalPages}
                                        buildPageHref={buildSearchPageHref}
                                    />
                                </>
                            )}

                            <div className="text-center mt-5">
                                <button
                                    type="button"
                                    onClick={() => router.back()}
                                    className="btn btn-outline-secondary px-4"
                                >
                                    <i className="zmdi zmdi-arrow-left" aria-hidden="true"></i> Quay
                                    lại
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}

export default function SearchPage() {
    return (
        <Suspense fallback={<div className="py-5 text-center">Đang tải...</div>}>
            <SearchResultsContent />
        </Suspense>
    );
}
