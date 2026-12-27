'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ProductSortOption } from '@webshop/contracts';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../components/shared/ProductCard';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { HomeCatalogPagination } from './HomeCatalogPagination';
import { useCategories, useSearchCatalogQuery } from './useCatalog';

const DEFAULT_SEARCH_PAGE_SIZE = 12;
const VALID_SORTS: ProductSortOption[] = ['id_asc', 'newest', 'price_asc', 'price_desc'];

export function SearchCatalogView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { data: categories = [] } = useCategories();

    const keyword = searchParams?.get('keyword')?.trim() || '';
    const cid = searchParams?.get('cid')?.trim() || undefined;
    const rawSort = searchParams?.get('sort') as ProductSortOption | null;
    const sort: ProductSortOption = rawSort && VALID_SORTS.includes(rawSort) ? rawSort : 'id_asc';
    const availableOnly = searchParams?.get('available') === 'true';
    const rawPage = searchParams?.get('page');
    const rawSize = searchParams?.get('size');

    const [draftKeyword, setDraftKeyword] = useState(keyword);
    const [draftCid, setDraftCid] = useState(cid ?? '');
    const [draftSort, setDraftSort] = useState<ProductSortOption>(sort);
    const [draftAvailable, setDraftAvailable] = useState(availableOnly);

    useEffect(() => {
        setDraftKeyword(keyword);
        setDraftCid(cid ?? '');
        setDraftSort(sort);
        setDraftAvailable(availableOnly);
    }, [keyword, cid, sort, availableOnly]);

    const parsedPage0 = rawPage !== null ? Number(rawPage) : 0;
    const safePage0 =
        Number.isFinite(parsedPage0) && parsedPage0 >= 0 ? Math.floor(parsedPage0) : 0;

    const parsedSize = rawSize !== null ? Number(rawSize) : DEFAULT_SEARCH_PAGE_SIZE;
    const safeSize =
        Number.isFinite(parsedSize) && parsedSize > 0
            ? Math.min(Math.floor(parsedSize), 50)
            : DEFAULT_SEARCH_PAGE_SIZE;

    const { data, isLoading, isError, error, refetch } = useSearchCatalogQuery({
        keyword,
        cid,
        sort,
        availableOnly,
        safePage0,
        safeSize,
    });

    const items = data?.items ?? [];
    const totalItems = data?.totalItems ?? 0;
    const totalPages = Math.max(1, data?.totalPages ?? 1);

    const buildSearchPageHref = (targetPage0: number) => {
        const qs = new URLSearchParams();
        if (keyword) qs.set('keyword', keyword);
        if (cid) qs.set('cid', cid);
        if (sort !== 'id_asc') qs.set('sort', sort);
        if (availableOnly) qs.set('available', 'true');
        qs.set('page', String(targetPage0));
        if (rawSize !== null) qs.set('size', String(safeSize));
        return `/search?${qs.toString()}`;
    };

    const handleApplyFilter = (e: React.FormEvent) => {
        e.preventDefault();
        const qs = new URLSearchParams();
        if (draftKeyword.trim()) qs.set('keyword', draftKeyword.trim());
        if (draftCid) qs.set('cid', draftCid);
        if (draftSort !== 'id_asc') qs.set('sort', draftSort);
        if (draftAvailable) qs.set('available', 'true');
        if (rawSize !== null) qs.set('size', String(safeSize));
        router.push(`/search${qs.toString() ? `?${qs.toString()}` : ''}`);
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
                            <search className="d-block mb-4">
                                <form
                                    method="GET"
                                    action="/search"
                                    onSubmit={handleApplyFilter}
                                    className="p-3 border rounded bg-light"
                                    aria-label="Lọc và sắp xếp sản phẩm"
                                >
                                    <div className="row g-2 align-items-end">
                                        <div className="col-md-4">
                                            <label
                                                htmlFor="search-filter-keyword"
                                                className="form-label small fw-bold mb-1"
                                            >
                                                Từ khóa
                                            </label>
                                            <input
                                                id="search-filter-keyword"
                                                name="keyword"
                                                type="search"
                                                className="form-control form-control-sm"
                                                placeholder="Tên sản phẩm, danh mục..."
                                                value={draftKeyword}
                                                onChange={(e) => setDraftKeyword(e.target.value)}
                                            />
                                        </div>
                                        <div className="col-md-3">
                                            <label
                                                htmlFor="search-filter-category"
                                                className="form-label small fw-bold mb-1"
                                            >
                                                Danh mục
                                            </label>
                                            <select
                                                id="search-filter-category"
                                                name="cid"
                                                className="form-select form-select-sm"
                                                value={draftCid}
                                                onChange={(e) => setDraftCid(e.target.value)}
                                            >
                                                <option value="">Tất cả danh mục</option>
                                                {categories.map((c) => (
                                                    <option key={c.id} value={c.id}>
                                                        {c.name}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className="col-md-3">
                                            <label
                                                htmlFor="search-filter-sort"
                                                className="form-label small fw-bold mb-1"
                                            >
                                                Sắp xếp
                                            </label>
                                            <select
                                                id="search-filter-sort"
                                                name="sort"
                                                className="form-select form-select-sm"
                                                value={draftSort}
                                                onChange={(e) =>
                                                    setDraftSort(
                                                        e.target.value as ProductSortOption,
                                                    )
                                                }
                                            >
                                                <option value="id_asc">Mặc định</option>
                                                <option value="newest">Mới nhất</option>
                                                <option value="price_asc">Giá tăng dần</option>
                                                <option value="price_desc">Giá giảm dần</option>
                                            </select>
                                        </div>
                                        <div className="col-md-2 d-grid">
                                            <button type="submit" className="btn btn-dark btn-sm">
                                                Áp dụng lọc
                                            </button>
                                        </div>
                                        <div className="col-12 mt-2 d-flex flex-wrap justify-content-between align-items-center gap-2">
                                            <div className="form-check mb-0">
                                                <input
                                                    id="search-filter-avail"
                                                    name="available"
                                                    type="checkbox"
                                                    className="form-check-input"
                                                    checked={draftAvailable}
                                                    onChange={(e) =>
                                                        setDraftAvailable(e.target.checked)
                                                    }
                                                />
                                                <label
                                                    htmlFor="search-filter-avail"
                                                    className="form-check-label small"
                                                >
                                                    Chỉ hiển thị sản phẩm đang bán
                                                </label>
                                            </div>
                                            {(keyword ||
                                                cid ||
                                                sort !== 'id_asc' ||
                                                availableOnly) && (
                                                <Link
                                                    href="/search"
                                                    className="small text-decoration-underline text-muted"
                                                >
                                                    Xóa bộ lọc
                                                </Link>
                                            )}
                                        </div>
                                    </div>
                                </form>
                            </search>

                            {(keyword || cid || sort !== 'id_asc' || availableOnly) && !isError && (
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
