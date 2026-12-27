'use client';

import React, { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ProductDetailDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { catalogApi } from '../../../../../services/catalog.service';
import { PageHeaderBanner } from '../../../../../components/shared/PageHeaderBanner';
import { ProductCard } from '../../../../../components/shared/ProductCard';
import { useCartActions, useWishlistActions } from '../../../../../hooks/use-shop-queries';
import { handleProductImageError, resolveBackendDetailUrl } from '../../../../../lib/media-url';

export function ProductDetailView({ initialProduct }: { initialProduct: ProductDetailDto }) {
    const [activeTab, setActiveTab] = useState<'description' | 'reviews'>('description');
    const [lightboxOpen, setLightboxOpen] = useState(false);

    const { addAndGoToCart } = useCartActions();
    const { isFavorite, toggleFavorite } = useWishlistActions();

    const { data: item } = useQuery({
        queryKey: ['catalog', 'product-detail', String(initialProduct.id)],
        queryFn: () => catalogApi.getProductDetail(initialProduct.id),
        initialData: initialProduct,
    });

    useEffect(() => {
        if (!lightboxOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setLightboxOpen(false);
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [lightboxOpen]);

    const favorited = isFavorite(item.id);
    const inStock = item.available && item.quantity > 0;
    const detailImageSrc = resolveBackendDetailUrl(item);

    return (
        <>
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
                                            <div className="rating-box-wrap">
                                                <div
                                                    className="rating-box"
                                                    aria-label="5 trên 5 sao"
                                                >
                                                    <i
                                                        className="fa fa-star"
                                                        aria-hidden="true"
                                                    ></i>{' '}
                                                    <i
                                                        className="fa fa-star"
                                                        aria-hidden="true"
                                                    ></i>{' '}
                                                    <i
                                                        className="fa fa-star"
                                                        aria-hidden="true"
                                                    ></i>{' '}
                                                    <i
                                                        className="fa fa-star"
                                                        aria-hidden="true"
                                                    ></i>{' '}
                                                    <i
                                                        className="fa fa-star"
                                                        aria-hidden="true"
                                                    ></i>
                                                </div>
                                            </div>
                                            <p>
                                                Sản phẩm thuộc nhóm{' '}
                                                {item.category.name.toLowerCase()} chính hãng tại
                                                cửa hàng Julie, nổi bật với thiết kế chỉn chu, hoàn
                                                thiện tỉ mỉ và độ bền ổn định trong quá trình sử
                                                dụng hằng ngày. Mỗi đơn hàng đều được kiểm tra kỹ
                                                trước khi đóng gói và hỗ trợ đổi trả minh bạch.
                                            </p>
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
                                                            if (inStock) {
                                                                void addAndGoToCart(item.id);
                                                            }
                                                        }}
                                                    >
                                                        {inStock ? 'Add to cart' : 'Out of stock'}
                                                    </a>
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
                                            Reviews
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
                                            <div className="product-review-content">
                                                <div className="review-content-header">
                                                    <h3>Customer Reviews</h3>
                                                </div>
                                                <div className="reviews-form-area show">
                                                    <h4 className="title">Write a review</h4>
                                                    <div className="reviews-form-content">
                                                        <form onSubmit={(e) => e.preventDefault()}>
                                                            <div className="row">
                                                                <div className="col-md-12">
                                                                    <div className="form-group">
                                                                        <label htmlFor="for_name">
                                                                            Name
                                                                        </label>
                                                                        <input
                                                                            id="for_name"
                                                                            className="form-control"
                                                                            type="text"
                                                                            autoComplete="name"
                                                                            placeholder="Enter your name"
                                                                        />
                                                                    </div>
                                                                </div>
                                                                <div className="col-md-12">
                                                                    <div className="form-group">
                                                                        <label htmlFor="for_email">
                                                                            Email
                                                                        </label>
                                                                        <input
                                                                            id="for_email"
                                                                            className="form-control"
                                                                            type="email"
                                                                            autoComplete="email"
                                                                            placeholder="john.smith@example.com"
                                                                        />
                                                                    </div>
                                                                </div>
                                                                <div className="col-md-12">
                                                                    <div className="form-group">
                                                                        <label htmlFor="for_comment">
                                                                            Content
                                                                        </label>
                                                                        <textarea
                                                                            id="for_comment"
                                                                            className="form-control"
                                                                            placeholder="Write your comments here"
                                                                        ></textarea>
                                                                    </div>
                                                                </div>
                                                                <div className="col-md-12">
                                                                    <div className="form-submit-btn">
                                                                        <button
                                                                            type="submit"
                                                                            className="btn-submit"
                                                                        >
                                                                            Post comment
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </form>
                                                    </div>
                                                </div>
                                            </div>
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

            {lightboxOpen && (
                <div
                    role="dialog"
                    aria-modal="true"
                    aria-label={item.name}
                    onClick={() => setLightboxOpen(false)}
                    style={{
                        position: 'fixed',
                        inset: 0,
                        backgroundColor: 'rgba(0,0,0,0.85)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: 100000,
                        padding: 24,
                    }}
                >
                    <img
                        src={detailImageSrc}
                        alt={item.name}
                        onError={handleProductImageError}
                        style={{ maxHeight: '85vh', maxWidth: '90vw', borderRadius: 4 }}
                    />
                </div>
            )}
        </>
    );
}
