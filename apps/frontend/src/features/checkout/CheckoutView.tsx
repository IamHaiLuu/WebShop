'use client';

import React from 'react';
import Link from 'next/link';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../lib/media-url';
import { useSiteSettings } from '../catalog/useCatalog';
import { useCheckoutController } from './useCheckoutController';

export function CheckoutView() {
    const { data: siteSettings } = useSiteSettings();
    const {
        session,
        sessionLoading,
        isAuthenticated,
        quote,
        quoteLoading,
        quoteFetching,
        quoteError,
        quoteErrorDetail,
        refetchQuote,
        items,
        address,
        country,
        postalCode,
        setAddress,
        setCountry,
        setPostalCode,
        savedAddresses,
        selectedAddressId,
        applySavedAddress,
        saveToAddressBook,
        setSaveToAddressBook,
        isSubmitting,
        priceChangedNotice,
        todayFormatted,
        submitCheckout,
    } = useCheckoutController();

    if (sessionLoading || !isAuthenticated || !session?.user) {
        return <div className="container py-5 text-center">Đang kiểm tra phiên đăng nhập...</div>;
    }

    const totalVnd = quote?.totalVnd ?? 0;
    const subtotalUsd = quote?.subtotalUsd ?? '0.00';
    const subtotalVnd = quote?.subtotalVnd ?? 0;
    const shippingFeeVnd = quote?.shippingFeeVnd ?? 0;
    const totalUsd = quote?.totalUsd ?? '0.00';
    const exchangeRate = quote?.exchangeRateUsdToVnd ?? 0;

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
                                        void submitCheckout(false);
                                    }}
                                >
                                    <h4 className="title">Shipping address</h4>

                                    {savedAddresses.length > 0 && (
                                        <div className="mb-3 p-3 border rounded bg-light">
                                            <div className="d-flex flex-wrap justify-content-between align-items-center mb-2">
                                                <label
                                                    htmlFor="checkout-saved-address"
                                                    className="form-label mb-0 fw-bold small"
                                                >
                                                    Chọn nhanh từ sổ địa chỉ đã lưu
                                                </label>
                                                <Link
                                                    href="/account?tab=addresses"
                                                    className="small text-decoration-underline"
                                                >
                                                    Quản lý sổ địa chỉ
                                                </Link>
                                            </div>
                                            <select
                                                id="checkout-saved-address"
                                                className="form-select form-control"
                                                value={selectedAddressId}
                                                onChange={(e) => {
                                                    const chosen = savedAddresses.find(
                                                        (a) => a.id === e.target.value,
                                                    );
                                                    if (chosen) {
                                                        applySavedAddress(chosen);
                                                    }
                                                }}
                                            >
                                                <option value="">
                                                    -- Nhập địa chỉ giao hàng khác --
                                                </option>
                                                {savedAddresses.map((addr) => (
                                                    <option key={addr.id} value={addr.id}>
                                                        {addr.label}
                                                        {addr.isDefault ? ' (Mặc định)' : ''} —{' '}
                                                        {addr.address}, {addr.country}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    )}

                                    {siteSettings?.checkoutNotice && (
                                        <div className="alert alert-info mb-3" role="note">
                                            {siteSettings.checkoutNotice}
                                        </div>
                                    )}

                                    {quoteError && (
                                        <div className="mb-3">
                                            <ListLoadErrorState
                                                title="Không thể tải báo giá đơn hàng từ máy chủ"
                                                error={quoteErrorDetail}
                                                fallbackMessage="Vui lòng thử tải lại báo giá trước khi thanh toán."
                                                onRetry={() => void refetchQuote()}
                                            />
                                        </div>
                                    )}

                                    {priceChangedNotice && (
                                        <div className="alert alert-warning mb-3" role="status">
                                            <p className="mb-2">{priceChangedNotice}</p>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-dark"
                                                disabled={isSubmitting || quoteFetching || !quote}
                                                onClick={() => void submitCheckout(true)}
                                            >
                                                Xác nhận giá mới ({formatVndAmount(totalVnd)}) và
                                                tiếp tục thanh toán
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
                                                    onChange={(e) => setAddress(e.target.value)}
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
                                                    onChange={(e) => setCountry(e.target.value)}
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
                                                    onChange={(e) => setPostalCode(e.target.value)}
                                                />
                                                <label htmlFor="checkout-postal">Postal code</label>
                                            </div>
                                        </div>

                                        {!selectedAddressId && (
                                            <div className="col-12 mb-3">
                                                <div className="form-check">
                                                    <input
                                                        id="checkout-save-address"
                                                        type="checkbox"
                                                        className="form-check-input"
                                                        checked={saveToAddressBook}
                                                        onChange={(e) =>
                                                            setSaveToAddressBook(e.target.checked)
                                                        }
                                                    />
                                                    <label
                                                        htmlFor="checkout-save-address"
                                                        className="form-check-label small"
                                                    >
                                                        Lưu địa chỉ này vào sổ địa chỉ cho lần mua
                                                        sau
                                                    </label>
                                                </div>
                                            </div>
                                        )}

                                        <div className="col-12">
                                            <div className="btn-box">
                                                <button
                                                    type="submit"
                                                    className="btn-shipping"
                                                    disabled={
                                                        isSubmitting ||
                                                        quoteLoading ||
                                                        quoteFetching ||
                                                        !quote ||
                                                        items.length === 0
                                                    }
                                                >
                                                    {isSubmitting
                                                        ? 'Đang xử lý...'
                                                        : quoteLoading || !quote
                                                          ? 'Đang tính báo giá...'
                                                          : `Thanh toán VNPAY (${formatVndAmount(totalVnd)})`}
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
                                    {quoteLoading && !quote ? (
                                        <div className="py-4 text-center text-muted">
                                            Đang tải báo giá từ máy chủ...
                                        </div>
                                    ) : (
                                        <>
                                            {items.map((item) => (
                                                <div
                                                    className="shipping-cart-item"
                                                    key={item.productId}
                                                >
                                                    <div className="thumb">
                                                        <img
                                                            src={resolveBackendThumbnailUrl(item)}
                                                            alt={item.productName}
                                                            width={64}
                                                            height={64}
                                                            loading="lazy"
                                                            decoding="async"
                                                            onError={handleProductImageError}
                                                        />
                                                        <span className="quantity">
                                                            {item.quantity}
                                                        </span>
                                                    </div>
                                                    <div className="content">
                                                        <h4 className="title">
                                                            {item.productName}
                                                        </h4>
                                                        <span className="info">
                                                            {formatUsdPrice(item.unitPriceUsd)} ×{' '}
                                                            {item.quantity}
                                                        </span>
                                                        <span className="price">
                                                            {formatVndAmount(item.lineAmountVnd)}
                                                        </span>
                                                    </div>
                                                </div>
                                            ))}

                                            <div className="shipping-subtotal">
                                                <p>
                                                    <span>
                                                        Tạm tính ({formatUsdPrice(subtotalUsd)})
                                                    </span>
                                                    <span>
                                                        <strong>
                                                            {formatVndAmount(subtotalVnd)}
                                                        </strong>
                                                    </span>
                                                </p>
                                                <p>
                                                    <span>Phí giao hàng ({country})</span>
                                                    <span>
                                                        <strong>
                                                            {shippingFeeVnd === 0
                                                                ? 'Miễn phí (0 VND)'
                                                                : formatVndAmount(shippingFeeVnd)}
                                                        </strong>
                                                    </span>
                                                </p>
                                                <p>
                                                    <span>Tỷ giá thanh toán VNPay</span>
                                                    <span>
                                                        1 USD ={' '}
                                                        {exchangeRate.toLocaleString('vi-VN')} VND
                                                    </span>
                                                </p>
                                            </div>

                                            <div className="shipping-total">
                                                <div>
                                                    <p className="total mb-0">Tổng thanh toán</p>
                                                    <small className="text-muted">
                                                        Đã gồm phí giao hàng (
                                                        {formatUsdPrice(totalUsd)} USD)
                                                    </small>
                                                </div>
                                                <p className="price mb-0">
                                                    {formatVndAmount(totalVnd)}
                                                </p>
                                            </div>
                                        </>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
