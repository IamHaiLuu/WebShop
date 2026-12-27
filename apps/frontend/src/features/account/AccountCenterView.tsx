'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { shoppingApi } from '../../services/shopping.service';
import { useAuthSession } from '../auth/useAuth';
import { useWishlist } from '../cart/useWishlist';
import { useMyAddresses } from './useAccount';
import { AccountProfileTab } from './AccountProfileTab';
import { AccountAddressesTab } from './AccountAddressesTab';
import { AccountSupportTab } from './AccountSupportTab';

type AccountTabKey = 'profile' | 'addresses' | 'support';

export function AccountCenterView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated && session.user);

    const initialTabParam = searchParams?.get('tab');
    const [activeTab, setActiveTab] = useState<AccountTabKey>(
        initialTabParam === 'addresses' || initialTabParam === 'support'
            ? initialTabParam
            : 'profile',
    );

    const { data: orders = [] } = useQuery({
        queryKey: QUERY_KEYS.myOrders,
        queryFn: () => shoppingApi.getMyOrders(),
        enabled: isAuthenticated,
    });
    const { data: wishlist } = useWishlist(isAuthenticated);
    const { data: addresses = [] } = useMyAddresses(isAuthenticated);

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace(buildLoginUrlWithReturn());
        }
    }, [sessionLoading, isAuthenticated, router]);

    if (sessionLoading || !isAuthenticated || !session?.user) {
        return (
            <>
                <PageHeaderBanner title="My Account" breadcrumbCurrent="Account" />
                <div className="container py-5 text-center">Đang tải thông tin tài khoản...</div>
            </>
        );
    }

    return (
        <>
            <PageHeaderBanner title="My Account" breadcrumbCurrent="Account" />

            <section className="account-area py-5">
                <div className="container">
                    {/* Quick customer summary strip */}
                    <div className="row g-3 mb-4">
                        <div className="col-6 col-md-3">
                            <Link
                                href="/order/list"
                                className="d-block border rounded p-3 text-center text-decoration-none bg-light"
                            >
                                <div className="small text-muted">Đơn hàng của tôi</div>
                                <div className="h4 mb-0 text-dark fw-bold">{orders.length}</div>
                            </Link>
                        </div>
                        <div className="col-6 col-md-3">
                            <Link
                                href="/favorites"
                                className="d-block border rounded p-3 text-center text-decoration-none bg-light"
                            >
                                <div className="small text-muted">Sản phẩm yêu thích</div>
                                <div className="h4 mb-0 text-dark fw-bold">
                                    {wishlist?.count ?? 0}
                                </div>
                            </Link>
                        </div>
                        <div className="col-6 col-md-3">
                            <button
                                type="button"
                                className="w-100 border rounded p-3 text-center bg-light"
                                onClick={() => setActiveTab('addresses')}
                            >
                                <div className="small text-muted">Địa chỉ đã lưu</div>
                                <div className="h4 mb-0 text-dark fw-bold">{addresses.length}</div>
                            </button>
                        </div>
                        <div className="col-6 col-md-3">
                            <Link
                                href="/order/track"
                                className="d-block border rounded p-3 text-center text-decoration-none bg-light"
                            >
                                <div className="small text-muted">Tra cứu vận đơn</div>
                                <div className="h5 mb-0 text-dark fw-bold mt-1">
                                    <i className="fa fa-truck me-1" aria-hidden="true"></i> Tra cứu
                                </div>
                            </Link>
                        </div>
                    </div>

                    {/* Tabs */}
                    <ul className="nav nav-tabs mb-4" role="tablist">
                        <li className="nav-item" role="presentation">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'profile'}
                                className={`nav-link ${activeTab === 'profile' ? 'active fw-bold' : ''}`}
                                onClick={() => setActiveTab('profile')}
                            >
                                <i className="fa fa-user me-1" aria-hidden="true"></i> Hồ sơ cá nhân
                            </button>
                        </li>
                        <li className="nav-item" role="presentation">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'addresses'}
                                className={`nav-link ${activeTab === 'addresses' ? 'active fw-bold' : ''}`}
                                onClick={() => setActiveTab('addresses')}
                            >
                                <i className="fa fa-map-marker me-1" aria-hidden="true"></i> Sổ địa
                                chỉ ({addresses.length})
                            </button>
                        </li>
                        <li className="nav-item" role="presentation">
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'support'}
                                className={`nav-link ${activeTab === 'support' ? 'active fw-bold' : ''}`}
                                onClick={() => setActiveTab('support')}
                            >
                                <i className="fa fa-envelope me-1" aria-hidden="true"></i> Yêu cầu
                                hỗ trợ
                            </button>
                        </li>
                    </ul>

                    {activeTab === 'profile' && <AccountProfileTab user={session.user} />}
                    {activeTab === 'addresses' && <AccountAddressesTab user={session.user} />}
                    {activeTab === 'support' && <AccountSupportTab />}
                </div>
            </section>
        </>
    );
}
