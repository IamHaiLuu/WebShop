'use client';

import React from 'react';
import Link from 'next/link';
import { ProductDto } from '@webshop/contracts';
import { ProductCard } from '../../components/shared/ProductCard';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { ProductGridSkeleton } from '../../components/shared/StorefrontSkeletons';

export function HomeProductGrid({
    items,
    isLoading,
    isError,
    error,
    onRetry,
}: {
    items: ProductDto[];
    isLoading: boolean;
    isError: boolean;
    error?: unknown;
    onRetry: () => void;
}) {
    return (
        <section className="product-area">
            <div className="container product-pb" style={{ paddingBottom: 25 }}>
                <div className="row">
                    <div className="col-12">
                        <div className="row">
                            <div className="col-lg-7 m-auto">
                                <div className="section-title text-center">
                                    <h2 className="title">Sản phẩm mới</h2>
                                </div>
                            </div>
                        </div>

                        {isLoading ? (
                            <ProductGridSkeleton count={8} />
                        ) : isError ? (
                            <ListLoadErrorState
                                title="Không thể tải danh sách sản phẩm"
                                error={error}
                                fallbackMessage="Hệ thống tạm thời chưa tải được danh sách sản phẩm. Vui lòng thử lại sau giây lát."
                                onRetry={onRetry}
                            />
                        ) : items.length === 0 ? (
                            <div className="text-center py-5">
                                <h4>Chưa có sản phẩm nào trong danh mục này.</h4>
                                <Link href="/" className="btn-theme mt-3 px-4 py-2">
                                    Xem tất cả sản phẩm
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
                    </div>
                </div>
            </div>
        </section>
    );
}
