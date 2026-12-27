'use client';

import React from 'react';
import Link from 'next/link';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../../../components/shared/PageHeaderBanner';
import { useAuthSession, useCart, useCartActions } from '../../../../hooks/use-shop-queries';

export default function CartViewPage() {
    const { data: session } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);
    const { data: cart, isLoading } = useCart(isAuthenticated);
    const { updateQuantity, removeFromCart, clearCart } = useCartActions();

    const items = isAuthenticated ? (cart?.items ?? []) : [];
    const totalAmount = isAuthenticated ? (cart?.totalAmount ?? '0.00') : '0.00';

    return (
        <>
            <PageHeaderBanner title="Your Shopping Cart" showBreadcrumb={false} />

            <section className="product-area shopping-cart-area">
                <div className="container">
                    <div className="row">
                        <div className="col-12">
                            <div className="shopping-cart-wrap">
                                <div
                                    className="cart-table table-responsive"
                                    role="region"
                                    aria-label="Shopping Cart Table"
                                    tabIndex={0}
                                >
                                    <table className="table">
                                        <thead>
                                            <tr>
                                                <th className="indecor-product-remove">Remove</th>
                                                <th className="indecor-product-thumbnail">Image</th>
                                                <th className="indecor-product-name">Product</th>
                                                <th className="indecor-product-price">Price</th>
                                                <th className="indecor-product-quantity">
                                                    Quantity
                                                </th>
                                                <th className="indecor-product-subtotal">
                                                    Subtotal
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {isLoading && isAuthenticated ? (
                                                <tr>
                                                    <td colSpan={6} className="py-4 text-center">
                                                        Đang tải giỏ hàng...
                                                    </td>
                                                </tr>
                                            ) : items.length === 0 ? (
                                                <tr>
                                                    <td
                                                        colSpan={6}
                                                        className="py-4 text-center text-muted"
                                                    >
                                                        {isAuthenticated
                                                            ? 'Giỏ hàng của bạn đang trống.'
                                                            : 'Vui lòng đăng nhập để quản lý giỏ hàng của bạn.'}
                                                    </td>
                                                </tr>
                                            ) : (
                                                items.map((item) => (
                                                    <tr key={item.productId}>
                                                        <td className="indecor-product-remove">
                                                            <a
                                                                href="#remove"
                                                                aria-label={`Remove ${item.product.name}`}
                                                                onClick={(e) => {
                                                                    e.preventDefault();
                                                                    removeFromCart(item.productId);
                                                                }}
                                                            >
                                                                <i className="fa fa-trash"></i>
                                                            </a>
                                                        </td>
                                                        <td className="indecor-product-thumbnail">
                                                            <img
                                                                className="w-50"
                                                                src={item.product.thumbnailUrl}
                                                                alt={item.product.name}
                                                                loading="lazy"
                                                            />
                                                        </td>
                                                        <td className="indecor-product-name">
                                                            <h4 className="title">
                                                                <Link
                                                                    href={`/product/detail/${item.productId}`}
                                                                >
                                                                    {item.product.name}
                                                                </Link>
                                                            </h4>
                                                        </td>
                                                        <td className="indecor-product-price">
                                                            <span className="price">
                                                                {formatUsdPrice(item.unitPrice)}
                                                            </span>
                                                        </td>
                                                        <td className="indecor-product-quantity">
                                                            <input
                                                                type="number"
                                                                aria-label={`Quantity for ${item.product.name}`}
                                                                min={1}
                                                                max={Math.max(
                                                                    1,
                                                                    item.product.quantity,
                                                                )}
                                                                step={1}
                                                                value={item.quantity}
                                                                onChange={(e) => {
                                                                    const val = Number(
                                                                        e.target.value,
                                                                    );
                                                                    if (
                                                                        Number.isInteger(val) &&
                                                                        val >= 0
                                                                    ) {
                                                                        updateQuantity(
                                                                            item.productId,
                                                                            val,
                                                                        );
                                                                    }
                                                                }}
                                                            />
                                                        </td>
                                                        <td className="indecor-product-subtotal">
                                                            <span className="price">
                                                                {formatUsdPrice(item.subtotal)}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>

                                <div className="row">
                                    <div className="col-md-12 col-lg-7 col-12">
                                        <div className="coupon-all">
                                            <div className="coupon">
                                                <Link className="button me-2" href="/">
                                                    Continue Shopping
                                                </Link>
                                                <a
                                                    className="button"
                                                    href="#clear"
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        clearCart();
                                                    }}
                                                >
                                                    Clear Cart
                                                </a>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="col-md-12 col-lg-5 col-12">
                                        <div className="cart-page-total">
                                            <h3>Cart Totals</h3>
                                            <ul>
                                                <li>
                                                    Subtotal
                                                    <span className="money">
                                                        {formatUsdPrice(totalAmount)}
                                                    </span>
                                                </li>
                                                <li>
                                                    Total
                                                    <span className="money">
                                                        {formatUsdPrice(totalAmount)}
                                                    </span>
                                                </li>
                                            </ul>
                                            <Link
                                                className="proceed-to-checkout-btn"
                                                href="/cart/checkout"
                                            >
                                                Proceed to Checkout
                                            </Link>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
