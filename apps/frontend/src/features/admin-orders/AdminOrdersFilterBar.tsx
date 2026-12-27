'use client';

import React from 'react';
import { OrderStatus, PaymentStatus } from '@webshop/contracts';

export function AdminOrdersFilterBar({
    orderStatusFilter,
    paymentStatusFilter,
    searchText,
    onOrderStatusChange,
    onPaymentStatusChange,
    onSearchTextChange,
    onSearchSubmit,
}: {
    orderStatusFilter: OrderStatus | '';
    paymentStatusFilter: PaymentStatus | '';
    searchText: string;
    onOrderStatusChange: (next: OrderStatus | '') => void;
    onPaymentStatusChange: (next: PaymentStatus | '') => void;
    onSearchTextChange: (next: string) => void;
    onSearchSubmit: () => void;
}) {
    return (
        <search>
            <form
                method="GET"
                action="/admin/orders"
                className="d-flex flex-wrap justify-content-between align-items-end mb-3"
                onSubmit={(e) => {
                    e.preventDefault();
                    onSearchSubmit();
                }}
            >
                <div className="d-flex flex-wrap">
                    <div className="mr-2 mb-2">
                        <label
                            htmlFor="filter-order-status"
                            className="small text-muted d-block mb-1"
                        >
                            Trạng thái đơn
                        </label>
                        <select
                            id="filter-order-status"
                            name="orderStatus"
                            className="custom-select custom-select-sm"
                            value={orderStatusFilter}
                            onChange={(e) =>
                                onOrderStatusChange(e.target.value as OrderStatus | '')
                            }
                        >
                            <option value="">Tất cả trạng thái</option>
                            {Object.values(OrderStatus).map((st) => (
                                <option key={st} value={st}>
                                    {st}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="mr-2 mb-2">
                        <label
                            htmlFor="filter-payment-status"
                            className="small text-muted d-block mb-1"
                        >
                            Thanh toán
                        </label>
                        <select
                            id="filter-payment-status"
                            name="paymentStatus"
                            className="custom-select custom-select-sm"
                            value={paymentStatusFilter}
                            onChange={(e) =>
                                onPaymentStatusChange(e.target.value as PaymentStatus | '')
                            }
                        >
                            <option value="">Tất cả thanh toán</option>
                            {Object.values(PaymentStatus).map((ps) => (
                                <option key={ps} value={ps}>
                                    {ps}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="mb-2" style={{ minWidth: 260 }}>
                    <label htmlFor="search-orders-input" className="small text-muted d-block mb-1">
                        Tìm mã đơn / khách hàng
                    </label>
                    <input
                        id="search-orders-input"
                        name="q"
                        type="search"
                        className="form-control form-control-sm"
                        placeholder="Mã đơn, tên khách, email..."
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={searchText}
                        onChange={(e) => onSearchTextChange(e.target.value)}
                    />
                </div>
            </form>
        </search>
    );
}
