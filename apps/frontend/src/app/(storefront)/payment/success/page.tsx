'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { formatVndAmount } from '@webshop/shared-utils';

function PaymentSuccessContent() {
    const searchParams = useSearchParams();
    const orderId = searchParams?.get('orderId') || 'N/A';
    const orderCode = searchParams?.get('orderCode') || orderId;
    const amountVnd = searchParams?.get('amountVnd');
    const txnId = searchParams?.get('txnId') || 'N/A';
    const responseCode = searchParams?.get('responseCode') || '00';

    return (
        <div className="container">
            <div style={{ maxWidth: 600, margin: '50px auto', padding: 30, textAlign: 'center' }}>
                <div className="card shadow">
                    <div className="card-body p-4">
                        <div style={{ fontSize: 72, color: '#28a745', marginBottom: 16 }}>
                            <i className="fa fa-check-circle"></i>
                        </div>
                        <h2 className="text-success mb-3">Thanh toán thành công!</h2>
                        <p className="text-muted mb-4">
                            Cảm ơn bạn đã thanh toán. Đơn hàng của bạn đã được xác thực và ghi nhận
                            an toàn trên hệ thống.
                        </p>

                        <div className="payment-details text-start border rounded p-3 bg-light">
                            <h5 className="mb-3">Thông tin giao dịch:</h5>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Mã tham chiếu:</strong>
                                </div>
                                <div className="col-7">{orderCode}</div>
                            </div>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Số tiền:</strong>
                                </div>
                                <div className="col-7">
                                    {amountVnd ? formatVndAmount(amountVnd) : 'N/A'}
                                </div>
                            </div>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Mã giao dịch:</strong>
                                </div>
                                <div className="col-7">{txnId}</div>
                            </div>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Trạng thái:</strong>
                                </div>
                                <div className="col-7 text-success fw-bold">PAID</div>
                            </div>
                            <div className="row">
                                <div className="col-5">
                                    <strong>Response Code:</strong>
                                </div>
                                <div className="col-7">{responseCode}</div>
                            </div>
                        </div>

                        <div className="mt-4">
                            <Link href="/" className="btn btn-primary me-2">
                                <i className="fa fa-home me-1"></i> Về trang chủ
                            </Link>
                            <Link
                                href={
                                    orderId !== 'N/A' ? `/order/detail/${orderId}` : '/order/list'
                                }
                                className="btn btn-secondary"
                            >
                                <i className="fa fa-list me-1"></i> Xem đơn hàng
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function PaymentSuccessPage() {
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải...</div>}>
            <PaymentSuccessContent />
        </Suspense>
    );
}
