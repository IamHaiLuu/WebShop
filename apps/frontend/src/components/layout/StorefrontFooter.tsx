'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useToastStore } from '../../stores/toast.store';

export function StorefrontFooter() {
    const [newsletterEmail, setNewsletterEmail] = useState('');
    const showToast = useToastStore((s) => s.showToast);

    const handleSubscribe = () => {
        if (!newsletterEmail.trim() || !newsletterEmail.includes('@')) {
            showToast('warning', 'Vui lòng nhập địa chỉ email hợp lệ!');
            return;
        }
        showToast('success', 'Đăng ký nhận bản tin thành công!');
        setNewsletterEmail('');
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
                                                src="/assets/img/logo.png"
                                                alt="Logo"
                                                loading="lazy"
                                            />
                                        </Link>
                                    </div>
                                    <ul>
                                        <li>
                                            <i className="zmdi zmdi-pin"></i> Km 10 Nguyen Trai
                                            Street, Mo Lao Ward, Ha Dong District, Ha Noi
                                        </li>
                                        <li>
                                            <i className="zmdi zmdi-email"></i>{' '}
                                            <a href="mailto:luudh.b22cn513@stu.ptit.edu.vn">
                                                email@example.com
                                            </a>
                                        </li>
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
                                            <Link href="/">New products</Link>
                                        </li>
                                        <li>
                                            <Link href="/">Top sellers</Link>
                                        </li>
                                        <li>
                                            <Link href="/about">Our stores</Link>
                                        </li>
                                        <li>
                                            <Link href="/auth/login/form">Customer</Link>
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
                                <h4 className="widget-title">newsletter</h4>
                                <div className="widget-newsletter">
                                    <div className="newsletter-form">
                                        <form
                                            onSubmit={(e) => {
                                                e.preventDefault();
                                                handleSubscribe();
                                            }}
                                        >
                                            <input
                                                type="email"
                                                className="form-control"
                                                placeholder="email@example.com"
                                                value={newsletterEmail}
                                                onChange={(e) => setNewsletterEmail(e.target.value)}
                                            />
                                            <button
                                                className="btn-submit"
                                                type="button"
                                                onClick={handleSubscribe}
                                            >
                                                Subscribe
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
                                © 2025, Julie. Made with <i className="fa fa-heart icon-heart"></i>{' '}
                                by <Link href="/about">Dương Hải Liu</Link>
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        </footer>
    );
}
