'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { RoleCode } from '@webshop/contracts';
import { useAuthSession } from '../../../../hooks/use-shop-queries';
import { AdminAuditLogsTab } from '../../../../features/admin-operations/AdminAuditLogsTab';
import { AdminExceptionsTab } from '../../../../features/admin-operations/AdminExceptionsTab';
import {
    AdminContactsTab,
    AdminNewsletterTab,
} from '../../../../features/admin-operations/AdminContactsNewsletterTabs';
import { AdminCouponsTab } from '../../../../features/admin-operations/AdminCouponsTab';

type OperationsTab = 'audit' | 'exceptions' | 'contacts' | 'newsletter' | 'coupons';

function AdminOperationsContent() {
    const searchParams = useSearchParams();
    const { data: session } = useAuthSession();
    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const tabParam = searchParams?.get('tab');
    const initialTab: OperationsTab =
        tabParam === 'exceptions' ||
        tabParam === 'contacts' ||
        tabParam === 'newsletter' ||
        tabParam === 'coupons'
            ? tabParam
            : 'audit';

    const [activeTab, setActiveTab] = useState<OperationsTab>(initialTab);

    return (
        <div className="page-content-wrapper">
            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <Link href="/admin">Julie</Link>
                                    </li>
                                    <li className="breadcrumb-item active">
                                        Operations &amp; Logs
                                    </li>
                                </ol>
                            </div>
                            <h4 className="page-title">
                                Operations, Audit Logs &amp; Exception Center
                            </h4>
                        </div>
                    </div>
                </div>

                {!isAdmin && (
                    <div className="alert alert-warning mb-3">
                        Chế độ chỉ xem cho các thao tác khôi phục / xóa cache: Chỉ Quản trị viên cấp
                        cao (<strong>ADMIN</strong>) mới có quyền can thiệp ngoại lệ trực tiếp.
                    </div>
                )}

                <nav>
                    <div className="nav nav-tabs" role="tablist">
                        <a
                            href="#audit"
                            className={`nav-link ${activeTab === 'audit' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'audit'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('audit');
                            }}
                        >
                            AUDIT LOGS
                        </a>
                        <a
                            href="#exceptions"
                            className={`nav-link ${activeTab === 'exceptions' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'exceptions'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('exceptions');
                            }}
                        >
                            EXCEPTION RECOVERY
                        </a>
                        <a
                            href="#contacts"
                            className={`nav-link ${activeTab === 'contacts' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'contacts'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('contacts');
                            }}
                        >
                            CONTACTS
                        </a>
                        <a
                            href="#newsletter"
                            className={`nav-link ${activeTab === 'newsletter' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'newsletter'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('newsletter');
                            }}
                        >
                            NEWSLETTER
                        </a>
                        <a
                            href="#coupons"
                            className={`nav-link ${activeTab === 'coupons' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'coupons'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('coupons');
                            }}
                        >
                            COUPONS (VOUCHER)
                        </a>
                    </div>
                </nav>

                <div className="tab-content bg-white p-3">
                    {activeTab === 'audit' && <AdminAuditLogsTab />}
                    {activeTab === 'exceptions' && <AdminExceptionsTab isAdmin={isAdmin} />}
                    {activeTab === 'contacts' && <AdminContactsTab isAdmin={isAdmin} />}
                    {activeTab === 'newsletter' && <AdminNewsletterTab isAdmin={isAdmin} />}
                    {activeTab === 'coupons' && <AdminCouponsTab isAdmin={isAdmin} />}
                </div>
            </div>
        </div>
    );
}

export default function AdminOperationsPage() {
    return (
        <Suspense
            fallback={
                <div className="p-5 text-center text-muted">Đang tải trung tâm giám sát...</div>
            }
        >
            <AdminOperationsContent />
        </Suspense>
    );
}
