'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSiteSettings } from '../../hooks/use-shop-queries';
import { withBasePath } from '../../lib/base-path';

export interface HeroSlideItem {
    id: string | number;
    bgWebp: string;
    bgFallback: string;
    subTitle: string;
    title: string;
    offer: string;
    desc: string;
    ctaText?: string;
    ctaHref?: string;
}

export const HOME_HERO_SLIDES: HeroSlideItem[] = [
    {
        id: 'slide-1',
        bgWebp: '/assets/img/slider/slider-01.webp',
        bgFallback: '/assets/img/slider/slider-01.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Khám phá bộ sưu tập đồng hồ, phụ kiện và thiết bị công nghệ chính hãng được tuyển chọn kỹ lưỡng tại cửa hàng Julie.',
        ctaText: 'Mua ngay',
        ctaHref: '#products',
    },
    {
        id: 'slide-2',
        bgWebp: '/assets/img/slider/slider-02.webp',
        bgFallback: '/assets/img/slider/slider-02.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Mua sắm trực tuyến an toàn với ưu đãi hấp dẫn, giao hàng nhanh chóng và dịch vụ hỗ trợ khách hàng tận tâm mỗi ngày.',
        ctaText: 'Mua ngay',
        ctaHref: '#products',
    },
];

export function HomeHeroBanner({ slides }: { slides?: HeroSlideItem[] }) {
    const { data: siteSettings } = useSiteSettings();
    const effectiveSlides: HeroSlideItem[] =
        slides && slides.length > 0
            ? slides
            : siteSettings?.heroSlides && siteSettings.heroSlides.length > 0
              ? siteSettings.heroSlides
              : HOME_HERO_SLIDES;

    const [activeSlide, setActiveSlide] = useState(0);
    const [isPaused, setIsPaused] = useState(false);

    useEffect(() => {
        if (activeSlide >= effectiveSlides.length) {
            setActiveSlide(0);
        }
    }, [activeSlide, effectiveSlides.length]);

    useEffect(() => {
        if (isPaused || effectiveSlides.length <= 1) return;
        const timer = setInterval(() => {
            setActiveSlide((prev) => (prev + 1) % effectiveSlides.length);
        }, 4500);
        return () => clearInterval(timer);
    }, [isPaused, effectiveSlides.length]);

    const currentSlide = effectiveSlides[activeSlide] ?? effectiveSlides[0];
    const ctaHref = currentSlide.ctaHref || '#products';
    const ctaText = currentSlide.ctaText || 'Mua ngay';
    const isInternalPath = ctaHref.startsWith('/');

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
                                <source
                                    srcSet={withBasePath(currentSlide.bgWebp)}
                                    type="image/webp"
                                />
                                <img
                                    className="slider-bg-img"
                                    src={withBasePath(currentSlide.bgFallback)}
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
                                {isInternalPath ? (
                                    <Link
                                        className="btn-slider"
                                        href={ctaHref}
                                        style={{ animationName: 'none', opacity: 1 }}
                                    >
                                        {ctaText}
                                    </Link>
                                ) : (
                                    <a
                                        className="btn-slider"
                                        href={ctaHref}
                                        style={{ animationName: 'none', opacity: 1 }}
                                    >
                                        {ctaText}
                                    </a>
                                )}
                            </div>
                        </div>
                    </div>
                </div>

                {effectiveSlides.length > 1 && (
                    <>
                        <button
                            type="button"
                            aria-label="Next slide"
                            className="swiper-button-next border-0"
                            onClick={() =>
                                setActiveSlide((prev) => (prev + 1) % effectiveSlides.length)
                            }
                        >
                            <i className="zmdi zmdi-chevron-right" aria-hidden="true"></i>
                        </button>
                        <button
                            type="button"
                            aria-label="Previous slide"
                            className="swiper-button-prev border-0"
                            onClick={() =>
                                setActiveSlide(
                                    (prev) =>
                                        (prev - 1 + effectiveSlides.length) %
                                        effectiveSlides.length,
                                )
                            }
                        >
                            <i className="zmdi zmdi-chevron-left" aria-hidden="true"></i>
                        </button>
                    </>
                )}
            </div>
        </section>
    );
}
