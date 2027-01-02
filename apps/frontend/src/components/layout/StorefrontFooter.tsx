'use client';

import React, { useId, useState } from 'react';
import Link from 'next/link';
import { newsletterSubscribeSchema } from '@webshop/contracts';
import { catalogApi } from '../../services/catalog.service';
import { useSiteSettings } from '../../hooks/use-shop-queries';
import { ApiClientError } from '../../lib/api-client';
import { withBasePath } from '../../lib/base-path';
import { useToastStore } from '../../stores/toast.store';

export function StorefrontFooter() {
    const newsletterInputId = useId();
    const [newsletterEmail, setNewsletterEmail] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const showToast = useToastStore((s) => s.showToast);
    const { data: siteSettings } = useSiteSettings();

    const logoSrc = withBasePath(siteSettings?.logoUrl?.trim() || '/assets/img/logo.png');
    const storeName = siteSettings?.storeName?.trim() || 'Julie';
    const storeAddress =
        siteSettings?.storeAddress?.trim() ||
        'Km 10 Nguyen Trai Street, Mo Lao Ward, Ha Dong District, Ha Noi';
    const supportEmail = siteSettings?.supportEmail?.trim() || 'email@example.com';
    const hotline = siteSettings?.hotline?.trim() || '';
    const copyrightText = siteSettings?.copyrightText?.trim() || '';

    const handleSubscribe = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (isSubmitting) {
            return;
        }

        const parsed = newsletterSubscribeSchema.safeParse({ email: newsletterEmail });
        if (!parsed.success) {
            const firstErr =
                parsed.error.issues[0]?.message || 'Vui lòng nhập địa chỉ email hợp lệ!';
            showToast('warning', firstErr);
            return;
        }

        setIsSubmitting(true);
        try {
            const res = await catalogApi.subscribeNewsletter(parsed.data.email);
            showToast(res.alreadySubscribed ? 'info' : 'success', res.message);
            setNewsletterEmail('');
        } catch (err) {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Không thể lưu đăng ký bản tin lúc này. Vui lòng thử lại sau.';
            showToast('error', msg);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <footer className="footer-area">
            <div className="footer-top-area">
                <div className="container">
                    <div className="row">
                        <div className="col-sm-6 col-lg-3">
                            <div className="widget-item">
                                <div className="about-widget">
                                    <div className="footer-logo-area">
                                        <Link href="/">
                                            <img
                                                className="logo-main"
                                                src={logoSrc}
                                                alt={storeName}
                                                loading="lazy"
                                            />
                                        </Link>
                                    </div>
                                    <ul>
                                        <li>
                                            <i className="zmdi zmdi-pin"></i> {storeAddress}
                                        </li>
                                        <li>
                                            <i className="zmdi zmdi-email"></i>{' '}
                                            <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
                                        </li>
                                        {hotline && (
                                            <li>
                                                <i className="zmdi zmdi-phone"></i>{' '}
                                                <a href={`tel:${hotline.replace(/\s+/g, '')}`}>
                                                    {hotline}
                                                </a>
                                            </li>
                                        )}
                                    </ul>
                                </div>
                            </div>
                        </div>

                        <div className="col-sm-6 col-lg-3">
                            <div className="widget-item widget-item-one">
                                <h4 className="widget-title">INFORMATION</h4>
                                <div className="widget-menu-wrap">
                                    <ul className="nav-menu">
                                        <li>
                                            <Link href="/search?sort=newest">New products</Link>
                                        </li>
                                        <li>
                                            <Link href="/order/track">Track Order</Link>
                                        </li>
                                        <li>
                                            <Link href="/about">Our stores</Link>
                                        </li>
                                        <li>
                                            <Link href="/account">My Account</Link>
                                        </li>
                                    </ul>
                                </div>
                            </div>
                        </div>

                        <div className="col-sm-6 col-lg-3">
                            <div className="widget-item widget-item-two">
                                <h4 className="widget-title">QUICK LINKS</h4>
                                <div className="widget-menu-wrap">
                                    <ul className="nav-menu">
                                        <li>
                                            <Link href="/contact">Contact us</Link>
                                        </li>
                                        <li>
                                            <Link href="/contact">Help Center</Link>
                                        </li>
                                        <li>
                                            <Link href="/about">Refund Policy</Link>
                                        </li>
                                        <li>
                                            <Link href="/contact">Report Spam</Link>
                                        </li>
                                    </ul>
                                </div>
                            </div>
                        </div>

                        <div className="col-sm-6 col-lg-3">
                            <div className="widget-item">
                                <h4 className="widget-title" id="footer-newsletter-heading">
                                    newsletter
                                </h4>
                                <div className="widget-newsletter">
                                    <div className="newsletter-form">
                                        <form
                                            method="POST"
                                            action={withBasePath(
                                                '/api/v1/notifications/newsletter',
                                            )}
                                            aria-labelledby="footer-newsletter-heading"
                                            onSubmit={(e) => void handleSubscribe(e)}
                                        >
                                            <label
                                                htmlFor={newsletterInputId}
                                                className="visually-hidden"
                                            >
                                                Địa chỉ email nhận bản tin
                                            </label>
                                            <input
                                                id={newsletterInputId}
                                                name="email"
                                                type="email"
                                                className="form-control"
                                                placeholder="email@example.com"
                                                autoComplete="email"
                                                autoCorrect="off"
                                                autoCapitalize="none"
                                                spellCheck={false}
                                                required
                                                disabled={isSubmitting}
                                                value={newsletterEmail}
                                                onChange={(e) => setNewsletterEmail(e.target.value)}
                                            />
                                            <button
                                                className="btn-submit"
                                                type="submit"
                                                disabled={isSubmitting}
                                            >
                                                {isSubmitting ? 'Saving...' : 'Subscribe'}
                                            </button>
                                        </form>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="footer-bottom">
                <div className="container">
                    <div className="row">
                        <div className="col-12">
                            <p className="copyright">
                                {copyrightText ? (
                                    copyrightText
                                ) : (
                                    <>
                                        © 2025, Julie. Made with{' '}
                                        <i className="fa fa-heart icon-heart"></i> by{' '}
                                        <Link href="/about">Dương Hải Liu</Link>
                                    </>
                                )}
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
}
