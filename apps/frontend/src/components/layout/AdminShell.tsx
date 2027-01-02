'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { withBasePath } from '../../lib/base-path';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { RoleCode } from '@webshop/contracts';
import { QUERY_KEYS, useAuthSession } from '../../hooks/use-shop-queries';
import { authApi } from '../../services/auth.service';
import { useToastStore } from '../../stores/toast.store';

const MENU_ITEMS = [
    { href: '/admin', label: 'Dashboard', icon: 'dripicons-monitor' },
    { href: '/admin/products', label: 'Products', icon: 'dripicons-archive' },
    { href: '/admin/inventory', label: 'Inventory', icon: 'dripicons-box' },
    { href: '/admin/categories', label: 'Categories', icon: 'dripicons-menu' },
    { href: '/admin/orders', label: 'Orders', icon: 'dripicons-cart' },
    { href: '/admin/customers', label: 'Customers', icon: 'dripicons-user' },
    { href: '/admin/authorities', label: 'Authorities', icon: 'dripicons-toggles' },
    { href: '/admin/operations', label: 'Operations & Logs', icon: 'dripicons-pulse' },
    { href: '/admin/settings', label: 'App Settings', icon: 'dripicons-gear' },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: session, isLoading } = useAuthSession();
    const [sidebarEnlarged, setSidebarEnlarged] = useState(false);
    const [profileMenuOpen, setProfileMenuOpen] = useState(false);

    // Support legacy AngularJS hashbang links (#!product, #!category, #!customer, #!authorize)
    useEffect(() => {
        const syncLegacyHash = () => {
            const hash = window.location.hash;
            if (!hash) return;
            if (hash.includes('product')) router.replace('/admin/products');
            else if (hash.includes('inventory')) router.replace('/admin/inventory');
            else if (hash.includes('category')) router.replace('/admin/categories');
            else if (hash.includes('order')) router.replace('/admin/orders');
            else if (hash.includes('customer')) router.replace('/admin/customers');
            else if (hash.includes('authorize')) router.replace('/admin/authorities');
            else if (hash.includes('operation') || hash.includes('audit')) {
                router.replace('/admin/operations');
            } else if (hash.includes('setting')) {
                router.replace('/admin/settings');
            } else if (hash.includes('dashboard')) router.replace('/admin');
        };
        syncLegacyHash();
        window.addEventListener('hashchange', syncLegacyHash);
        return () => window.removeEventListener('hashchange', syncLegacyHash);
    }, [router]);

    useEffect(() => {
        if (!isLoading && !session?.authenticated) {
            window.location.href = '/auth/login/form';
        }
    }, [isLoading, session]);

    const handleLogout = async (e: React.MouseEvent) => {
        e.preventDefault();
        try {
            await authApi.logout();
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.session });
            showToast('success', 'You are logged out!');
            window.location.href = '/auth/login/form';
        } catch {
            showToast('error', 'Đăng xuất thất bại');
        }
    };

    if (isLoading || !session?.authenticated) {
        return (
            <div className="p-5 text-center text-muted">
                Đang xác thực quyền truy cập trang quản trị...
            </div>
        );
    }

    const hasAdminAccess =
        session.user?.roles.includes(RoleCode.ADMIN) ||
        session.user?.roles.includes(RoleCode.STAFF);

    if (!hasAdminAccess) {
        return (
            <div className="container py-5 text-center">
                <div className="card shadow-sm mx-auto" style={{ maxWidth: 480 }}>
                    <div className="card-body p-4">
                        <h4 className="text-danger mb-3">Không có quyền truy cập!</h4>
                        <p className="text-muted mb-4">
                            Tài khoản của bạn không có quyền Quản trị viên (ADMIN) hoặc Nhân viên
                            (STAFF).
                        </p>
                        <a href={withBasePath('/')} className="btn btn-primary">
                            Quay về Trang chủ
                        </a>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div id="wrapper" className={sidebarEnlarged ? 'enlarged' : ''}>
            {/* Sidebar matching static/admin/_sidebar.html */}
            <div className="left side-menu">
                <button
                    type="button"
                    aria-label="Close sidebar"
                    className="button-menu-mobile button-menu-mobile-topbar open-left waves-effect"
                    onClick={() => setSidebarEnlarged(false)}
                >
                    <i className="mdi mdi-close"></i>
                </button>
                <div className="topbar-left">
                    <div className="text-center bg-logo">
                        <a href={withBasePath('/')} className="logo">
                            <img
                                src={withBasePath('/assets/img/logo-light.png')}
                                alt="Julie Logo"
                            />
                        </a>
                    </div>
                </div>
                <div className="sidebar-inner slimscrollleft">
                    <div id="sidebar-menu">
                        <ul>
                            {MENU_ITEMS.map((item) => {
                                const isActive =
                                    item.href === '/admin'
                                        ? pathname === '/admin'
                                        : pathname?.startsWith(item.href);
                                return (
                                    <li key={item.href} className={isActive ? 'nav-active' : ''}>
                                        <Link
                                            href={item.href}
                                            className={`waves-effect ${isActive ? 'active' : ''}`}
                                        >
                                            <i className={item.icon}></i>
                                            <span>{item.label}</span>
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                    <div className="clearfix"></div>
                </div>
            </div>

            {/* Main Content Area matching static/admin/index.html & _topbar.html */}
            <div className="content-page">
                <div className="content">
                    <div className="topbar">
                        <nav className="navbar-custom">
                            <ul className="list-inline float-right mb-0">
                                <li
                                    className={`list-inline-item dropdown notification-list ${
                                        profileMenuOpen ? 'show' : ''
                                    }`}
                                >
                                    <a
                                        className="nav-link dropdown-toggle arrow-none waves-effect nav-user"
                                        href="#profile"
                                        role="button"
                                        aria-expanded={profileMenuOpen}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            setProfileMenuOpen((prev) => !prev);
                                        }}
                                    >
                                        <img
                                            src={withBasePath(
                                                session.user?.avatarUrl ||
                                                    '/assetss/img/avatar.jpg',
                                            )}
                                            alt={session.user?.fullname || 'user'}
                                            className="rounded-circle"
                                        />
                                    </a>
                                    <div
                                        className={`dropdown-menu dropdown-menu-right profile-dropdown ${
                                            profileMenuOpen ? 'show' : ''
                                        }`}
                                    >
                                        <div className="px-3 py-1 border-bottom text-muted font-12">
                                            <div>
                                                {session.user?.fullname} ({session.user?.username})
                                            </div>
                                            <div className="mt-1">
                                                <span
                                                    className={`badge ${
                                                        session.user?.roles.includes(RoleCode.ADMIN)
                                                            ? 'badge-danger'
                                                            : 'badge-info'
                                                    }`}
                                                >
                                                    {session.user?.roles.includes(RoleCode.ADMIN)
                                                        ? 'ADMIN — Toàn quyền ngoại lệ'
                                                        : 'STAFF — Vận hành'}
                                                </span>
                                            </div>
                                        </div>
                                        <a className="dropdown-item" href={withBasePath('/')}>
                                            <i className="mdi mdi-store text-muted mr-1"></i>{' '}
                                            Storefront
                                        </a>
                                        <a
                                            className="dropdown-item"
                                            href={withBasePath('/auth/logout')}
                                            onClick={handleLogout}
                                        >
                                            <i className="mdi mdi-logout text-muted mr-1"></i>{' '}
                                            Logout
                                        </a>
                                    </div>
                                </li>
                            </ul>

                            <ul className="list-inline menu-left mb-0">
                                <li className="float-left">
                                    <button
                                        type="button"
                                        aria-label="Toggle sidebar"
                                        className="button-menu-mobile open-left waves-light waves-effect"
                                        onClick={() => setSidebarEnlarged((prev) => !prev)}
                                    >
                                        <i className="mdi mdi-menu"></i>
                                    </button>
                                </li>
                            </ul>
                            <div className="clearfix"></div>
                        </nav>
                    </div>

                    {children}
                </div>

                <footer className="footer">
                    Copyright © 2025 <b>Dương Hải Liu</b>. All rights reserved.
                </footer>
            </div>
        </div>
    );
}
