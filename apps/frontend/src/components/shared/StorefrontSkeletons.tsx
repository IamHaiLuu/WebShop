'use client';

import React from 'react';

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
    return (
        <div className="row g-3 py-3" role="status" aria-label="Đang tải danh sách sản phẩm">
            {Array.from({ length: count }).map((_, idx) => (
                <div key={idx} className="col-6 col-md-4 col-lg-3">
                    <div className="border p-3 bg-white h-100">
                        <span
                            className="julie-skeleton w-100 mb-3"
                            style={{ height: '150px' }}
                            aria-hidden="true"
                        />
                        <span
                            className="julie-skeleton mb-2"
                            style={{ height: '16px', width: '82%' }}
                            aria-hidden="true"
                        />
                        <span
                            className="julie-skeleton"
                            style={{ height: '14px', width: '42%' }}
                            aria-hidden="true"
                        />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function TableRowsSkeleton({ rows = 4, cols = 5 }: { rows?: number; cols?: number }) {
    return (
        <div role="status" aria-label="Đang tải dữ liệu" className="py-3">
            {Array.from({ length: rows }).map((_, rIdx) => (
                <div key={rIdx} className="d-flex align-items-center gap-3 py-3 border-bottom">
                    {Array.from({ length: cols }).map((__, cIdx) => (
                        <span
                            key={cIdx}
                            className="julie-skeleton flex-grow-1"
                            style={{
                                height: cIdx === 0 ? '20px' : '16px',
                                maxWidth: cIdx === 0 ? '140px' : undefined,
                            }}
                            aria-hidden="true"
                        />
                    ))}
                </div>
            ))}
        </div>
    );
}
