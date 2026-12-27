'use client';

import React from 'react';
import Link from 'next/link';
import { formatUsdPrice, formatVndAmount } from '@webshop/shared-utils';
import { handleProductImageError, resolveBackendThumbnailUrl } from '../../../../lib/media-url';
import { useSiteSettings } from '../../../../hooks/use-shop-queries';
import { useCheckoutController } from '../../../../features/checkout/useCheckoutController';

export default function CheckoutPage() {
    const { data: siteSettings } = useSiteSettings();
    const {
        session,
        sessionLoading,
        isAuthenticated,
        cartLoading,
        items,
        quote,
        address,
        country,
        postalCode,
        setAddress,
        setCountry,
        setPostalCode,
        isSubmitting,
        priceChangedNotice,
        todayFormatted,
        submitCheckout,
    } = useCheckoutController();

    if (sessionLoading || !isAuthenticated || !session?.user) {
        return <div className="container py-5 text-center">Đang kiểm tra phiên đăng nhập...</div>;
    }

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

                                    {siteSettings?.checkoutNotice && (
                                        <div className="alert alert-info mb-3" role="note">
                                            {siteSettings.checkoutNotice}
                                        </div>
                                    )}

                                    {priceChangedNotice && (
                                        <div className="alert alert-warning mb-3" role="status">
                                            <p className="mb-2">{priceChangedNotice}</p>
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-dark"
                                                disabled={isSubmitting}
                                                onClick={() => void submitCheckout(true)}
                                            >
                                                Xác nhận giá mới ({formatVndAmount(quote.totalVnd)})
                                                và tiếp tục thanh toán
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
                                                        : `Thanh toán VNPAY (${formatVndAmount(quote.totalVnd)})`}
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
                                    {quote.lineItemsVnd.map(({ item, lineAmountVnd }) => (
                                        <div className="shipping-cart-item" key={item.productId}>
                                            <div className="thumb">
                                                <img
                                                    src={resolveBackendThumbnailUrl(item.product)}
                                                    alt={item.product.name}
                                                    width={64}
                                                    height={64}
                                                    loading="lazy"
                                                    decoding="async"
                                                    onError={handleProductImageError}
                                                />
                                                <span className="quantity">{item.quantity}</span>
                                            </div>
                                            <div className="content">
                                                <h4 className="title">{item.product.name}</h4>
                                                <span className="info">
                                                    {formatUsdPrice(item.unitPrice)} ×{' '}
                                                    {item.quantity}
                                                </span>
                                                <span className="price">
                                                    {formatVndAmount(lineAmountVnd)}
                                                </span>
                                            </div>
                                        </div>
                                    ))}

                                    <div className="shipping-subtotal">
                                        <p>
                                            <span>
                                                Tạm tính ({formatUsdPrice(quote.subtotalUsd)})
                                            </span>
                                            <span>
                                                <strong>
                                                    {formatVndAmount(quote.subtotalVnd)}
                                                </strong>
                                            </span>
                                        </p>
                                        <p>
                                            <span>Phí giao hàng ({country})</span>
                                            <span>
                                                <strong>
                                                    {quote.shippingFeeVnd === 0
                                                        ? 'Miễn phí (0 VND)'
                                                        : formatVndAmount(quote.shippingFeeVnd)}
                                                </strong>
                                            </span>
                                        </p>
                                        <p>
                                            <span>Tỷ giá thanh toán VNPay</span>
                                            <span>
                                                1 USD ={' '}
                                                {quote.exchangeRateUsdToVnd.toLocaleString('vi-VN')}{' '}
                                                VND
                                            </span>
                                        </p>
                                    </div>

                                    <div className="shipping-total">
                                        <div>
                                            <p className="total mb-0">Tổng thanh toán</p>
                                            <small className="text-muted">
                                                Đã gồm phí giao hàng (
                                                {formatUsdPrice(quote.totalUsd)} USD)
                                            </small>
                                        </div>
                                        <p className="price mb-0">
                                            {formatVndAmount(quote.totalVnd)}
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
