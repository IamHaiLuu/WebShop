'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ProductDetailDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../components/shared/ProductCard';
import { handleProductImageError, resolveBackendDetailUrl } from '../../lib/media-url';
import { useCartActions } from '../cart/useCart';
import { useWishlistActions } from '../cart/useWishlist';
import { useProductDetailQuery, useProductReviewsQuery } from './useCatalog';
import { ProductReviewsSection } from './ProductReviewsSection';

export function ProductDetailView({ initialProduct }: { initialProduct: ProductDetailDto }) {
    const router = useRouter();
    const [activeTab, setActiveTab] = useState<'description' | 'reviews'>('description');
    const [quantity, setQuantity] = useState<number>(1);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const lightboxRef = useRef<HTMLDialogElement>(null);

    const { addAndGoToCart, addAndCheckout, isPending: cartPending } = useCartActions();
    const { isFavorite, toggleFavorite } = useWishlistActions();
    const { data: item } = useProductDetailQuery(initialProduct);
    const { data: reviewsData } = useProductReviewsQuery(initialProduct.id);

    useEffect(() => {
        const dialog = lightboxRef.current;
        if (!dialog) return;
        if (lightboxOpen && !dialog.open) {
            dialog.showModal();
        } else if (!lightboxOpen && dialog.open) {
            dialog.close();
        }
    }, [lightboxOpen]);

    const favorited = isFavorite(item.id);
    const inStock = item.available && item.quantity > 0;
    const maxQty = Math.max(1, item.quantity);
    const safeQty = Math.min(Math.max(1, quantity), maxQty);
    const detailImageSrc = resolveBackendDetailUrl(item);

    const totalReviews = reviewsData?.totalReviews ?? 0;
    const avgStars = totalReviews > 0 ? Math.round(reviewsData?.averageRating ?? 5) : 5;

    return (
        <>
            <style>{`
                dialog.product-lightbox-dialog {
                    border: 0;
                    padding: 12px;
                    background: transparent;
                    max-width: 92vw;
                    max-height: 92vh;
                    overflow: visible;
                }
                dialog.product-lightbox-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.product-lightbox-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.82);
                }
            `}</style>

            <PageHeaderBanner title="Product Details" breadcrumbCurrent="Product Details" />

            <section className="product-area product-single-area">
                <div className="container pt-60 pb-0">
                    <div className="row">
                        <div className="col-12">
                            <div className="product-single-item" style={{ marginBottom: 63 }}>
                                <div className="row">
                                    <div className="col-lg-6">
                                        <div className="product-thumb">
                                            <div className="zoom zoom-hover">
                                                <a
                                                    className="lightbox-image"
                                                    href={detailImageSrc}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        setLightboxOpen(true);
                                                    }}
                                                >
                                                    <img
                                                        className="m-auto d-block my-5 product-detail-main-img"
                                                        src={detailImageSrc}
                                                        alt={item.name}
                                                        fetchPriority="high"
                                                        decoding="async"
                                                        onError={handleProductImageError}
                                                    />
                                                </a>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="col-lg-6">
                                        <div className="product-single-info">
                                            <h4 className="title">{item.name}</h4>
                                            <div className="prices">
                                                <span className="price">
                                                    {formatUsdPrice(item.price)}
                                                </span>
                                            </div>
                                            <div className="prices">
                                                Category: {item.category.name}
                                            </div>
                                            <div className="mb-2">
                                                {inStock ? (
                                                    <span className="stock-label in-stock">
                                                        <i
                                                            className="zmdi zmdi-check"
                                                            aria-hidden="true"
                                                        ></i>{' '}
                                                        Còn hàng ({item.quantity})
                                                    </span>
                                                ) : (
                                                    <span className="stock-label out-of-stock">
                                                        <i
                                                            className="zmdi zmdi-close"
                                                            aria-hidden="true"
                                                        ></i>{' '}
                                                        Hết hàng
                                                    </span>
                                                )}
                                            </div>
                                            <div className="rating-box-wrap d-flex align-items-center gap-2">
                                                <div
                                                    className="rating-box"
                                                    aria-label={`${avgStars} trên 5 sao`}
                                                >
                                                    {[1, 2, 3, 4, 5].map((star) => (
                                                        <i
                                                            key={star}
                                                            className={
                                                                star <= avgStars
                                                                    ? 'fa fa-star'
                                                                    : 'fa fa-star-o'
                                                            }
                                                            aria-hidden="true"
                                                        ></i>
                                                    ))}
                                                </div>
                                                <button
                                                    type="button"
                                                    className="btn btn-link btn-sm p-0 text-muted text-decoration-underline"
                                                    onClick={() => {
                                                        setActiveTab('reviews');
                                                        document
                                                            .getElementById('ReviewTab')
                                                            ?.scrollIntoView({
                                                                behavior: 'smooth',
                                                            });
                                                    }}
                                                >
                                                    {totalReviews > 0
                                                        ? `${reviewsData?.averageRating.toFixed(1)}/5 (${totalReviews} đánh giá)`
                                                        : 'Viết đánh giá đầu tiên'}
                                                </button>
                                            </div>
                                            <p>
                                                Sản phẩm thuộc nhóm{' '}
                                                {item.category.name.toLowerCase()} chính hãng tại
                                                cửa hàng Julie, nổi bật với thiết kế chỉn chu, hoàn
                                                thiện tỉ mỉ và độ bền ổn định trong quá trình sử
                                                dụng hằng ngày. Mỗi đơn hàng đều được kiểm tra kỹ
                                                trước khi đóng gói và hỗ trợ đổi trả minh bạch.
                                            </p>

                                            {inStock && (
                                                <div className="d-flex align-items-center gap-2 mb-3">
                                                    <label
                                                        htmlFor="detail-qty-input"
                                                        className="fw-bold small mb-0"
                                                    >
                                                        Số lượng:
                                                    </label>
                                                    <div
                                                        className="input-group"
                                                        style={{ width: 132 }}
                                                    >
                                                        <button
                                                            type="button"
                                                            className="btn btn-outline-secondary btn-sm"
                                                            aria-label="Giảm số lượng"
                                                            disabled={safeQty <= 1}
                                                            onClick={() =>
                                                                setQuantity((q) =>
                                                                    Math.max(1, q - 1),
                                                                )
                                                            }
                                                        >
                                                            −
                                                        </button>
                                                        <input
                                                            id="detail-qty-input"
                                                            type="number"
                                                            min={1}
                                                            max={maxQty}
                                                            step={1}
                                                            value={safeQty}
                                                            onChange={(e) => {
                                                                const n = Number(e.target.value);
                                                                if (Number.isInteger(n) && n >= 1) {
                                                                    setQuantity(
                                                                        Math.min(n, maxQty),
                                                                    );
                                                                }
                                                            }}
                                                            className="form-control form-control-sm text-center"
                                                        />
                                                        <button
                                                            type="button"
                                                            className="btn btn-outline-secondary btn-sm"
                                                            aria-label="Tăng số lượng"
                                                            disabled={safeQty >= maxQty}
                                                            onClick={() =>
                                                                setQuantity((q) =>
                                                                    Math.min(maxQty, q + 1),
                                                                )
                                                            }
                                                        >
                                                            +
                                                        </button>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="product-action-simple">
                                                <div className="product-wishlist">
                                                    <a
                                                        href="#wishlist"
                                                        className={`btn-wishlist ${favorited ? 'favorited' : ''}`}
                                                        data-product-id={item.id}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            toggleFavorite(item.id);
                                                        }}
                                                    >
                                                        <i
                                                            className={
                                                                favorited
                                                                    ? 'zmdi zmdi-favorite'
                                                                    : 'zmdi zmdi-favorite-outline'
                                                            }
                                                            aria-hidden="true"
                                                        ></i>{' '}
                                                        <span>
                                                            {favorited
                                                                ? 'Remove from wishlist'
                                                                : 'Add to wishlist'}
                                                        </span>
                                                    </a>
                                                </div>
                                                <div className="payment-button">
                                                    <a
                                                        href="#add-to-cart"
                                                        className={`btn-payment ${!inStock ? 'disabled opacity-50' : ''}`}
                                                        aria-disabled={!inStock}
                                                        onClick={(e) => {
                                                            e.preventDefault();
                                                            if (inStock && !cartPending) {
                                                                void addAndGoToCart(
                                                                    item.id,
                                                                    safeQty,
                                                                );
                                                            }
                                                        }}
                                                    >
                                                        {inStock ? 'Add to cart' : 'Out of stock'}
                                                    </a>
                                                    {inStock && (
                                                        <button
                                                            type="button"
                                                            className="btn-buy-now"
                                                            disabled={cartPending}
                                                            onClick={() =>
                                                                void addAndCheckout(
                                                                    item.id,
                                                                    safeQty,
                                                                    router,
                                                                )
                                                            }
                                                        >
                                                            Mua ngay
                                                        </button>
                                                    )}
                                                </div>
                                                <div className="social-sharing">
                                                    <span>Share:</span>
                                                    <div className="social-icons">
                                                        <a
                                                            href="#share-fb"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Facebook"
                                                        >
                                                            <i
                                                                className="fa fa-facebook"
                                                                aria-hidden="true"
                                                            ></i>
                                                        </a>
                                                        <a
                                                            href="#share-tw"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Twitter"
                                                        >
                                                            <i
                                                                className="fa fa-twitter"
                                                                aria-hidden="true"
                                                            ></i>
                                                        </a>
                                                        <a
                                                            href="#share-pin"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Pinterest"
                                                        >
                                                            <i
                                                                className="fa fa-pinterest"
                                                                aria-hidden="true"
                                                            ></i>
                                                        </a>
                                                        <a
                                                            href="#share-gp"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Google"
                                                        >
                                                            <i
                                                                className="fa fa-google-plus"
                                                                aria-hidden="true"
                                                            ></i>
                                                        </a>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="row">
                        <div className="col-12">
                            <div className="product-review-tabs-content">
                                <ul className="nav product-tab-nav" id="ReviewTab" role="tablist">
                                    <li role="presentation">
                                        <a
                                            className={activeTab === 'description' ? 'active' : ''}
                                            href="#description"
                                            role="tab"
                                            aria-selected={activeTab === 'description'}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setActiveTab('description');
                                            }}
                                        >
                                            Description
                                        </a>
                                    </li>
                                    <li role="presentation">
                                        <a
                                            className={activeTab === 'reviews' ? 'active' : ''}
                                            href="#reviews"
                                            role="tab"
                                            aria-selected={activeTab === 'reviews'}
                                            onClick={(e) => {
                                                e.preventDefault();
                                                setActiveTab('reviews');
                                            }}
                                        >
                                            Reviews ({totalReviews})
                                        </a>
                                    </li>
                                </ul>
                                <div
                                    className="tab-content product-tab-content"
                                    id="ReviewTabContent"
                                >
                                    {activeTab === 'description' ? (
                                        <div
                                            className="tab-pane fade show active"
                                            id="description"
                                            role="tabpanel"
                                        >
                                            <div className="product-description">
                                                <p className="mb-0">
                                                    {item.category.description} — Sản phẩm được
                                                    tuyển chọn từ các nhà cung cấp uy tín, đảm bảo
                                                    thông số chuẩn xác, đóng gói an toàn và giao
                                                    hàng tận nơi nhanh chóng trên toàn quốc.
                                                </p>
                                            </div>
                                        </div>
                                    ) : (
                                        <div
                                            className="tab-pane fade show active"
                                            id="reviews"
                                            role="tabpanel"
                                        >
                                            <ProductReviewsSection productId={item.id} />
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="product-area product-new-arrivals-area product-related-area">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-7 m-auto">
                            <div className="section-title text-center">
                                <h2 className="title">Related Products</h2>
                            </div>
                        </div>
                    </div>
                    <div className="row">
                        {item.relatedProducts.slice(0, 4).map((p) => (
                            <div className="col-md-3" key={p.id}>
                                <ProductCard product={p} />
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            <dialog
                ref={lightboxRef}
                className="product-lightbox-dialog"
                aria-label={item.name}
                onClose={() => setLightboxOpen(false)}
                onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const clickedOutside =
                        e.clientX < rect.left ||
                        e.clientX > rect.right ||
                        e.clientY < rect.top ||
                        e.clientY > rect.bottom;
                    if (clickedOutside) {
                        setLightboxOpen(false);
                    }
                }}
            >
                <div className="position-relative text-center">
                    <button
                        type="button"
                        className="btn btn-light btn-sm position-absolute top-0 end-0 m-2"
                        aria-label="Đóng ảnh phóng to"
                        autoFocus
                        onClick={() => setLightboxOpen(false)}
                    >
                        ✕
                    </button>
                    <img
                        src={detailImageSrc}
                        alt={item.name}
                        onError={handleProductImageError}
                        style={{ maxHeight: '84vh', maxWidth: '88vw', borderRadius: 4 }}
                    />
                </div>
            </dialog>
        </>
    );
}
