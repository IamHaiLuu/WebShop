'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ProductDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { useCartActions, useWishlistActions } from '../../hooks/use-shop-queries';
import { handleProductImageError, resolveBackendDetailUrl } from '../../lib/media-url';

export function ProductQuickViewDialog({
    product,
    open,
    onClose,
}: {
    product: ProductDto;
    open: boolean;
    onClose: () => void;
}) {
    const router = useRouter();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const { addToCart, addAndCheckout, isPending } = useCartActions();
    const { isFavorite, toggleFavorite } = useWishlistActions();
    const [qty, setQty] = useState(1);

    const inStock = product.available && product.quantity > 0;
    const maxQty = Math.max(1, product.quantity);
    const safeQty = Math.min(Math.max(1, qty), maxQty);
    const favorited = isFavorite(product.id);

    useEffect(() => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        if (open) {
            setQty(1);
            if (!dialog.open) {
                dialog.showModal();
            }
        } else if (dialog.open) {
            dialog.close();
        }
    }, [open]);

    if (!open) {
        return <dialog ref={dialogRef} className="product-quickview-dialog" aria-hidden="true" />;
    }

    return (
        <dialog
            ref={dialogRef}
            className="product-quickview-dialog"
            aria-labelledby={`quickview-title-${product.id}`}
            onClose={onClose}
            onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const outside =
                    e.clientX < rect.left ||
                    e.clientX > rect.right ||
                    e.clientY < rect.top ||
                    e.clientY > rect.bottom;
                if (outside) onClose();
            }}
        >
            <div className="bg-white p-4 position-relative">
                <button
                    type="button"
                    className="btn-close position-absolute top-0 end-0 m-3"
                    aria-label="Đóng xem nhanh"
                    autoFocus
                    onClick={onClose}
                ></button>

                <div className="row g-4 align-items-center">
                    <div className="col-md-5 text-center">
                        <img
                            src={resolveBackendDetailUrl(product)}
                            alt={product.name}
                            onError={handleProductImageError}
                            style={{
                                maxHeight: '260px',
                                width: '100%',
                                objectFit: 'contain',
                                backgroundColor: '#fafafa',
                                padding: '12px',
                            }}
                        />
                    </div>
                    <div className="col-md-7">
                        <div className="small text-muted mb-1">
                            Danh mục: <strong>{product.category?.name || 'Sản phẩm'}</strong>
                        </div>
                        <h4 id={`quickview-title-${product.id}`} className="mb-2 fw-bold">
                            {product.name}
                        </h4>
                        <div className="d-flex align-items-center gap-3 mb-2">
                            <span className="h5 mb-0 fw-bold" style={{ color: '#f76b6a' }}>
                                {formatUsdPrice(product.price)}
                            </span>
                            {product.reviewCount && product.reviewCount > 0 ? (
                                <span className="small text-muted">
                                    <i
                                        className="fa fa-star text-warning me-1"
                                        aria-hidden="true"
                                    ></i>
                                    {product.averageRating?.toFixed(1)} ({product.reviewCount} đánh
                                    giá)
                                </span>
                            ) : null}
                        </div>

                        <div className="mb-3">
                            {inStock ? (
                                <span className="badge bg-success-subtle text-success border border-success-subtle">
                                    Còn hàng ({product.quantity})
                                </span>
                            ) : (
                                <span className="badge bg-secondary">Hết hàng</span>
                            )}
                        </div>

                        {inStock && (
                            <div className="d-flex align-items-center gap-2 mb-3">
                                <label
                                    htmlFor={`qv-qty-${product.id}`}
                                    className="small fw-semibold mb-0"
                                >
                                    Số lượng:
                                </label>
                                <div
                                    className="input-group input-group-sm"
                                    style={{ width: '115px' }}
                                >
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        aria-label="Giảm số lượng"
                                        disabled={safeQty <= 1}
                                        onClick={() => setQty((v) => Math.max(1, v - 1))}
                                    >
                                        −
                                    </button>
                                    <input
                                        id={`qv-qty-${product.id}`}
                                        type="number"
                                        min={1}
                                        max={maxQty}
                                        value={safeQty}
                                        onChange={(e) => {
                                            const n = Number(e.target.value);
                                            if (Number.isFinite(n) && n >= 1) {
                                                setQty(Math.min(maxQty, Math.floor(n)));
                                            }
                                        }}
                                        className="form-control text-center"
                                    />
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary"
                                        aria-label="Tăng số lượng"
                                        disabled={safeQty >= maxQty}
                                        onClick={() => setQty((v) => Math.min(maxQty, v + 1))}
                                    >
                                        +
                                    </button>
                                </div>
                            </div>
                        )}

                        <div className="d-flex flex-wrap gap-2 mb-3">
                            <button
                                type="button"
                                className="btn btn-dark rounded-0 px-4 text-uppercase fw-semibold"
                                style={{ fontSize: '13px', height: '42px' }}
                                disabled={!inStock || isPending}
                                onClick={() => {
                                    addToCart(product.id, safeQty);
                                    onClose();
                                }}
                            >
                                {inStock ? 'Thêm vào giỏ' : 'Hết hàng'}
                            </button>
                            {inStock && (
                                <button
                                    type="button"
                                    className="btn btn-outline-dark rounded-0 px-3 text-uppercase fw-semibold"
                                    style={{ fontSize: '13px', height: '42px' }}
                                    disabled={isPending}
                                    onClick={() => {
                                        onClose();
                                        void addAndCheckout(product.id, safeQty, router);
                                    }}
                                >
                                    Mua ngay
                                </button>
                            )}
                            <button
                                type="button"
                                className="btn btn-outline-secondary rounded-0"
                                style={{ height: '42px' }}
                                aria-label={favorited ? 'Bỏ yêu thích' : 'Yêu thích'}
                                onClick={() => toggleFavorite(product.id)}
                            >
                                <i
                                    className={
                                        favorited
                                            ? 'zmdi zmdi-favorite text-danger'
                                            : 'zmdi zmdi-favorite-outline'
                                    }
                                    aria-hidden="true"
                                ></i>
                            </button>
                        </div>

                        <Link
                            href={`/product/detail/${product.id}`}
                            className="small text-dark text-decoration-underline"
                            onClick={onClose}
                        >
                            Xem chi tiết đầy đủ &rarr;
                        </Link>
                    </div>
                </div>
            </div>
        </dialog>
    );
}
