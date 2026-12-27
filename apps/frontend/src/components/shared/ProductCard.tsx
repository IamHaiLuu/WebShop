'use client';

import React from 'react';
import Link from 'next/link';
import { ProductDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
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

    const favorited = onRemoveWishlist ? true : isFavorite(product.id);
    const inStock = product.available && product.quantity > 0;
    const thumbnailSrc = resolveBackendThumbnailUrl(product);

    return (
        <div className="product-item">
            <div className="inner-content">
                <div className="product-thumb">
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
                        {showStockBadge && (
                            <div className="stock-status">
                                {inStock ? (
                                    <span className="stock-label in-stock">
                                        <i className="zmdi zmdi-check" aria-hidden="true"></i> Còn
                                        hàng
                                    </span>
                                ) : (
                                    <span className="stock-label out-of-stock">
                                        <i className="zmdi zmdi-close" aria-hidden="true"></i> Hết
                                        hàng
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
