'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { formatVndAmount } from '@webshop/shared-utils';

function PaymentFailedContent() {
    const searchParams = useSearchParams();
    const orderCode = searchParams?.get('orderCode') || searchParams?.get('orderId') || '';
    const amountVnd = searchParams?.get('amountVnd');
    const responseCode = searchParams?.get('responseCode') || '';
    const message =
        searchParams?.get('message') ||
        'Giao dịch không thành công hoặc đã bị hủy. Tồn kho đã được hoàn lại.';

    return (
        <div className="container">
            <div style={{ maxWidth: 600, margin: '50px auto', padding: 30, textAlign: 'center' }}>
                <div className="card shadow">
                    <div className="card-body p-4">
                        <div style={{ fontSize: 72, color: '#dc3545', marginBottom: 16 }}>
                            <i className="fa fa-times-circle"></i>
                        </div>
                        <h2 className="text-danger mb-3">Thanh toán thất bại!</h2>
                        <p className="text-muted mb-4">{message}</p>

                        {orderCode && (
                            <div className="payment-details text-start border rounded p-3 bg-light">
                                <h5 className="mb-3">Thông tin giao dịch:</h5>
                                <div className="row mb-2">
                                    <div className="col-5">
                                        <strong>Mã tham chiếu:</strong>
                                    </div>
                                    <div className="col-7">{orderCode}</div>
                                </div>
                                {amountVnd && (
                                    <div className="row mb-2">
                                        <div className="col-5">
                                            <strong>Số tiền:</strong>
                                        </div>
                                        <div className="col-7">{formatVndAmount(amountVnd)}</div>
                                    </div>
                                )}
                                {responseCode && (
                                    <div className="row">
                                        <div className="col-5">
                                            <strong>Mã lỗi:</strong>
                                        </div>
                                        <div className="col-7">{responseCode}</div>
                                    </div>
                                )}
                            </div>
                        )}

                        <div className="mt-4">
                            <Link href="/order/list" className="btn btn-primary me-2">
                                <i className="fa fa-list me-1"></i> Xem đơn hàng
                            </Link>
                            <Link href="/cart/view" className="btn btn-warning me-2">
                                <i className="fa fa-shopping-cart me-1"></i> Xem giỏ hàng
                            </Link>
                            <Link href="/" className="btn btn-secondary">
                                <i className="fa fa-home me-1"></i> Về trang chủ
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function PaymentFailedPage() {
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải...</div>}>
            <PaymentFailedContent />
        </Suspense>
    );
}
