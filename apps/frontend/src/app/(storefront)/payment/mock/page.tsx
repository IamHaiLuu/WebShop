'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { shoppingApi } from '../../../../services/shopping.service';
import { QUERY_KEYS } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

function MockPaymentContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const txnRef = searchParams?.get('txnRef') ?? '';
    const [processing, setProcessing] = useState(false);

    const { data, isLoading, error } = useQuery({
        queryKey: ['payments', 'mock-context', txnRef],
        queryFn: () => shoppingApi.getMockPaymentContext(txnRef),
        enabled: Boolean(txnRef),
        retry: false,
    });

    const handleDecision = async (outcome: 'SUCCESS' | 'FAILED') => {
        setProcessing(true);
        try {
            const res = await shoppingApi.completeMockPayment(txnRef, outcome);
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myOrders });
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
            router.push(res.redirectUrl);
        } catch (err) {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Xử lý thanh toán thử nghiệm thất bại';
            showToast('error', msg);
            setProcessing(false);
        }
    };

    if (!txnRef) {
        return (
            <div className="container py-5 text-center">
                <h4>Thiếu mã giao dịch thanh toán.</h4>
                <Link href="/order/list" className="btn btn-primary mt-3">
                    Xem đơn hàng
                </Link>
            </div>
        );
    }

    if (isLoading) {
        return (
            <div className="container py-5 text-center">
                Đang khởi tạo cổng thanh toán kiểm thử...
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="container py-5 text-center">
                <div className="alert alert-danger d-inline-block">
                    Giao dịch không tồn tại hoặc chế độ Mock Payment đã tắt.
                </div>
                <div className="mt-3">
                    <Link href="/order/list" className="btn btn-secondary">
                        Quay lại danh sách đơn hàng
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="container py-5">
            <div style={{ maxWidth: 620, margin: '0 auto' }}>
                <div className="card shadow border-warning">
                    <div className="card-header bg-warning text-dark fw-bold text-center">
                        CHẾ ĐỘ KIỂM THỬ LOCAL — MOCK PAYMENT GATEWAY (KHÔNG PHÁT SINH GIAO DỊCH
                        THẬT)
                    </div>
                    <div className="card-body p-4">
                        <h4 className="mb-3 text-center">
                            Xác nhận Thanh toán Đơn hàng #{data.orderId}
                        </h4>
                        <p className="text-muted text-center mb-4">
                            Cổng mô phỏng VNPay dành cho môi trường phát triển/kiểm thử tự host khi
                            chưa cấu hình VNPay Sandbox credentials.
                        </p>

                        <div className="border rounded p-3 bg-light mb-4">
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Mã đơn hàng:</strong>
                                </div>
                                <div className="col-7">{data.orderCode}</div>
                            </div>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Mã tham chiếu:</strong>
                                </div>
                                <div className="col-7">{data.transactionRef}</div>
                            </div>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Tổng tiền gốc (USD):</strong>
                                </div>
                                <div className="col-7">{formatUsdPrice(data.amountUsd)}</div>
                            </div>
                            <div className="row mb-2">
                                <div className="col-5">
                                    <strong>Tỷ giá quy đổi:</strong>
                                </div>
                                <div className="col-7">
                                    1 USD = {data.exchangeRateUsdToVnd.toLocaleString('en-US')} VND
                                </div>
                            </div>
                            <div className="row">
                                <div className="col-5">
                                    <strong>Số tiền thanh toán:</strong>
                                </div>
                                <div className="col-7 fw-bold text-danger">
                                    {formatVndAmount(data.amountVnd)}
                                </div>
                            </div>
                        </div>

                        <div className="d-flex flex-wrap justify-content-center gap-3">
                            <button
                                type="button"
                                className="btn btn-success px-4 py-2"
                                disabled={processing}
                                onClick={() => void handleDecision('SUCCESS')}
                            >
                                <i className="fa fa-check me-2"></i>
                                {processing ? 'Đang xử lý...' : 'Thanh toán Thành công (00)'}
                            </button>
                            <button
                                type="button"
                                className="btn btn-danger px-4 py-2"
                                disabled={processing}
                                onClick={() => void handleDecision('FAILED')}
                            >
                                <i className="fa fa-times me-2"></i>
                                Giả lập Hủy / Thất bại (24)
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export default function MockPaymentPage() {
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải...</div>}>
            <MockPaymentContent />
        </Suspense>
    );
}
