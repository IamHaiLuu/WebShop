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
    onRemoveItem,
}: {
    cartCount: number;
    cartAmount: string;
    cartItems: CartItemDto[];
    onRemoveItem: (productId: number) => void;
}) {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownId = useId();
    const cartLinkRef = useRef<HTMLAnchorElement>(null);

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
                {cartItems.map((item) => (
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
                            <span className="product-quantity">x{item.quantity}</span>
                            <span className="product-price">{formatUsdPrice(item.unitPrice)}</span>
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
                ))}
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
            </div>
        </li>
    );
}
