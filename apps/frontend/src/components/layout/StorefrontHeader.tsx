'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { CategoryDto, RoleCode } from '@webshop/contracts';
import {
    QUERY_KEYS,
    useAuthSession,
    useCart,
    useCartActions,
    useCategories,
    useSiteSettings,
} from '../../hooks/use-shop-queries';
import { authApi } from '../../services/auth.service';
import { withBasePath } from '../../lib/base-path';
import { useToastStore } from '../../stores/toast.store';
import { HeaderSearchDropdown } from './header/HeaderSearch';
import { HeaderMiniCart } from './header/HeaderMiniCart';
import {
    HeaderAccountMenu,
    HeaderMainMenu,
    HeaderMobileDrawer,
} from './header/HeaderNavigationMenu';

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
    const { data: siteSettings } = useSiteSettings();
    const { data: fetchedCategories } = useCategories();
    const categories =
        fetchedCategories && fetchedCategories.length > 0 ? fetchedCategories : initialCategories;

    const isAuthenticated = Boolean(session?.authenticated && session.user);
    const { data: cart } = useCart(isAuthenticated);
    const { removeFromCart, updateQuantity } = useCartActions();

    const [stickyClass, setStickyClass] = useState('');
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [searchKeyword, setSearchKeyword] = useState(searchParams?.get('keyword') ?? '');
    const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);

    const activeCategoryId = searchParams?.get('cid') ?? null;

    useEffect(() => {
        setSearchKeyword(searchParams?.get('keyword') ?? '');
    }, [searchParams]);

    useEffect(() => {
        const onScroll = () => {
            const currentY = window.scrollY;
            if (currentY > 280) {
                setStickyClass('sticky slideDown');
            } else {
                setStickyClass('');
            }
            setShowScrollTop(currentY > 300);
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

    useEffect(() => {
        if (siteSettings?.siteTitle) {
            document.title = siteSettings.siteTitle;
        }
    }, [siteSettings?.siteTitle]);

    const logoSrc = withBasePath(siteSettings?.logoUrl?.trim() || '/assets/img/logo.png');
    const storeName = siteSettings?.storeName?.trim() || 'Julie';
    const customAccent =
        siteSettings?.brandAccentColor && siteSettings.brandAccentColor.toLowerCase() !== '#f76b6a'
            ? siteSettings.brandAccentColor
            : null;

    return (
        <>
            {customAccent && (
                <style>{`
                    .btn-slider, .btn-theme, .btn-shipping, .btn-payment,
                    .scroll-to-top, .off-canvas-wrapper .btn-menu-close,
                    .footer-area .widget-newsletter .newsletter-form .btn-submit {
                        background-color: ${customAccent} !important;
                        border-color: ${customAccent} !important;
                    }
                    .header-area .header-navigation-area .main-menu > li.active > a,
                    .header-area .header-navigation-area .main-menu > li > a:hover,
                    .product-item .inner-content .product-info .prices .price {
                        color: ${customAccent} !important;
                    }
                `}</style>
            )}

            {siteSettings?.announcementEnabled && siteSettings.announcementText && (
                <div
                    role="region"
                    aria-label="Thông báo cửa hàng"
                    style={{
                        backgroundColor: customAccent || '#f76b6a',
                        color: '#fff',
                        textAlign: 'center',
                        padding: '8px 16px',
                        fontSize: '13px',
                        fontWeight: 500,
                    }}
                >
                    {siteSettings.announcementLink ? (
                        <Link
                            href={siteSettings.announcementLink}
                            style={{ color: '#fff', textDecoration: 'underline' }}
                        >
                            {siteSettings.announcementText}
                        </Link>
                    ) : (
                        <span>{siteSettings.announcementText}</span>
                    )}
                </div>
            )}

            {siteSettings?.maintenanceMode && (
                <div
                    role="alert"
                    className="alert alert-warning mb-0 rounded-0 text-center py-2 px-3"
                >
                    <strong>Thông báo bảo trì:</strong>{' '}
                    {siteSettings.maintenanceMessage ||
                        'Cửa hàng đang bảo trì nâng cấp hệ thống. Quý khách vui lòng quay lại sau.'}
                </div>
            )}

            <header className={`header-area header-default sticky-header headroom ${stickyClass}`}>
                <div className="container">
                    <div className="row align-items-center">
                        <div className="col-6 col-sm-4 col-lg-3">
                            <div className="header-logo-area">
                                <Link href="/">
                                    <img
                                        className="logo-main"
                                        src={logoSrc}
                                        alt={storeName}
                                        width={69}
                                        height={32}
                                    />
                                    <img
                                        className="logo d-none"
                                        src={withBasePath('/assets/img/logo-light.png')}
                                        alt=""
                                        width={69}
                                        height={32}
                                    />
                                </Link>
                            </div>
                        </div>

                        <div className="col-sm-4 col-lg-7 d-none d-lg-block">
                            <HeaderMainMenu
                                pathname={pathname}
                                activeCategoryId={activeCategoryId}
                                categories={categories}
                            />
                        </div>

                        <div className="col-sm-7 col-lg-2 d-none d-sm-block text-end">
                            <div className="header-action-area">
                                <ul className="header-action">
                                    <HeaderSearchDropdown
                                        keyword={searchKeyword}
                                        onKeywordChange={setSearchKeyword}
                                        onSubmit={handleSearchSubmit}
                                    />

                                    <li className="search-item">
                                        <Link
                                            className="action-item"
                                            href="/favorites"
                                            aria-label="Favorites"
                                        >
                                            <i
                                                className="zmdi zmdi-favorite-outline icon"
                                                aria-hidden="true"
                                            ></i>
                                        </Link>
                                    </li>

                                    <HeaderMiniCart
                                        cartCount={cartCount}
                                        cartAmount={cartAmount}
                                        cartItems={cartItems}
                                        domesticShippingFeeUsd={
                                            siteSettings?.domesticShippingFeeUsd ?? '0.00'
                                        }
                                        onUpdateQuantity={updateQuantity}
                                        onRemoveItem={removeFromCart}
                                    />

                                    <HeaderAccountMenu
                                        isAuthenticated={isAuthenticated}
                                        isAdminOrStaff={isAdminOrStaff}
                                        onLogout={handleLogout}
                                    />
                                </ul>
                            </div>
                        </div>

                        <div className="col-6 col-sm-1 d-block d-lg-none text-end">
                            <button
                                ref={mobileMenuTriggerRef}
                                className="btn-menu"
                                type="button"
                                aria-label="Toggle navigation menu"
                                aria-expanded={mobileMenuOpen}
                                onClick={() => setMobileMenuOpen(true)}
                            >
                                <i className="zmdi zmdi-menu" aria-hidden="true"></i>
                            </button>
                        </div>
                    </div>
                </div>
            </header>

            <button
                id="scroll-to-top"
                type="button"
                className={`scroll-to-top border-0 ${showScrollTop ? 'show' : ''}`}
                aria-label="Lên đầu trang"
                tabIndex={showScrollTop ? 0 : -1}
                onClick={() => {
                    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
                }}
            >
                <span className="fa fa-angle-double-up" aria-hidden="true"></span>
            </button>

            <HeaderMobileDrawer
                isOpen={mobileMenuOpen}
                onClose={() => setMobileMenuOpen(false)}
                categories={categories}
                cartCount={cartCount}
                isAuthenticated={isAuthenticated}
                isAdminOrStaff={isAdminOrStaff}
                searchKeyword={searchKeyword}
                onSearchKeywordChange={setSearchKeyword}
                onSearchSubmit={handleSearchSubmit}
                onLogout={handleLogout}
                returnFocusRef={mobileMenuTriggerRef}
            />
        </>
    );
}
