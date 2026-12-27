'use client';

import React from 'react';
import { ApiClientError } from '../../lib/api-client';

export function ListLoadErrorState({
    title = 'Không thể tải danh sách lúc này',
    error,
    fallbackMessage = 'Đã xảy ra lỗi kết nối với máy chủ. Vui lòng kiểm tra mạng và thử lại.',
    onRetry,
}: {
    title?: string;
    error?: unknown;
    fallbackMessage?: string;
    onRetry?: () => void;
}) {
    const detailMessage =
        error instanceof ApiClientError && error.message.trim().length > 0
            ? error.message
            : fallbackMessage;

    return (
        <div className="list-load-error text-center py-5 px-3" role="alert">
            <div className="list-load-error-box mx-auto p-4">
                <div className="mb-2" aria-hidden="true">
                    <i className="zmdi zmdi-alert-circle-o list-load-error-icon"></i>
                </div>
                <h4 className="title mb-2">{title}</h4>
                <p className="text-muted mb-3">{detailMessage}</p>
                {onRetry && (
                    <button
                        type="button"
                        className="btn-theme px-4 py-2 border-0"
                        onClick={onRetry}
                    >
                        Thử lại
                    </button>
                )}
            </div>
        </div>
    );
}
