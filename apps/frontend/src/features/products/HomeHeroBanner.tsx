'use client';

import React, { useEffect, useState } from 'react';

export interface HeroSlideItem {
    id: number;
    bgWebp: string;
    bgFallback: string;
    subTitle: string;
    title: string;
    offer: string;
    desc: string;
}

export const HOME_HERO_SLIDES: HeroSlideItem[] = [
    {
        id: 1,
        bgWebp: '/assets/img/slider/slider-01.webp',
        bgFallback: '/assets/img/slider/slider-01.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Khám phá bộ sưu tập đồng hồ, phụ kiện và thiết bị công nghệ chính hãng được tuyển chọn kỹ lưỡng tại cửa hàng Julie.',
    },
    {
        id: 2,
        bgWebp: '/assets/img/slider/slider-02.webp',
        bgFallback: '/assets/img/slider/slider-02.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Mua sắm trực tuyến an toàn với ưu đãi hấp dẫn, giao hàng nhanh chóng và dịch vụ hỗ trợ khách hàng tận tâm mỗi ngày.',
    },
];

export function HomeHeroBanner({ slides = HOME_HERO_SLIDES }: { slides?: HeroSlideItem[] }) {
    const [activeSlide, setActiveSlide] = useState(0);
    const [isPaused, setIsPaused] = useState(false);

    useEffect(() => {
        if (isPaused || slides.length <= 1) return;
        const timer = setInterval(() => {
            setActiveSlide((prev) => (prev + 1) % slides.length);
        }, 4500);
        return () => clearInterval(timer);
    }, [isPaused, slides.length]);

    const currentSlide = slides[activeSlide] ?? slides[0];

    return (
        <section
            className="home-slider-area"
            onPointerEnter={() => setIsPaused(true)}
            onPointerLeave={() => setIsPaused(false)}
            onFocus={() => setIsPaused(true)}
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setIsPaused(false);
                }
            }}
        >
            <div className="swiper-container swiper-slide-gap home-slider-container default-slider-container position-relative">
                <div className="swiper-wrapper home-slider-wrapper slider-default">
                    <div className="swiper-slide swiper-slide-active" style={{ width: '100%' }}>
                        <div className="slider-content-area">
                            <picture className="slider-bg-picture" aria-hidden="true">
                                <source srcSet={currentSlide.bgWebp} type="image/webp" />
                                <img
                                    className="slider-bg-img"
                                    src={currentSlide.bgFallback}
                                    alt=""
                                    width={1920}
                                    height={800}
                                    fetchPriority="high"
                                    decoding="async"
                                />
                            </picture>
                            <div className="slider-content">
                                <h5
                                    className="sub-title"
                                    style={{ animationName: 'none', opacity: 1 }}
                                >
                                    {currentSlide.subTitle}
                                </h5>
                                <h2 className="title" style={{ animationName: 'none', opacity: 1 }}>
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
                    onClick={() => setActiveSlide((prev) => (prev + 1) % slides.length)}
                >
                    <i className="zmdi zmdi-chevron-right" aria-hidden="true"></i>
                </button>
                <button
                    type="button"
                    aria-label="Previous slide"
                    className="swiper-button-prev border-0"
                    onClick={() =>
                        setActiveSlide((prev) => (prev - 1 + slides.length) % slides.length)
                    }
                >
                    <i className="zmdi zmdi-chevron-left" aria-hidden="true"></i>
                </button>
            </div>
        </section>
    );
}
