'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '../../../services/catalog.service';
import { PageHeaderBanner } from '../../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../../components/shared/ProductCard';
import { ListLoadErrorState } from '../../../components/shared/ListLoadErrorState';

function SearchResultsContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const keyword = searchParams?.get('keyword')?.trim() || '';
    const cid = searchParams?.get('cid')?.trim() || undefined;

    const { data, isLoading, isError, error, refetch } = useQuery({
        queryKey: ['catalog', 'search', keyword, cid ?? 'all'],
        queryFn: () =>
            catalogApi.getProducts({
                page: 1,
                limit: 100,
                keyword: keyword || undefined,
                categoryId: cid,
            }),
    });

    const items = data?.items ?? [];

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
                            {keyword && (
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
                                                {items.length}
                                            </span>{' '}
                                            sản phẩm cho &quot;
                                            <span className="text-dark fw-bold">{keyword}</span>
                                            &quot;
                                        </p>
                                        <small className="text-muted">
                                            Khám phá bộ sưu tập tuyệt vời của chúng tôi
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
                                        ></i>
                                    </div>
                                    <h3 className="mb-3">Không tìm thấy sản phẩm</h3>
                                    <p className="text-muted mb-4">
                                        Hãy thử từ khóa khác hoặc duyệt các danh mục của chúng tôi
                                    </p>
                                    <Link href="/" className="btn btn-primary">
                                        Về trang chủ
                                    </Link>
                                </div>
                            ) : (
                                <div className="row">
                                    {items.map((p) => (
                                        <div className="col-md-3" key={p.id}>
                                            <ProductCard product={p} />
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="text-center mt-5">
                                <button
                                    type="button"
                                    onClick={() => router.back()}
                                    className="btn btn-outline-secondary px-4"
                                >
                                    <i className="zmdi zmdi-arrow-left"></i> Quay lại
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
