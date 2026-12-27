'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '../../services/catalog.service';
import { ProductCard } from '../../components/shared/ProductCard';

const SLIDES = [
    {
        id: 1,
        bg: '/assets/img/slider/slider-01.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Có nhiều biến thể của đoạn văn Lorem Ipsum có sẵn, nhưng phần lớn đã trải qua sự thay đổi dưới một hình thức nào đó.',
    },
    {
        id: 2,
        bg: '/assets/img/slider/slider-02.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Có nhiều biến thể của đoạn văn Lorem Ipsum có sẵn, nhưng phần lớn đã trải qua sự thay đổi dưới một hình thức nào đó.',
    },
];

const BRAND_LOGOS = [
    '/assets/img/brand/1.jpg',
    '/assets/img/brand/2.jpg',
    '/assets/img/brand/3.jpg',
    '/assets/img/brand/4.jpg',
    '/assets/img/brand/5.jpg',
    '/assets/img/brand/1.jpg',
];

export function HomeCatalogView({
    page0 = 0,
    size = 10,
    cid,
}: {
    page0?: number;
    size?: number;
    cid?: string;
}) {
    const [activeSlide, setActiveSlide] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setActiveSlide((prev) => (prev + 1) % SLIDES.length);
        }, 4500);
        return () => clearInterval(timer);
    }, []);

    const safePage0 = Number.isFinite(page0) && page0 >= 0 ? page0 : 0;
    const safeSize = Number.isFinite(size) && size > 0 ? Math.min(size, 50) : 10;

    const { data, isLoading } = useQuery({
        queryKey: ['catalog', 'home-products', safePage0, safeSize, cid ?? 'all'],
        queryFn: () =>
            catalogApi.getProducts({
                page: safePage0 + 1,
                limit: safeSize,
                categoryId: cid,
            }),
    });

    const items = data?.items ?? [];
    const totalPages = data?.totalPages ?? 1;
    const currentPage = safePage0;

    const buildPageHref = (targetPage0: number) => {
        const qs = new URLSearchParams();
        if (cid) qs.set('cid', cid);
        qs.set('page', String(targetPage0));
        qs.set('size', String(safeSize));
        return `${cid ? '/index' : '/'}?${qs.toString()}`;
    };

    const currentSlide = SLIDES[activeSlide];

    return (
        <>
            <section className="home-slider-area">
                <div className="swiper-container swiper-slide-gap home-slider-container default-slider-container position-relative">
                    <div className="swiper-wrapper home-slider-wrapper slider-default">
                        <div className="swiper-slide swiper-slide-active" style={{ width: '100%' }}>
                            <div
                                className="slider-content-area"
                                style={{ backgroundImage: `url(${currentSlide.bg})` }}
                            >
                                <div className="slider-content">
                                    <h5
                                        className="sub-title"
                                        style={{ animationName: 'none', opacity: 1 }}
                                    >
                                        {currentSlide.subTitle}
                                    </h5>
                                    <h2
                                        className="title"
                                        style={{ animationName: 'none', opacity: 1 }}
                                    >
                                        {currentSlide.title}
                                    </h2>
                                    <h4 style={{ animationName: 'none', opacity: 1 }}>
                                        {currentSlide.offer}
                                    </h4>
                                    <p style={{ animationName: 'none', opacity: 1 }}>
                                        {currentSlide.desc}
                                    </p>
                                    <a
                                        className="btn-slider"
                                        href="#products"
                                        style={{ animationName: 'none', opacity: 1 }}
                                    >
                                        Mua ngay
                                    </a>
                                </div>
                            </div>
                        </div>
                    </div>

                    <button
                        type="button"
                        aria-label="Next slide"
                        className="swiper-button-next border-0"
                        onClick={() => setActiveSlide((prev) => (prev + 1) % SLIDES.length)}
                    >
                        <i className="zmdi zmdi-chevron-right"></i>
                    </button>
                    <button
                        type="button"
                        aria-label="Previous slide"
                        className="swiper-button-prev border-0"
                        onClick={() =>
                            setActiveSlide((prev) => (prev - 1 + SLIDES.length) % SLIDES.length)
                        }
                    >
                        <i className="zmdi zmdi-chevron-left"></i>
                    </button>
                </div>
            </section>

            <div className="container" id="products">
                <section className="product-area">
                    <div className="container product-pb" style={{ paddingBottom: 25 }}>
                        <div className="row">
                            <div className="col-12">
                                <div className="row">
                                    <div className="col-lg-7 m-auto">
                                        <div className="section-title text-center">
                                            <h2 className="title">Sản phẩm mới</h2>
                                        </div>
                                    </div>
                                </div>

                                {isLoading ? (
                                    <div className="row">
                                        {Array.from({ length: 4 }).map((_, idx) => (
                                            <div className="col-md-3 mb-4" key={idx}>
                                                <div
                                                    style={{
                                                        height: 320,
                                                        backgroundColor: '#f6f7f8',
                                                        borderRadius: 4,
                                                    }}
                                                />
                                            </div>
                                        ))}
                                    </div>
                                ) : items.length === 0 ? (
                                    <div className="text-center py-5">
                                        <h4>Chưa có sản phẩm nào trong danh mục này.</h4>
                                        <Link href="/" className="btn-theme mt-3 px-4 py-2">
                                            Xem tất cả sản phẩm
                                        </Link>
                                    </div>
                                ) : (
                                    <div className="row">
                                        {items.map((p) => (
                                            <div className="col-md-3" key={p.id}>
                                                <ProductCard product={p} />
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </section>

                {/* Pagination matching templates/index.html */}
                <div className="row">
                    <div className="col-12">
                        <div className="pagination-content-wrap border-bottom">
                            <nav className="pagination-nav" aria-label="Product pagination">
                                <ul className="pagination justify-content-center">
                                    <li className={currentPage <= 0 ? 'disabled' : ''}>
                                        {currentPage > 0 ? (
                                            <Link
                                                className="prev"
                                                href={buildPageHref(currentPage - 1)}
                                                aria-label="Previous page"
                                            >
                                                <i className="fa fa-chevron-left"></i>
                                            </Link>
                                        ) : (
                                            <a className="prev disabled" aria-disabled="true">
                                                <i className="fa fa-chevron-left"></i>
                                            </a>
                                        )}
                                    </li>

                                    {currentPage > 1 && (
                                        <li>
                                            <Link href={buildPageHref(0)}>1</Link>
                                        </li>
                                    )}

                                    {currentPage > 2 && (
                                        <li>
                                            <span>...</span>
                                        </li>
                                    )}

                                    {currentPage > 0 && currentPage === 1 && (
                                        <li>
                                            <Link href={buildPageHref(0)}>1</Link>
                                        </li>
                                    )}

                                    <li>
                                        <Link href={buildPageHref(currentPage)} className="active">
                                            {currentPage + 1}
                                        </Link>
                                    </li>

                                    {currentPage < totalPages - 3 && (
                                        <li>
                                            <span>...</span>
                                        </li>
                                    )}

                                    {currentPage < totalPages - 1 && (
                                        <li>
                                            <Link href={buildPageHref(totalPages - 1)}>
                                                {totalPages}
                                            </Link>
                                        </li>
                                    )}

                                    <li className={currentPage >= totalPages - 1 ? 'disabled' : ''}>
                                        {currentPage < totalPages - 1 ? (
                                            <Link
                                                className="next"
                                                href={buildPageHref(currentPage + 1)}
                                                aria-label="Next page"
                                            >
                                                <i className="fa fa-chevron-right"></i>
                                            </Link>
                                        ) : (
                                            <a className="next disabled" aria-disabled="true">
                                                <i className="fa fa-chevron-right"></i>
                                            </a>
                                        )}
                                    </li>
                                </ul>
                            </nav>
                        </div>
                    </div>
                </div>

                {/* 3 Feature Boxes */}
                <section className="feature-area">
                    <div className="container pb-1">
                        <div className="row">
                            <div className="col-md-6 col-lg-4">
                                <div className="feature-icon-box">
                                    <div className="inner-content">
                                        <div className="icon-box">
                                            <i className="icon zmdi zmdi-pin"></i>
                                        </div>
                                        <div className="content">
                                            <h5 className="title">Miễn phí vận chuyển toàn cầu</h5>
                                            <p>Miễn phí vận chuyển cho đơn hàng trên $100</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="col-md-6 col-lg-4">
                                <div className="feature-icon-box">
                                    <div className="inner-content">
                                        <div className="icon-box">
                                            <i className="icon zmdi zmdi-headset"></i>
                                        </div>
                                        <div className="content">
                                            <h5 className="title">Hỗ trợ 24/7</h5>
                                            <p>Liên hệ với chúng tôi 24 giờ mỗi ngày</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div className="col-md-6 col-lg-4">
                                <div className="feature-icon-box">
                                    <div className="inner-content mb-0">
                                        <div className="icon-box">
                                            <i className="icon zmdi zmdi-card"></i>
                                        </div>
                                        <div className="content">
                                            <h5 className="title">100% thanh toán an toàn</h5>
                                            <p>Thanh toán của bạn được bảo mật với chúng tôi.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Brand Logo Row */}
                <section className="brand-logo-area">
                    <div className="container">
                        <div className="brand-logo-content">
                            <div className="row align-items-center">
                                {BRAND_LOGOS.map((src, idx) => (
                                    <div className="col-6 col-sm-4 col-lg-2 text-center" key={idx}>
                                        <div className="brand-logo-item">
                                            <img
                                                src={src}
                                                alt={`Partner Brand ${idx + 1}`}
                                                loading="lazy"
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>
            </div>
        </>
    );
}
