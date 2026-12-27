'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { OrderStatus, PublicOrderTrackingDto } from '@webshop/contracts';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ApiClientError } from '../../lib/api-client';
import { shoppingApi } from '../../services/shopping.service';

const TRACK_STEPS: Array<{ status: OrderStatus; label: string }> = [
    { status: OrderStatus.PENDING, label: 'Đặt hàng' },
    { status: OrderStatus.CONFIRMED, label: 'Đã xác nhận' },
    { status: OrderStatus.PROCESSING, label: 'Đang giao' },
    { status: OrderStatus.COMPLETED, label: 'Hoàn tất' },
];

export function OrderTrackView() {
    const [orderCode, setOrderCode] = useState('');
    const [email, setEmail] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [result, setResult] = useState<PublicOrderTrackingDto | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        setResult(null);

        if (!orderCode.trim() || !email.trim()) {
            setErrorMsg('Vui lòng nhập đầy đủ mã đơn hàng và email đặt hàng.');
            return;
        }

        setIsSearching(true);
        try {
            const data = await shoppingApi.trackOrderPublic(orderCode.trim(), email.trim());
            setResult(data);
        } catch (err) {
            setErrorMsg(
                err instanceof ApiClientError ? err.message : 'Không tìm thấy thông tin đơn hàng.',
            );
        } finally {
            setIsSearching(false);
        }
    };

    const currentStepIdx = result
        ? TRACK_STEPS.findIndex((s) => s.status === result.orderStatus)
        : -1;

    return (
        <>
            <PageHeaderBanner title="Track Order" breadcrumbCurrent="Track Order" />

            <section className="account-area py-5">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-8 m-auto">
                            <div className="account-form-wrap">
                                <div className="login-form">
                                    <div className="content mb-3">
                                        <h4 className="title">Tra cứu tình trạng đơn hàng</h4>
                                        <p>
                                            Nhập mã đơn hàng (VD: <code>WS-2026...</code>) và địa
                                            chỉ email đã đặt để kiểm tra trạng thái giao hàng và mã
                                            vận đơn.
                                        </p>
                                    </div>

                                    <search>
                                        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
                                            <div className="row g-3">
                                                {errorMsg && (
                                                    <div className="col-12">
                                                        <div
                                                            className="alert alert-warning p-2 mb-0"
                                                            role="alert"
                                                        >
                                                            <span className="text-danger">
                                                                {errorMsg}
                                                            </span>
                                                        </div>
                                                    </div>
                                                )}

                                                <div className="col-md-6">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="track-order-code"
                                                    >
                                                        Mã đơn hàng{' '}
                                                        <span aria-hidden="true">*</span>
                                                    </label>
                                                    <input
                                                        id="track-order-code"
                                                        name="orderCode"
                                                        type="text"
                                                        className="form-control"
                                                        spellCheck={false}
                                                        placeholder="VD: WS-20261227-ABC123"
                                                        required
                                                        value={orderCode}
                                                        onChange={(e) =>
                                                            setOrderCode(e.target.value)
                                                        }
                                                    />
                                                </div>

                                                <div className="col-md-6">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="track-order-email"
                                                    >
                                                        Email đặt hàng{' '}
                                                        <span aria-hidden="true">*</span>
                                                    </label>
                                                    <input
                                                        id="track-order-email"
                                                        name="email"
                                                        type="email"
                                                        className="form-control"
                                                        autoComplete="email"
                                                        spellCheck={false}
                                                        placeholder="name@example.com"
                                                        required
                                                        value={email}
                                                        onChange={(e) => setEmail(e.target.value)}
                                                    />
                                                </div>

                                                <div className="col-12">
                                                    <div className="login-form-group">
                                                        <button
                                                            type="submit"
                                                            className="btn-sign w-100"
                                                            disabled={isSearching}
                                                        >
                                                            {isSearching
                                                                ? 'Đang tra cứu...'
                                                                : 'Tra cứu đơn hàng'}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </form>
                                    </search>

                                    {result && (
                                        <div className="mt-4 pt-4 border-top" role="status">
                                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-3 gap-2">
                                                <h5 className="mb-0">
                                                    Đơn hàng <strong>{result.orderCode}</strong>
                                                </h5>
                                                <span className="badge bg-dark">
                                                    {result.orderStatus} · {result.paymentStatus}
                                                </span>
                                            </div>

                                            {result.orderStatus !== OrderStatus.CANCELLED && (
                                                <ol className="row list-unstyled text-center g-2 mb-3">
                                                    {TRACK_STEPS.map((s, idx) => (
                                                        <li
                                                            key={s.status}
                                                            className="col-6 col-md-3"
                                                            aria-current={
                                                                currentStepIdx === idx
                                                                    ? 'step'
                                                                    : undefined
                                                            }
                                                        >
                                                            <div
                                                                className={`p-2 rounded border small ${
                                                                    currentStepIdx >= idx
                                                                        ? 'border-success bg-light text-success fw-bold'
                                                                        : 'text-muted'
                                                                }`}
                                                            >
                                                                {s.label}
                                                            </div>
                                                        </li>
                                                    ))}
                                                </ol>
                                            )}

                                            <div className="border rounded p-3 bg-light mb-3 small">
                                                <div className="mb-1">
                                                    <strong>Mã vận đơn:</strong>{' '}
                                                    {result.trackingCode || 'Đang cập nhật'}
                                                </div>
                                                <div className="mb-1">
                                                    <strong>Tổng thanh toán:</strong>{' '}
                                                    {result.totalAmountVnd
                                                        ? `${formatVndAmount(result.totalAmountVnd)} (${formatUsdPrice(result.totalAmountUsd)})`
                                                        : formatUsdPrice(result.totalAmountUsd)}
                                                </div>
                                                <div>
                                                    <strong>Số lượng sản phẩm:</strong>{' '}
                                                    {result.itemCount}
                                                </div>
                                            </div>

                                            <ul className="list-group mb-3">
                                                {result.items.map((it, idx) => (
                                                    <li
                                                        key={idx}
                                                        className="list-group-item d-flex justify-content-between align-items-center small"
                                                    >
                                                        <span>
                                                            {it.productName} × {it.quantity}
                                                        </span>
                                                        <strong>
                                                            {formatUsdPrice(it.unitPriceUsd)}
                                                        </strong>
                                                    </li>
                                                ))}
                                            </ul>

                                            <div className="text-center">
                                                <Link
                                                    href="/order/list"
                                                    className="btn btn-outline-secondary btn-sm"
                                                >
                                                    Đăng nhập để xem toàn bộ lịch sử đơn hàng
                                                </Link>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
