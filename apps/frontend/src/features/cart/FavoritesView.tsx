'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../components/shared/ProductCard';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { useAuthSession } from '../auth/useAuth';
import { useCartActions } from './useCart';
import { useWishlist, useWishlistActions } from './useWishlist';

export function FavoritesView() {
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);
    const { data: wishlist, isLoading, isError, error, refetch } = useWishlist(isAuthenticated);
    const { removeFromFavorites } = useWishlistActions();
    const { addBatchToCart } = useCartActions();
    const [addingAll, setAddingAll] = useState(false);

    const items = isAuthenticated ? (wishlist?.items ?? []) : [];
    const inStockItems = items.filter((p) => p.available && p.quantity > 0);

    const handleAddAllToCart = async () => {
        if (addingAll || inStockItems.length === 0) return;
        setAddingAll(true);
        try {
            await addBatchToCart(
                inStockItems.map((p) => ({ productId: p.id, quantity: 1 })),
                '/cart/view',
            );
        } finally {
            setAddingAll(false);
        }
    };

    return (
        <>
            <PageHeaderBanner title="Sản phẩm yêu thích" breadcrumbCurrent="Favorites" />

            <section className="product-area product-wishlist-area">
                <div className="container">
                    <div className="row">
                        <div className="col-12">
                            {sessionLoading || (isAuthenticated && isLoading) ? (
                                <div className="text-center py-5">
                                    Đang tải danh sách yêu thích...
                                </div>
                            ) : isAuthenticated && isError ? (
                                <ListLoadErrorState
                                    title="Không thể tải danh sách yêu thích"
                                    error={error}
                                    fallbackMessage="Đã xảy ra lỗi khi tải danh sách sản phẩm yêu thích. Vui lòng thử lại."
                                    onRetry={() => void refetch()}
                                />
                            ) : items.length > 0 ? (
                                <>
                                    <div className="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                                        <span className="text-muted small">
                                            Đang lưu <strong>{items.length}</strong> sản phẩm (
                                            <strong>{inStockItems.length}</strong> sản phẩm còn
                                            hàng)
                                        </span>
                                        {inStockItems.length > 0 && (
                                            <button
                                                type="button"
                                                className="btn-theme px-3 py-2 border-0"
                                                disabled={addingAll}
                                                onClick={() => void handleAddAllToCart()}
                                            >
                                                <i
                                                    className="zmdi zmdi-shopping-cart me-1"
                                                    aria-hidden="true"
                                                ></i>
                                                {addingAll
                                                    ? 'Đang thêm vào giỏ...'
                                                    : `Thêm tất cả còn hàng vào giỏ (${inStockItems.length})`}
                                            </button>
                                        )}
                                    </div>
                                    <div className="row">
                                        {items.map((product) => (
                                            <div className="col-md-3" key={product.id}>
                                                <ProductCard
                                                    product={product}
                                                    showStockBadge
                                                    onRemoveWishlist={removeFromFavorites}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                </>
                            ) : (
                                <div className="text-center py-5">
                                    <div className="mb-4">
                                        <i
                                            className="zmdi zmdi-favorite-outline"
                                            style={{ fontSize: '80px', color: '#ddd' }}
                                        ></i>
                                    </div>
                                    <h3 className="mb-3">Danh sách yêu thích trống</h3>
                                    <p className="text-muted mb-4">
                                        {isAuthenticated
                                            ? 'Bạn chưa có sản phẩm yêu thích nào. Hãy khám phá và thêm sản phẩm yêu thích của bạn!'
                                            : 'Vui lòng đăng nhập hoặc khám phá cửa hàng để lưu sản phẩm yêu thích của bạn!'}
                                    </p>
                                    <Link href="/" className="btn btn-primary me-3">
                                        Về trang chủ
                                    </Link>
                                    {isAuthenticated ? (
                                        <Link href="/" className="btn btn-outline-primary">
                                            Tiếp tục mua sắm
                                        </Link>
                                    ) : (
                                        <Link
                                            href="/auth/login/form"
                                            className="btn btn-outline-primary"
                                        >
                                            Đăng nhập
                                        </Link>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
