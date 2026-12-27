'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ProductDetailDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../components/shared/ProductCard';
import { handleProductImageError, resolveBackendDetailUrl } from '../../lib/media-url';
import { useToastStore } from '../../stores/toast.store';
import { useCartActions } from '../cart/useCart';
import { useWishlistActions } from '../cart/useWishlist';
import { useProductDetailQuery, useProductReviewsQuery } from './useCatalog';
import { ProductReviewsSection } from './ProductReviewsSection';
import { RecentlyViewedStrip } from './RecentlyViewedStrip';
import { recordRecentlyViewedProduct } from './useRecentlyViewed';

export function ProductDetailView({ initialProduct }: { initialProduct: ProductDetailDto }) {
    const router = useRouter();
    const showToast = useToastStore((s) => s.showToast);
    const [activeTab, setActiveTab] = useState<'description' | 'reviews'>('description');
    const [quantity, setQuantity] = useState<number>(1);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const [showMobileStickyBar, setShowMobileStickyBar] = useState(false);
    const [copyFeedback, setCopyFeedback] = useState('');
    const lightboxRef = useRef<HTMLDialogElement>(null);
    const primaryCtaRef = useRef<HTMLDivElement>(null);
    const copyTimerRef = useRef<number | null>(null);
    const lastCopyAnnouncementRef = useRef('');

    const { addAndGoToCart, addAndCheckout, isPending: cartPending } = useCartActions();
    const { isFavorite, toggleFavorite } = useWishlistActions();
    const { data: item } = useProductDetailQuery(initialProduct);
    const { data: reviewsData } = useProductReviewsQuery(initialProduct.id);

    useEffect(() => {
        recordRecentlyViewedProduct(item);
    }, [item]);

    useEffect(() => {
        const el = primaryCtaRef.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
            ([entry]) => {
                setShowMobileStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0);
            },
            { threshold: 0 },
        );
        observer.observe(el);
        return () => observer.disconnect();
    }, []);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current !== null) {
                window.clearTimeout(copyTimerRef.current);
            }
        };
    }, []);

    const announceCopyStatus = (ok: boolean) => {
        if (copyTimerRef.current !== null) {
            window.clearTimeout(copyTimerRef.current);
        }
        let msg = ok ? 'Đã sao chép liên kết' : 'Không thể sao chép';
        if (msg === lastCopyAnnouncementRef.current) {
            msg += '\u00A0';
        }
        lastCopyAnnouncementRef.current = msg;
        setCopyFeedback(msg);
        copyTimerRef.current = window.setTimeout(() => {
            setCopyFeedback('');
        }, 2200);
    };

    const handleCopyProductLink = async () => {
        const url = typeof window !== 'undefined' ? window.location.href : '';
        if (!url) return;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(url);
            } else {
                const ta = document.createElement('textarea');
                ta.value = url;
                ta.setAttribute('readonly', '');
                ta.style.cssText = 'position:fixed;top:0;opacity:0';
                document.body.appendChild(ta);
                ta.select();
                const ok = document.execCommand('copy');
                ta.remove();
                if (!ok) throw new Error('Copy failed');
            }
            announceCopyStatus(true);
            showToast('success', 'Đã sao chép liên kết sản phẩm!');
        } catch {
            announceCopyStatus(false);
            showToast('error', 'Không thể sao chép liên kết trên trình duyệt này.');
        }
    };

    const handleNativeShare = async () => {
        const url = typeof window !== 'undefined' ? window.location.href : '';
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
            try {
                await navigator.share({
                    title: item.name,
                    text: `${item.name} - ${formatUsdPrice(item.price)} tại Julie WebShop`,
                    url,
                });
                return;
            } catch {
                // User cancelled or share failed; fall back to copy
            }
        }
        await handleCopyProductLink();
    };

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
                                                <div ref={primaryCtaRef} className="payment-button">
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
                                                <div className="social-sharing align-items-center">
                                                    <span>Share:</span>
                                                    <div className="julie-share-copy-wrap">
                                                        <button
                                                            type="button"
                                                            className="julie-share-btn"
                                                            onClick={() =>
                                                                void handleCopyProductLink()
                                                            }
                                                        >
                                                            <i
                                                                className="fa fa-link"
                                                                aria-hidden="true"
                                                            ></i>
                                                            Sao chép link
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className="julie-share-btn"
                                                            onClick={() => void handleNativeShare()}
                                                        >
                                                            <i
                                                                className="fa fa-share-alt"
                                                                aria-hidden="true"
                                                            ></i>
                                                            Chia sẻ
                                                        </button>
                                                        <span
                                                            role="status"
                                                            className={`julie-copy-status-tip ${copyFeedback ? 'is-visible' : ''}`}
                                                        >
                                                            {copyFeedback}
                                                        </span>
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

            <RecentlyViewedStrip excludeProductId={item.id} />

            {inStock && (
                <div
                    className={`mobile-sticky-buy-bar ${showMobileStickyBar ? 'is-visible' : ''}`}
                    aria-hidden={!showMobileStickyBar}
                >
                    <div className="min-w-0">
                        <div className="small text-muted text-truncate" style={{ maxWidth: 150 }}>
                            {item.name}
                        </div>
                        <div className="fw-bold" style={{ color: '#f76b6a' }}>
                            {formatUsdPrice(item.price)}
                        </div>
                    </div>
                    <div className="d-flex gap-2 flex-shrink-0">
                        <button
                            type="button"
                            className="btn btn-dark btn-sm rounded-0 px-3 text-uppercase fw-semibold"
                            tabIndex={showMobileStickyBar ? 0 : -1}
                            disabled={cartPending}
                            onClick={() => void addAndGoToCart(item.id, safeQty)}
                        >
                            Giỏ hàng
                        </button>
                        <button
                            type="button"
                            className="btn btn-outline-dark btn-sm rounded-0 px-3 text-uppercase fw-semibold"
                            tabIndex={showMobileStickyBar ? 0 : -1}
                            disabled={cartPending}
                            onClick={() => void addAndCheckout(item.id, safeQty, router)}
                        >
                            Mua ngay
                        </button>
                    </div>
                </div>
            )}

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
