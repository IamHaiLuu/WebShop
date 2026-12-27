'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatUsdPrice } from '@webshop/shared-utils';
import { catalogApi } from '../../../../../services/catalog.service';
import { PageHeaderBanner } from '../../../../../components/shared/PageHeaderBanner';
import { useCartActions, useWishlistActions } from '../../../../../hooks/use-shop-queries';

export default function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const [activeTab, setActiveTab] = useState<'description' | 'reviews'>('description');
    const [lightboxOpen, setLightboxOpen] = useState(false);

    const { addAndGoToCart } = useCartActions();
    const { isFavorite, toggleFavorite } = useWishlistActions();

    const {
        data: item,
        isLoading,
        isError,
    } = useQuery({
        queryKey: ['catalog', 'product-detail', id],
        queryFn: () => catalogApi.getProductDetail(id),
    });

    if (isLoading) {
        return (
            <>
                <PageHeaderBanner title="Product Details" breadcrumbCurrent="Product Details" />
                <div className="container py-5 text-center">Đang tải thông tin sản phẩm...</div>
            </>
        );
    }

    if (isError || !item) {
        return (
            <>
                <PageHeaderBanner title="Product Details" breadcrumbCurrent="Product Details" />
                <div className="container py-5 text-center">
                    <h4>Không tìm thấy sản phẩm yêu cầu.</h4>
                    <Link href="/" className="btn-theme mt-3 px-4 py-2">
                        Về trang chủ
                    </Link>
                </div>
            </>
        );
    }

    const favorited = isFavorite(item.id);
    const inStock = item.available && item.quantity > 0;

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
                                                    href={item.imageUrl}
                                                    onClick={(e) => {
                                                        e.preventDefault();
                                                        setLightboxOpen(true);
                                                    }}
                                                >
                                                    <img
                                                        className="m-auto d-block my-5"
                                                        src={item.imageUrl}
                                                        alt={item.name}
                                                        fetchPriority="high"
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
                                                        <i className="zmdi zmdi-check"></i> Còn hàng
                                                        ({item.quantity})
                                                    </span>
                                                ) : (
                                                    <span className="stock-label out-of-stock">
                                                        <i className="zmdi zmdi-close"></i> Hết hàng
                                                    </span>
                                                )}
                                            </div>
                                            <div className="rating-box-wrap">
                                                <div className="rating-box">
                                                    <i className="fa fa-star"></i>{' '}
                                                    <i className="fa fa-star"></i>{' '}
                                                    <i className="fa fa-star"></i>{' '}
                                                    <i className="fa fa-star"></i>{' '}
                                                    <i className="fa fa-star"></i>
                                                </div>
                                            </div>
                                            <p>
                                                On the other hand, we denounce with righteous
                                                indignation and dislike men who are so beguiled and
                                                demoralized by the charms of pleasure of the moment,
                                                so blinded by desire, that they cannot foresee the
                                                pain and trouble that are bound to ensue; and equal
                                                blame belongs to those who fail in their duty
                                                through weakness of will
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
                                                            <i className="fa fa-facebook"></i>
                                                        </a>
                                                        <a
                                                            href="#share-tw"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Twitter"
                                                        >
                                                            <i className="fa fa-twitter"></i>
                                                        </a>
                                                        <a
                                                            href="#share-pin"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Pinterest"
                                                        >
                                                            <i className="fa fa-pinterest"></i>
                                                        </a>
                                                        <a
                                                            href="#share-gp"
                                                            onClick={(e) => e.preventDefault()}
                                                            aria-label="Google"
                                                        >
                                                            <i className="fa fa-google-plus"></i>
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

                    {/* Description / Reviews Tabs matching templates/product/detail.html */}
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
                                                    {item.category.description} — There are many
                                                    variations of passages of Lorem Ipsum available,
                                                    but the majority have suffered alteration in
                                                    some form, by injected humour, or randomised
                                                    words which don&apos;t look even slightly
                                                    believable.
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

            {/* Related Products */}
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
                                <div className="product-item">
                                    <div className="inner-content">
                                        <div className="product-thumb">
                                            <Link href={`/product/detail/${p.id}`}>
                                                <img
                                                    className="product-item m-auto d-block"
                                                    src={p.thumbnailUrl}
                                                    alt={p.name}
                                                    loading="lazy"
                                                />
                                            </Link>
                                        </div>
                                        <div className="product-desc">
                                            <div className="product-info">
                                                <h4 className="title">
                                                    <Link href={`/product/detail/${p.id}`}>
                                                        {p.name}
                                                    </Link>
                                                </h4>
                                                <div className="prices">
                                                    <span className="price">
                                                        {formatUsdPrice(p.price)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Lightbox Modal replacing jQuery Fancybox */}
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
                        src={item.imageUrl}
                        alt={item.name}
                        style={{ maxHeight: '85vh', maxWidth: '90vw', borderRadius: 4 }}
                    />
                </div>
            )}
        </>
    );
}
