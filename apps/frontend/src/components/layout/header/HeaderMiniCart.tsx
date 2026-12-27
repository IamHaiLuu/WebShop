'use client';

import React, { useId, useRef, useState } from 'react';
import Link from 'next/link';
import { CartItemDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../../lib/media-url';

export function HeaderMiniCart({
    cartCount,
    cartAmount,
    cartItems,
    domesticShippingFeeUsd = '0.00',
    onUpdateQuantity,
    onRemoveItem,
}: {
    cartCount: number;
    cartAmount: string;
    cartItems: CartItemDto[];
    domesticShippingFeeUsd?: string;
    onUpdateQuantity?: (productId: number, quantity: number) => void;
    onRemoveItem: (productId: number) => void;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownId = useId();
    const cartLinkRef = useRef<HTMLAnchorElement>(null);

    const isFreeDomesticShip = Number(domesticShippingFeeUsd || 0) <= 0;

    return (
        <li
            className={`mini-cart ${isOpen ? 'is-open' : ''}`}
            onPointerEnter={(e) => {
                if (e.pointerType !== 'touch') {
                    setIsOpen(true);
                }
            }}
            onPointerLeave={(e) => {
                if (e.pointerType !== 'touch') {
                    setIsOpen(false);
                }
            }}
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) {
                    setIsOpen(false);
                }
            }}
            onKeyDown={(e) => {
                if (e.key === 'Escape' && isOpen) {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsOpen(false);
                    cartLinkRef.current?.focus();
                }
            }}
        >
            <Link
                ref={cartLinkRef}
                className="action-item"
                href="/cart/view"
                aria-label={`Shopping cart (${cartCount})`}
                aria-expanded={isOpen}
                aria-controls={dropdownId}
                onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setIsOpen(true);
                    }
                }}
            >
                <i className="zmdi zmdi-shopping-cart-plus icon" aria-hidden="true"></i>
                <span className="cart-quantity">{cartCount}</span>
            </Link>

            <div id={dropdownId} className="mini-cart-dropdown">
                <div className="mini-cart-shipping-banner">
                    <i className="fa fa-truck me-1" aria-hidden="true"></i>
                    {isFreeDomesticShip
                        ? 'Miễn phí giao hàng nội địa Việt Nam'
                        : `Phí giao hàng nội địa chỉ ${formatUsdPrice(domesticShippingFeeUsd)}`}
                </div>

                {cartItems.length === 0 ? (
                    <div className="mini-cart-empty">
                        <p className="mb-2">Giỏ hàng của bạn đang trống.</p>
                        <Link
                            href="/search"
                            className="btn btn-dark btn-sm rounded-0"
                            tabIndex={isOpen ? 0 : -1}
                            onClick={() => setIsOpen(false)}
                        >
                            Khám phá sản phẩm
                        </Link>
                    </div>
                ) : (
                    <>
                        {cartItems.map((item) => {
                            const maxStock = Math.max(1, item.product.quantity || 1);
                            return (
                                <div className="cart-item" key={item.productId}>
                                    <div className="thumb">
                                        <img
                                            className="w-100 mini-cart-thumb-img"
                                            src={resolveBackendThumbnailUrl(item.product)}
                                            alt={item.product.name}
                                            width={64}
                                            height={64}
                                            loading="lazy"
                                            decoding="async"
                                            onError={handleProductImageError}
                                        />
                                    </div>
                                    <div className="content">
                                        <h5 className="title" title={item.product.name}>
                                            <Link
                                                href={`/product/detail/${item.productId}`}
                                                tabIndex={isOpen ? 0 : -1}
                                                onClick={() => setIsOpen(false)}
                                            >
                                                {item.product.name}
                                            </Link>
                                        </h5>
                                        <div className="d-flex align-items-center justify-content-between gap-2">
                                            <span className="product-price">
                                                {formatUsdPrice(item.unitPrice)}
                                            </span>
                                            {onUpdateQuantity ? (
                                                <div
                                                    className="mini-cart-qty-row"
                                                    aria-label={`Số lượng ${item.product.name}`}
                                                >
                                                    <button
                                                        type="button"
                                                        className="mini-cart-qty-btn"
                                                        aria-label={`Giảm số lượng ${item.product.name}`}
                                                        tabIndex={isOpen ? 0 : -1}
                                                        onClick={() =>
                                                            onUpdateQuantity(
                                                                item.productId,
                                                                item.quantity - 1,
                                                            )
                                                        }
                                                    >
                                                        −
                                                    </button>
                                                    <span className="product-quantity px-1">
                                                        x{item.quantity}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        className="mini-cart-qty-btn"
                                                        aria-label={`Tăng số lượng ${item.product.name}`}
                                                        disabled={item.quantity >= maxStock}
                                                        tabIndex={isOpen ? 0 : -1}
                                                        onClick={() =>
                                                            onUpdateQuantity(
                                                                item.productId,
                                                                Math.min(
                                                                    maxStock,
                                                                    item.quantity + 1,
                                                                ),
                                                            )
                                                        }
                                                    >
                                                        +
                                                    </button>
                                                </div>
                                            ) : (
                                                <span className="product-quantity">
                                                    x{item.quantity}
                                                </span>
                                            )}
                                        </div>
                                        <button
                                            type="button"
                                            className="cart-trash action-btn-reset"
                                            aria-label={`Remove ${item.product.name}`}
                                            tabIndex={isOpen ? 0 : -1}
                                            onClick={() => onRemoveItem(item.productId)}
                                        >
                                            <i className="fa fa-trash" aria-hidden="true"></i>
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                        <div className="cart-total-money">
                            <h5>
                                Total: <span className="money">{formatUsdPrice(cartAmount)}</span>
                            </h5>
                        </div>
                        <div className="cart-btn">
                            <Link
                                href="/cart/view"
                                tabIndex={isOpen ? 0 : -1}
                                onClick={() => setIsOpen(false)}
                            >
                                View Cart
                            </Link>
                            <Link
                                href="/cart/checkout"
                                tabIndex={isOpen ? 0 : -1}
                                onClick={() => setIsOpen(false)}
                            >
                                Checkout
                            </Link>
                        </div>
                    </>
                )}
            </div>
        </li>
    );
}
