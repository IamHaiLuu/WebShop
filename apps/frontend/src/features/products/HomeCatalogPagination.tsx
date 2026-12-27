'use client';

import React from 'react';
import Link from 'next/link';

export function HomeCatalogPagination({
    currentPage,
    totalPages,
    buildPageHref,
}: {
    currentPage: number;
    totalPages: number;
    buildPageHref: (targetPage0: number) => string;
}) {
    const safeTotalPages = Math.max(1, totalPages);

    return (
        <div className="row">
            <div className="col-12">
                <div className="pagination-content-wrap border-bottom">
                    <nav className="pagination-nav" aria-label="Product pagination">
                        <ul className="pagination justify-content-center">
                            <li className={currentPage <= 0 ? 'disabled' : ''}>
                                {currentPage > 0 ? (
                                    <Link
                                        className="prev"
                                        href={buildPageHref(currentPage - 1)}
                                        aria-label="Previous page"
                                    >
                                        <i className="fa fa-chevron-left" aria-hidden="true"></i>
                                    </Link>
                                ) : (
                                    <a className="prev disabled" aria-disabled="true">
                                        <i className="fa fa-chevron-left" aria-hidden="true"></i>
                                    </a>
                                )}
                            </li>

                            {currentPage > 1 && (
                                <li>
                                    <Link href={buildPageHref(0)}>1</Link>
                                </li>
                            )}

                            {currentPage > 2 && (
                                <li>
                                    <span aria-hidden="true">...</span>
                                </li>
                            )}

                            {currentPage === 1 && (
                                <li>
                                    <Link href={buildPageHref(0)}>1</Link>
                                </li>
                            )}

                            <li>
                                <Link
                                    href={buildPageHref(currentPage)}
                                    className="active"
                                    aria-current="page"
                                >
                                    {currentPage + 1}
                                </Link>
                            </li>

                            {currentPage < safeTotalPages - 3 && (
                                <li>
                                    <span aria-hidden="true">...</span>
                                </li>
                            )}

                            {currentPage < safeTotalPages - 1 && (
                                <li>
                                    <Link href={buildPageHref(safeTotalPages - 1)}>
                                        {safeTotalPages}
                                    </Link>
                                </li>
                            )}

                            <li className={currentPage >= safeTotalPages - 1 ? 'disabled' : ''}>
                                {currentPage < safeTotalPages - 1 ? (
                                    <Link
                                        className="next"
                                        href={buildPageHref(currentPage + 1)}
                                        aria-label="Next page"
                                    >
                                        <i className="fa fa-chevron-right" aria-hidden="true"></i>
                                    </Link>
                                ) : (
                                    <a className="next disabled" aria-disabled="true">
                                        <i className="fa fa-chevron-right" aria-hidden="true"></i>
                                    </a>
                                )}
                            </li>
                        </ul>
                    </nav>
                </div>
            </div>
        </div>
    );
}
