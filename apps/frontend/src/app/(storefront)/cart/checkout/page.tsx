'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import {
    calculateCheckoutPricing,
    convertUsdToVnpayAmounts,
    formatUsdPrice,
    formatVndAmount,
} from '@webshop/shared-utils';
import { QUERY_KEYS, useAuthSession, useCart } from '../../../../hooks/use-shop-queries';
import { resolveBackendThumbnailUrl } from '../../../../lib/media-url';
import { shoppingApi } from '../../../../services/shopping.service';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';

function createCheckoutIdempotencyKey(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return `ws-chk-${crypto.randomUUID()}`;
    }
    return `ws-chk-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function CheckoutPage() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);

    const { data: session, isLoading: sessionLoading } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated && session.user);
    const { data: cart, isLoading: cartLoading } = useCart(isAuthenticated);

    const [address, setAddress] = useState('');
    const [country, setCountry] = useState('Vietnam');
    const [postalCode, setPostalCode] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [priceChangedNotice, setPriceChangedNotice] = useState<string | null>(null);
    const idempotencyKeyRef = useRef<string>(createCheckoutIdempotencyKey());

    useEffect(() => {
        if (!sessionLoading && !isAuthenticated) {
            router.replace('/auth/login/form');
        }
    }, [sessionLoading, isAuthenticated, router]);

    const items = cart?.items ?? [];
    const cartSubtotalUsd = cart?.totalAmount ?? '0.00';

    const pricing = useMemo(
        () =>
            calculateCheckoutPricing(cartSubtotalUsd, country, {
                exchangeRateUsdToVnd: session?.checkoutConfig?.exchangeRateUsdToVnd ?? 25000,
                domesticShippingFeeUsd: session?.checkoutConfig?.domesticShippingFeeUsd ?? '0.00',
                internationalShippingFeeUsd:
                    session?.checkoutConfig?.internationalShippingFeeUsd ?? '15.00',
            }),
        [
            cartSubtotalUsd,
            country,
            session?.checkoutConfig?.exchangeRateUsdToVnd,
            session?.checkoutConfig?.domesticShippingFeeUsd,
            session?.checkoutConfig?.internationalShippingFeeUsd,
        ],
    );

    useEffect(() => {
        idempotencyKeyRef.current = createCheckoutIdempotencyKey();
    }, [pricing.totalUsd]);

    if (sessionLoading || !isAuthenticated || !session?.user) {
        return <div className="container py-5 text-center">Đang kiểm tra phiên đăng nhập...</div>;
    }

    const todayFormatted = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

    const handlePurchase = async (confirmPriceChange = false) => {
        if (isSubmitting) {
            return;
        }
        if (items.length === 0) {
            showToast('warning', 'Giỏ hàng trống!');
            return;
        }
        if (!address.trim() || address.trim().length < 3) {
            showToast('warning', 'Vui lòng nhập địa chỉ giao hàng!');
            return;
        }

        setIsSubmitting(true);
        setPriceChangedNotice(null);
        const attemptKey = idempotencyKeyRef.current;
        try {
            const result = await shoppingApi.checkout(
                {
                    address: address.trim(),
                    country,
                    postalCode: postalCode.trim(),
                    confirmPriceChange,
                    expectedTotalUsd: pricing.totalUsd,
                    idempotencyKey: attemptKey,
                },
                attemptKey,
            );

            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.myOrders });

            if (result.paymentUrl.startsWith('http')) {
                window.location.href = result.paymentUrl;
            } else {
                router.push(result.paymentUrl);
            }
        } catch (err) {
            if (err instanceof ApiClientError && err.statusCode === 409) {
                idempotencyKeyRef.current = createCheckoutIdempotencyKey();
                await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
                setPriceChangedNotice(err.message);
            } else {
                if (
                    err instanceof ApiClientError &&
                    err.statusCode >= 400 &&
                    err.statusCode < 500
                ) {
                    idempotencyKeyRef.current = createCheckoutIdempotencyKey();
                }
                const msg =
                    err instanceof ApiClientError ? err.message : 'Lỗi tạo đơn hàng thanh toán';
                showToast('error', msg);
            }
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <section className="product-area product-information-area">
            <div className="container">
                <div className="product-information">
                    <div className="row">
                        <div className="col-lg-7">
                            <div className="edit-checkout-head">
                                <div className="breadcrumb-area">
                                    <ul>
                                        <li>
                                            <Link className="active" href="/cart/view">
                                                Cart
                                            </Link>{' '}
                                            <i className="fa fa-angle-right"></i>
                                        </li>
                                        <li>Payment</li>
                                    </ul>
                                </div>
                            </div>

                            <div className="edit-checkout-information">
                                <form
                                    className="edit-checkout-form"
                                    method="POST"
                                    action="/api/v1/orders/checkout"
                                    onSubmit={(e) => {
                                        e.preventDefault();
                                        void handlePurchase(false);
                                    }}
                                >
                                    <h4 className="title">Shipping address</h4>

                                    {priceChangedNotice && (
                                        <div className="alert alert-warning mb-3" role="status">
                                            <p className="mb-2">{priceChangedNotice}</p>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-dark"
                                                disabled={isSubmitting}
                                                onClick={() => void handlePurchase(true)}
                                            >
                                                Xác nhận giá mới (
                                                {formatVndAmount(pricing.totalVnd)}) và tiếp tục
                                                thanh toán
                                            </button>
                                        </div>
                                    )}

                                    <div className="row row-gutter-12">
                                        <div className="col-lg-6 mb-3">
                                            <div className="form-floating">
                                                <span
                                                    className="form-control"
                                                    style={{ lineHeight: 2.25 }}
                                                    id="username"
                                                >
                                                    {session.user.username}
                                                </span>
                                                <label htmlFor="username">Username</label>
                                            </div>
                                        </div>

                                        <div className="col-lg-6 mb-3">
                                            <div className="form-floating">
                                                <span
                                                    className="form-control"
                                                    style={{ lineHeight: 2.25 }}
                                                >
                                                    {session.user.email}
                                                </span>
                                                <label>Email</label>
                                            </div>
                                        </div>

                                        <div className="col-lg-6 mb-3">
                                            <div className="form-floating">
                                                <span
                                                    className="form-control"
                                                    style={{ lineHeight: 2.25 }}
                                                >
                                                    {session.user.fullname}
                                                </span>
                                                <label>Full name</label>
                                            </div>
                                        </div>

                                        <div className="col-lg-6 mb-3">
                                            <div className="form-floating">
                                                <span
                                                    className="form-control"
                                                    style={{ lineHeight: 2.25 }}
                                                >
                                                    {todayFormatted}
                                                </span>
                                                <label>Order date</label>
                                            </div>
                                        </div>

                                        <div className="col-lg-12 mb-3">
                                            <div className="form-floating">
                                                <input
                                                    type="text"
                                                    id="checkout-address"
                                                    name="address"
                                                    className="form-control"
                                                    placeholder="address"
                                                    autoComplete="street-address"
                                                    value={address}
                                                    onChange={(e) => {
                                                        setAddress(e.target.value);
                                                        idempotencyKeyRef.current =
                                                            createCheckoutIdempotencyKey();
                                                    }}
                                                    required
                                                />
                                                <label htmlFor="checkout-address">Address</label>
                                            </div>
                                        </div>

                                        <div className="col-lg-6 mb-3">
                                            <div className="form-floating">
                                                <select
                                                    id="checkout-country"
                                                    name="country"
                                                    className="form-select form-control"
                                                    autoComplete="country-name"
                                                    value={country}
                                                    onChange={(e) => {
                                                        setCountry(e.target.value);
                                                        idempotencyKeyRef.current =
                                                            createCheckoutIdempotencyKey();
                                                    }}
                                                >
                                                    <option value="Vietnam">Vietnam</option>
                                                    <option value="Singapore">Singapore</option>
                                                    <option value="United States">
                                                        United States
                                                    </option>
                                                </select>
                                                <div className="field-caret"></div>
                                                <label htmlFor="checkout-country">
                                                    Country/Region
                                                </label>
                                            </div>
                                        </div>

                                        <div className="col-lg-6 mb-3">
                                            <div className="form-floating">
                                                <input
                                                    type="text"
                                                    id="checkout-postal"
                                                    name="postalCode"
                                                    className="form-control"
                                                    placeholder="Postal code"
                                                    autoComplete="postal-code"
                                                    value={postalCode}
                                                    onChange={(e) => {
                                                        setPostalCode(e.target.value);
                                                        idempotencyKeyRef.current =
                                                            createCheckoutIdempotencyKey();
                                                    }}
                                                />
                                                <label htmlFor="checkout-postal">Postal code</label>
                                            </div>
                                        </div>

                                        <div className="col-12">
                                            <div className="btn-box">
                                                <button
                                                    type="submit"
                                                    className="btn-shipping"
                                                    disabled={
                                                        isSubmitting ||
                                                        cartLoading ||
                                                        items.length === 0
                                                    }
                                                >
                                                    {isSubmitting
                                                        ? 'Đang xử lý...'
                                                        : `Thanh toán VNPAY (${formatVndAmount(pricing.totalVnd)})`}
                                                </button>
                                                <Link className="btn-return ms-3" href="/cart/view">
                                                    Return to cart
                                                </Link>
                                            </div>
                                        </div>
                                    </div>
                                </form>
                            </div>
                        </div>

                        <div className="col-lg-5">
                            <div className="shipping-cart-subtotal-wrapper">
                                <div className="shipping-cart-subtotal">
                                    {items.map((item) => {
                                        const lineVnd = convertUsdToVnpayAmounts(
                                            item.subtotal,
                                            pricing.exchangeRateUsdToVnd,
                                        ).amountVnd;
                                        return (
                                            <div
                                                className="shipping-cart-item"
                                                key={item.productId}
                                            >
                                                <div className="thumb">
                                                    <img
                                                        src={resolveBackendThumbnailUrl(
                                                            item.product,
                                                        )}
                                                        alt={item.product.name}
                                                        width={64}
                                                        height={64}
                                                        loading="lazy"
                                                        decoding="async"
                                                    />
                                                    <span className="quantity">
                                                        {item.quantity}
                                                    </span>
                                                </div>
                                                <div className="content">
                                                    <h4 className="title">{item.product.name}</h4>
                                                    <span className="info">
                                                        {formatUsdPrice(item.unitPrice)} ×{' '}
                                                        {item.quantity}
                                                    </span>
                                                    <span className="price">
                                                        {formatVndAmount(lineVnd)}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}

                                    <div className="shipping-subtotal">
                                        <p>
                                            <span>
                                                Tạm tính ({formatUsdPrice(pricing.subtotalUsd)})
                                            </span>
                                            <span>
                                                <strong>
                                                    {formatVndAmount(pricing.subtotalVnd)}
                                                </strong>
                                            </span>
                                        </p>
                                        <p>
                                            <span>Phí giao hàng ({country})</span>
                                            <span>
                                                <strong>
                                                    {pricing.shippingFeeVnd === 0
                                                        ? 'Miễn phí (0 VND)'
                                                        : formatVndAmount(pricing.shippingFeeVnd)}
                                                </strong>
                                            </span>
                                        </p>
                                        <p>
                                            <span>Tỷ giá thanh toán VNPay</span>
                                            <span>
                                                1 USD ={' '}
                                                {pricing.exchangeRateUsdToVnd.toLocaleString(
                                                    'vi-VN',
                                                )}{' '}
                                                VND
                                            </span>
                                        </p>
                                    </div>

                                    <div className="shipping-total">
                                        <div>
                                            <p className="total mb-0">Tổng thanh toán</p>
                                            <small className="text-muted">
                                                Đã gồm phí giao hàng (
                                                {formatUsdPrice(pricing.totalUsd)} USD)
                                            </small>
                                        </div>
                                        <p className="price mb-0">
                                            {formatVndAmount(pricing.totalVnd)}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
