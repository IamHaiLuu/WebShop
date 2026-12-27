'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { TableRowsSkeleton } from '../../components/shared/StorefrontSkeletons';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../lib/media-url';
import { useAuthSession } from '../auth/useAuth';
import { useCart, useCartActions } from './useCart';

export function CartView() {
    const { data: session } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated);
    const { data: cart, isLoading, isError, error, refetch } = useCart(isAuthenticated);
    const { updateQuantity, removeFromCart, clearCart, isPending } = useCartActions();

    const [confirmClearOpen, setConfirmClearOpen] = useState(false);
    const clearDialogRef = useRef<HTMLDialogElement>(null);

    useEffect(() => {
        const dialog = clearDialogRef.current;
        if (!dialog) return;
        if (confirmClearOpen && !dialog.open) {
            dialog.showModal();
        } else if (!confirmClearOpen && dialog.open) {
            dialog.close();
        }
    }, [confirmClearOpen]);

    const items = isAuthenticated ? (cart?.items ?? []) : [];
    const totalAmount = isAuthenticated ? (cart?.totalAmount ?? '0.00') : '0.00';

    return (
        <>
            <style>{`
                dialog.storefront-confirm-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 440px;
                    width: calc(100% - 32px);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
                }
                dialog.storefront-confirm-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.storefront-confirm-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.45);
                }
            `}</style>

            <dialog
                ref={clearDialogRef}
                className="storefront-confirm-dialog"
                aria-labelledby="clear-cart-dialog-title"
                onClose={() => setConfirmClearOpen(false)}
            >
                <div className="p-4">
                    <h1 id="clear-cart-dialog-title" className="h5 mb-2">
                        Xóa toàn bộ giỏ hàng?
                    </h1>
                    <p className="text-muted small mb-4">
                        Tất cả {items.length} sản phẩm hiện có trong giỏ hàng của bạn sẽ bị gỡ bỏ.
                    </p>
                    <form
                        method="dialog"
                        className="d-flex justify-content-end gap-2"
                        onSubmit={() => setConfirmClearOpen(false)}
                    >
                        <button
                            type="submit"
                            value="cancel"
                            className="btn btn-outline-secondary btn-sm"
                            autoFocus
                        >
                            Giữ giỏ hàng
                        </button>
                        <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                                clearCart();
                                setConfirmClearOpen(false);
                            }}
                        >
                            Xác nhận xóa tất cả
                        </button>
                    </form>
                </div>
            </dialog>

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
                                                    <td colSpan={6} className="p-3">
                                                        <TableRowsSkeleton rows={3} cols={5} />
                                                    </td>
                                                </tr>
                                            ) : isError && isAuthenticated ? (
                                                <tr>
                                                    <td colSpan={6} className="p-0">
                                                        <ListLoadErrorState
                                                            title="Không thể tải giỏ hàng"
                                                            error={error}
                                                            fallbackMessage="Đã xảy ra lỗi khi tải dữ liệu giỏ hàng của bạn. Vui lòng thử lại."
                                                            onRetry={() => void refetch()}
                                                        />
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
                                                items.map((item) => {
                                                    const stockIssue =
                                                        !item.product.available ||
                                                        item.quantity > item.product.quantity;
                                                    return (
                                                        <tr key={item.productId}>
                                                            <td className="indecor-product-remove">
                                                                <a
                                                                    href="#remove"
                                                                    aria-label={`Remove ${item.product.name}`}
                                                                    onClick={(e) => {
                                                                        e.preventDefault();
                                                                        removeFromCart(
                                                                            item.productId,
                                                                        );
                                                                    }}
                                                                >
                                                                    <i className="fa fa-trash"></i>
                                                                </a>
                                                            </td>
                                                            <td className="indecor-product-thumbnail">
                                                                <img
                                                                    className="w-50 cart-table-thumb-img"
                                                                    src={resolveBackendThumbnailUrl(
                                                                        item.product,
                                                                    )}
                                                                    alt={item.product.name}
                                                                    width={80}
                                                                    height={80}
                                                                    loading="lazy"
                                                                    decoding="async"
                                                                    onError={
                                                                        handleProductImageError
                                                                    }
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
                                                                {stockIssue && (
                                                                    <div className="small text-danger mt-1">
                                                                        {!item.product.available
                                                                            ? 'Sản phẩm đã ngừng bán'
                                                                            : `Chỉ còn ${item.product.quantity} sản phẩm trong kho`}
                                                                    </div>
                                                                )}
                                                            </td>
                                                            <td className="indecor-product-price">
                                                                <span className="price">
                                                                    {formatUsdPrice(item.unitPrice)}
                                                                </span>
                                                            </td>
                                                            <td className="indecor-product-quantity">
                                                                <div className="d-inline-flex align-items-center gap-1">
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-outline-secondary btn-sm px-2"
                                                                        aria-label={`Giảm số lượng ${item.product.name}`}
                                                                        disabled={
                                                                            isPending ||
                                                                            item.quantity <= 1
                                                                        }
                                                                        onClick={() =>
                                                                            updateQuantity(
                                                                                item.productId,
                                                                                Math.max(
                                                                                    1,
                                                                                    item.quantity -
                                                                                        1,
                                                                                ),
                                                                            )
                                                                        }
                                                                    >
                                                                        −
                                                                    </button>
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
                                                                                Number.isInteger(
                                                                                    val,
                                                                                ) &&
                                                                                val >= 0
                                                                            ) {
                                                                                updateQuantity(
                                                                                    item.productId,
                                                                                    val,
                                                                                );
                                                                            }
                                                                        }}
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        className="btn btn-outline-secondary btn-sm px-2"
                                                                        aria-label={`Tăng số lượng ${item.product.name}`}
                                                                        disabled={
                                                                            isPending ||
                                                                            item.quantity >=
                                                                                item.product
                                                                                    .quantity
                                                                        }
                                                                        onClick={() =>
                                                                            updateQuantity(
                                                                                item.productId,
                                                                                item.quantity + 1,
                                                                            )
                                                                        }
                                                                    >
                                                                        +
                                                                    </button>
                                                                </div>
                                                            </td>
                                                            <td className="indecor-product-subtotal">
                                                                <span className="price">
                                                                    {formatUsdPrice(item.subtotal)}
                                                                </span>
                                                            </td>
                                                        </tr>
                                                    );
                                                })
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
                                                        if (items.length > 0) {
                                                            setConfirmClearOpen(true);
                                                        }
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
