'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ProductDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { ProductQuickViewDialog } from '../../features/catalog/ProductQuickViewDialog';
import { useCartActions, useWishlistActions } from '../../hooks/use-shop-queries';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../lib/media-url';

export function ProductCard({
    product,
    showStockBadge = false,
    onRemoveWishlist,
}: {
    product: ProductDto;
    showStockBadge?: boolean;
    onRemoveWishlist?: (productId: number) => void;
}) {
    const { addToCart } = useCartActions();
    const { isFavorite, toggleFavorite } = useWishlistActions();
    const [quickViewOpen, setQuickViewOpen] = useState(false);

    const favorited = onRemoveWishlist ? true : isFavorite(product.id);
    const inStock = product.available && product.quantity > 0;
    const isLowStock = inStock && product.quantity <= 3;
    const thumbnailSrc = resolveBackendThumbnailUrl(product);

    return (
        <>
            <div className="product-item">
                <div className="inner-content">
                    <div className="product-thumb position-relative">
                        {!inStock ? (
                            <span className="product-thumb-badge is-out">Hết hàng</span>
                        ) : isLowStock ? (
                            <span className="product-thumb-badge is-low">
                                Chỉ còn {product.quantity}
                            </span>
                        ) : null}

                        <Link
                            className="product-thumb-link"
                            href={`/product/detail/${product.id}`}
                            title={product.name}
                        >
                            <img
                                className="product-item m-auto d-block"
                                src={thumbnailSrc}
                                alt={product.name}
                                width={275}
                                height={150}
                                loading="lazy"
                                decoding="async"
                                onError={handleProductImageError}
                            />
                        </Link>
                        <div className="product-action">
                            <div className="addto-wrap">
                                <a
                                    className="add-quickview"
                                    href="#quick-view"
                                    aria-label={`Xem nhanh ${product.name}`}
                                    title="Xem nhanh"
                                    onClick={(e) => {
                                        e.preventDefault();
                                        setQuickViewOpen(true);
                                    }}
                                >
                                    <i className="zmdi zmdi-search icon" aria-hidden="true"></i>
                                </a>
                                <a
                                    className={`add-wishlist ${favorited ? 'favorited' : ''}`}
                                    href="#wishlist"
                                    aria-label={
                                        favorited
                                            ? `Remove ${product.name} from favorites`
                                            : `Add ${product.name} to favorites`
                                    }
                                    data-product-id={product.id}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (onRemoveWishlist) {
                                            onRemoveWishlist(product.id);
                                        } else {
                                            toggleFavorite(product.id);
                                        }
                                    }}
                                >
                                    <i
                                        className={`zmdi zmdi-hc-fw icon ${
                                            favorited ? 'zmdi-favorite' : 'zmdi-favorite-outline'
                                        }`}
                                        aria-hidden="true"
                                    ></i>
                                </a>
                                <a
                                    className={`add-cart ${!inStock ? 'disabled' : ''}`}
                                    href="#add-to-cart"
                                    aria-label={`Add ${product.name} to cart`}
                                    aria-disabled={!inStock}
                                    onClick={(e) => {
                                        e.preventDefault();
                                        if (inStock) {
                                            addToCart(product.id);
                                        }
                                    }}
                                >
                                    <i
                                        className="zmdi zmdi-shopping-cart-plus icon"
                                        aria-hidden="true"
                                    ></i>
                                </a>
                            </div>
                        </div>
                    </div>
                    <div className="product-desc">
                        <div className="product-info">
                            <h4 className="title">
                                <Link href={`/product/detail/${product.id}`} title={product.name}>
                                    {product.name}
                                </Link>
                            </h4>
                            <div className="prices">
                                <span className="price">{formatUsdPrice(product.price)}</span>
                            </div>
                            {product.reviewCount && product.reviewCount > 0 ? (
                                <div
                                    className="product-card-rating"
                                    aria-label={`Đánh giá ${product.averageRating?.toFixed(1)} trên 5 từ ${product.reviewCount} lượt`}
                                >
                                    <i className="fa fa-star" aria-hidden="true"></i>
                                    <span>{product.averageRating?.toFixed(1)}</span>
                                    <span className="text-muted">({product.reviewCount})</span>
                                </div>
                            ) : null}
                            {showStockBadge && (
                                <div className="stock-status">
                                    {inStock ? (
                                        <span className="stock-label in-stock">
                                            <i className="zmdi zmdi-check" aria-hidden="true"></i>{' '}
                                            Còn hàng
                                        </span>
                                    ) : (
                                        <span className="stock-label out-of-stock">
                                            <i className="zmdi zmdi-close" aria-hidden="true"></i>{' '}
                                            Hết hàng
                                        </span>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {quickViewOpen && (
                <ProductQuickViewDialog
                    product={product}
                    open={quickViewOpen}
                    onClose={() => setQuickViewOpen(false)}
                />
            )}
        </>
    );
}
