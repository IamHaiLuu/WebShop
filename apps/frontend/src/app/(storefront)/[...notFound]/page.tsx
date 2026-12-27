import React from 'react';
import Link from 'next/link';

export default function StorefrontCatchAllNotFoundPage() {
    return (
        <div className="container py-5">
            <div className="page-not-found-content">
                <h1>404</h1>
                <h2>Không tìm thấy trang yêu cầu</h2>
                <p>Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.</p>
                <Link href="/" className="btn-back">
                    Về trang chủ
                </Link>
            </div>
        </div>
    );
}
