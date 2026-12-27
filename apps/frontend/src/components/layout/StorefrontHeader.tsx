'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { CategoryDto, RoleCode } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import {
    QUERY_KEYS,
    useAuthSession,
    useCart,
    useCartActions,
    useCategories,
} from '../../hooks/use-shop-queries';
import { authApi } from '../../services/auth.service';
import { useToastStore } from '../../stores/toast.store';

export function StorefrontHeader({
    initialCategories = [],
}: {
    initialCategories?: CategoryDto[];
}) {
    const pathname = usePathname();
    const router = useRouter();
    const searchParams = useSearchParams();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: session } = useAuthSession();
    const { data: fetchedCategories } = useCategories();
    const categories =
        fetchedCategories && fetchedCategories.length > 0 ? fetchedCategories : initialCategories;

    const isAuthenticated = Boolean(session?.authenticated && session.user);
    const { data: cart } = useCart(isAuthenticated);
    const { removeFromCart } = useCartActions();

    const [stickyClass, setStickyClass] = useState('');
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [mobileCatOpen, setMobileCatOpen] = useState(false);
    const [searchKeyword, setSearchKeyword] = useState(searchParams?.get('keyword') ?? '');

    useEffect(() => {
        setSearchKeyword(searchParams?.get('keyword') ?? '');
    }, [searchParams]);

    useEffect(() => {
        let lastScrollY = window.scrollY;
        const onScroll = () => {
            const currentY = window.scrollY;
            if (currentY > 280) {
                if (currentY < lastScrollY) {
                    setStickyClass('sticky slideDown');
                } else {
                    setStickyClass('sticky slideDown');
                }
            } else {
                setStickyClass('');
            }
            setShowScrollTop(currentY > 180 && currentY < lastScrollY);
            lastScrollY = currentY;
        };
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const handleSearchSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = searchKeyword.trim();
        setMobileMenuOpen(false);
        router.push(trimmed ? `/search?keyword=${encodeURIComponent(trimmed)}` : '/search');
    };

    const handleLogout = async (e: React.MouseEvent) => {
        e.preventDefault();
        try {
            await authApi.logout();
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.session });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.cart });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.wishlist });
            showToast('success', 'You are logged out!');
            setMobileMenuOpen(false);
            router.push('/auth/login/form');
        } catch {
            showToast('error', 'Đăng xuất thất bại');
        }
    };

    const isAdminOrStaff = Boolean(
        session?.user?.roles.includes(RoleCode.ADMIN) ||
        session?.user?.roles.includes(RoleCode.STAFF),
    );

    const cartCount = isAuthenticated ? (cart?.totalQuantity ?? 0) : 0;
    const cartAmount = isAuthenticated ? (cart?.totalAmount ?? '0.00') : '0.00';
    const cartItems = isAuthenticated ? (cart?.items ?? []) : [];

    return (
        <>
            <header className={`header-area header-default sticky-header headroom ${stickyClass}`}>
                <div className="container">
                    <div className="row align-items-center">
                        <div className="col-6 col-sm-4 col-lg-3">
                            <div className="header-logo-area">
                                <Link href="/">
                                    <img
                                        className="logo-main"
                                        src="/assets/img/logo.png"
                                        alt="Logo"
                                    />
                                    <img
                                        className="logo d-none"
                                        src="/assets/img/logo-light.png"
                                        alt="Logo"
                                    />
                                </Link>
                            </div>
                        </div>

                        <div className="col-sm-4 col-lg-7 d-none d-lg-block">
                            <div className="header-navigation-area">
                                <ul className="main-menu nav position-relative">
                                    <li
                                        className={
                                            pathname === '/' || pathname === '/index'
                                                ? 'active'
                                                : ''
                                        }
                                    >
                                        <Link href="/">Home</Link>
                                    </li>
                                    <li className="has-submenu">
                                        <a href="#category" onClick={(e) => e.preventDefault()}>
                                            Category
                                        </a>
                                        <ul className="submenu-nav">
                                            {categories.map((c) => (
                                                <li key={c.id}>
                                                    <Link
                                                        href={`/index?cid=${encodeURIComponent(c.id)}`}
                                                    >
                                                        {c.name}
                                                    </Link>
                                                </li>
                                            ))}
                                        </ul>
                                    </li>
                                    <li className={pathname === '/about' ? 'active' : ''}>
                                        <Link href="/about">About</Link>
                                    </li>
                                    <li className={pathname === '/contact' ? 'active' : ''}>
                                        <Link href="/contact">Contact</Link>
                                    </li>
                                </ul>
                            </div>
                        </div>

                        <div className="col-sm-7 col-lg-2 d-none d-sm-block text-end">
                            <div className="header-action-area">
                                <ul className="header-action">
                                    <li className="navs-menu">
                                        <a
                                            className="action-item"
                                            href="#search"
                                            onClick={(e) => e.preventDefault()}
                                            aria-label="Search"
                                        >
                                            <i className="zmdi zmdi-search icon"></i>
                                        </a>
                                        <ul className="navs-dropdown">
                                            <li className="account">
                                                <div className="search-form-wrap">
                                                    <div className="search-form">
                                                        <form onSubmit={handleSearchSubmit}>
                                                            <div className="form-group">
                                                                <input
                                                                    className="form-control"
                                                                    type="search"
                                                                    name="keyword"
                                                                    enterKeyHint="search"
                                                                    value={searchKeyword}
                                                                    onChange={(e) =>
                                                                        setSearchKeyword(
                                                                            e.target.value,
                                                                        )
                                                                    }
                                                                    placeholder="Search our store"
                                                                />
                                                                <button
                                                                    className="btn-search"
                                                                    type="submit"
                                                                >
                                                                    Search
                                                                </button>
                                                            </div>
                                                        </form>
                                                    </div>
                                                </div>
                                            </li>
                                        </ul>
                                    </li>

                                    <li className="search-item">
                                        <Link
                                            className="action-item"
                                            href="/favorites"
                                            aria-label="Favorites"
                                        >
                                            <i className="zmdi zmdi-favorite-outline icon"></i>
                                        </Link>
                                    </li>

                                    <li className="mini-cart">
                                        <Link
                                            className="action-item"
                                            href="/cart/view"
                                            aria-label="Shopping cart"
                                        >
                                            <i className="zmdi zmdi-shopping-cart-plus icon"></i>
                                            <span className="cart-quantity">{cartCount}</span>
                                        </Link>
                                        <div className="mini-cart-dropdown">
                                            {cartItems.map((item) => (
                                                <div className="cart-item" key={item.productId}>
                                                    <div className="thumb">
                                                        <img
                                                            className="w-100"
                                                            src={item.product.thumbnailUrl}
                                                            alt={item.product.name}
                                                            loading="lazy"
                                                            fetchPriority="low"
                                                        />
                                                    </div>
                                                    <div className="content">
                                                        <h5 className="title">
                                                            {item.product.name}
                                                        </h5>
                                                        <span className="product-quantity">
                                                            x{item.quantity}
                                                        </span>
                                                        <span className="product-price">
                                                            {formatUsdPrice(item.unitPrice)}
                                                        </span>
                                                        <a
                                                            className="cart-trash"
                                                            href="#remove"
                                                            aria-label={`Remove ${item.product.name}`}
                                                            onClick={(e) => {
                                                                e.preventDefault();
                                                                removeFromCart(item.productId);
                                                            }}
                                                        >
                                                            <i className="fa fa-trash"></i>
                                                        </a>
                                                    </div>
                                                </div>
                                            ))}
                                            <div className="cart-total-money">
                                                <h5>
                                                    Total:{' '}
                                                    <span className="money">
                                                        {formatUsdPrice(cartAmount)}
                                                    </span>
                                                </h5>
                                            </div>
                                            <div className="cart-btn">
                                                <Link href="/cart/view">View Cart</Link>
                                                <Link href="/cart/checkout">Checkout</Link>
                                            </div>
                                        </div>
                                    </li>

                                    <li className="navs-menu">
                                        <a
                                            className="action-item"
                                            href="#account"
                                            onClick={(e) => e.preventDefault()}
                                            aria-label="Account menu"
                                        >
                                            <i className="zmdi zmdi-lock-outline icon"></i>
                                        </a>
                                        <ul className="navs-dropdown">
                                            <li className="account">
                                                <ul>
                                                    {!isAuthenticated && (
                                                        <>
                                                            <li>
                                                                <Link href="/auth/login/form">
                                                                    Login
                                                                </Link>
                                                            </li>
                                                            <li>
                                                                <Link href="/auth/register">
                                                                    Register
                                                                </Link>
                                                            </li>
                                                            <li>
                                                                <Link href="/auth/forgot-password">
                                                                    Forgot Password?
                                                                </Link>
                                                            </li>
                                                        </>
                                                    )}
                                                    {isAuthenticated && (
                                                        <>
                                                            {isAdminOrStaff && (
                                                                <li>
                                                                    <a href="/admin">
                                                                        Adminstrator
                                                                    </a>
                                                                </li>
                                                            )}
                                                            <li>
                                                                <Link href="/favorites">
                                                                    Favorites
                                                                </Link>
                                                            </li>
                                                            <li>
                                                                <Link href="/order/list">
                                                                    Your Order
                                                                </Link>
                                                            </li>
                                                            <li>
                                                                <Link href="/auth/change-password">
                                                                    Change Password
                                                                </Link>
                                                            </li>
                                                            <li>
                                                                <a
                                                                    href="/auth/logout"
                                                                    onClick={handleLogout}
                                                                >
                                                                    Logout
                                                                </a>
                                                            </li>
                                                        </>
                                                    )}
                                                </ul>
                                            </li>
                                        </ul>
                                    </li>
                                </ul>
                            </div>
                        </div>

                        <div className="col-6 col-sm-1 d-block d-lg-none text-end">
                            <button
                                className="btn-menu"
                                type="button"
                                aria-label="Toggle navigation menu"
                                onClick={() => setMobileMenuOpen(true)}
                            >
                                <i className="zmdi zmdi-menu"></i>
                            </button>
                        </div>
                    </div>
                </div>
            </header>

            {/* Scroll To Top Button */}
            <div
                id="scroll-to-top"
                className={`scroll-to-top ${showScrollTop ? 'show' : ''}`}
                role="button"
                tabIndex={0}
                aria-label="Scroll to top"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            >
                <span className="fa fa-angle-double-up"></span>
            </div>

            {/* Responsive Mobile Off-Canvas Menu (Replaces SlickNav + jQuery cleanly) */}
            <aside className={`off-canvas-wrapper ${mobileMenuOpen ? 'active' : ''}`}>
                <div className="off-canvas-inner">
                    <div
                        className="off-canvas-overlay"
                        onClick={() => setMobileMenuOpen(false)}
                    ></div>
                    <div className="off-canvas-content">
                        <div className="off-canvas-header">
                            <div className="close-action">
                                <button
                                    className="btn-menu-close"
                                    type="button"
                                    onClick={() => setMobileMenuOpen(false)}
                                >
                                    menu <i className="fa fa-chevron-left"></i>
                                </button>
                            </div>
                        </div>

                        <div className="off-canvas-item">
                            <div className="px-3 pb-3">
                                <form onSubmit={handleSearchSubmit}>
                                    <div className="input-group">
                                        <input
                                            type="search"
                                            className="form-control"
                                            placeholder="Search our store"
                                            value={searchKeyword}
                                            onChange={(e) => setSearchKeyword(e.target.value)}
                                        />
                                        <button
                                            className="btn btn-dark"
                                            type="submit"
                                            aria-label="Search"
                                        >
                                            <i className="zmdi zmdi-search"></i>
                                        </button>
                                    </div>
                                </form>
                            </div>
                            <div className="res-mobile-menu menu-active-one">
                                <div className="slicknav_menu">
                                    <ul className="slicknav_nav">
                                        <li>
                                            <Link href="/" onClick={() => setMobileMenuOpen(false)}>
                                                Home
                                            </Link>
                                        </li>
                                        <li
                                            className={`slicknav_parent ${mobileCatOpen ? 'slicknav_open' : 'slicknav_collapsed'}`}
                                        >
                                            <a
                                                href="#categories"
                                                className="slicknav_item"
                                                onClick={(e) => {
                                                    e.preventDefault();
                                                    setMobileCatOpen((prev) => !prev);
                                                }}
                                            >
                                                Category
                                                <span className="slicknav_arrow">
                                                    <i
                                                        className={`fa ${mobileCatOpen ? 'fa-minus' : 'fa-plus'}`}
                                                    ></i>
                                                </span>
                                            </a>
                                            {mobileCatOpen && (
                                                <ul>
                                                    {categories.map((c) => (
                                                        <li key={c.id}>
                                                            <Link
                                                                href={`/index?cid=${encodeURIComponent(c.id)}`}
                                                                onClick={() =>
                                                                    setMobileMenuOpen(false)
                                                                }
                                                            >
                                                                {c.name}
                                                            </Link>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </li>
                                        <li>
                                            <Link
                                                href="/about"
                                                onClick={() => setMobileMenuOpen(false)}
                                            >
                                                About
                                            </Link>
                                        </li>
                                        <li>
                                            <Link
                                                href="/contact"
                                                onClick={() => setMobileMenuOpen(false)}
                                            >
                                                Contact
                                            </Link>
                                        </li>
                                        <li>
                                            <Link
                                                href="/cart/view"
                                                onClick={() => setMobileMenuOpen(false)}
                                            >
                                                Shopping Cart ({cartCount})
                                            </Link>
                                        </li>
                                        <li>
                                            <Link
                                                href="/favorites"
                                                onClick={() => setMobileMenuOpen(false)}
                                            >
                                                Favorites
                                            </Link>
                                        </li>
                                        {!isAuthenticated ? (
                                            <>
                                                <li>
                                                    <Link
                                                        href="/auth/login/form"
                                                        onClick={() => setMobileMenuOpen(false)}
                                                    >
                                                        Login
                                                    </Link>
                                                </li>
                                                <li>
                                                    <Link
                                                        href="/auth/register"
                                                        onClick={() => setMobileMenuOpen(false)}
                                                    >
                                                        Register
                                                    </Link>
                                                </li>
                                            </>
                                        ) : (
                                            <>
                                                {isAdminOrStaff && (
                                                    <li>
                                                        <a href="/admin">Adminstrator</a>
                                                    </li>
                                                )}
                                                <li>
                                                    <Link
                                                        href="/order/list"
                                                        onClick={() => setMobileMenuOpen(false)}
                                                    >
                                                        Your Order
                                                    </Link>
                                                </li>
                                                <li>
                                                    <Link
                                                        href="/auth/change-password"
                                                        onClick={() => setMobileMenuOpen(false)}
                                                    >
                                                        Change Password
                                                    </Link>
                                                </li>
                                                <li>
                                                    <a href="/auth/logout" onClick={handleLogout}>
                                                        Logout
                                                    </a>
                                                </li>
                                            </>
                                        )}
                                    </ul>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </aside>
        </>
    );
}
