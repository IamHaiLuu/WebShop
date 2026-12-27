import React from 'react';
import Link from 'next/link';

export function PageHeaderBanner({
    title,
    breadcrumbCurrent,
    showBreadcrumb = true,
}: {
    title: string;
    breadcrumbCurrent?: string;
    showBreadcrumb?: boolean;
}) {
    return (
        <div className="page-header-area">
            <div className="container">
                <div className="row">
                    <div className="col-12 text-center">
                        <div className="page-header-content">
                            {showBreadcrumb && breadcrumbCurrent && (
                                <nav className="breadcrumb-area" aria-label="Breadcrumb">
                                    <ul className="breadcrumb">
                                        <li>
                                            <Link href="/">Home</Link>
                                        </li>
                                        <li className="breadcrumb-sep">/</li>
                                        <li>{breadcrumbCurrent}</li>
                                    </ul>
                                </nav>
                            )}
                            <h4 className={`title ${!showBreadcrumb ? 'mt-0' : ''}`}>{title}</h4>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
