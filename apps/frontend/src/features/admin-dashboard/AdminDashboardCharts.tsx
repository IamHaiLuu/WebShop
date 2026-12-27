'use client';

import React from 'react';
import {
    Area,
    Bar,
    BarChart,
    CartesianGrid,
    ComposedChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { DashboardSummaryDto } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { ORDER_STATUS_META, PAYMENT_STATUS_BADGE } from '../admin-orders/order-admin-meta';

export function AdminDashboardCharts({
    summary,
    isLoading,
}: {
    summary: DashboardSummaryDto | undefined;
    isLoading: boolean;
}) {
    const chartData = (summary?.revenueByDay ?? []).map((item) => ({
        ...item,
        shortDate: item.date.slice(5),
    }));

    const orderStatusData = (summary?.orderStatusBreakdown ?? []).map((row) => ({
        status: row.status,
        count: row.count,
    }));

    return (
        <div className="row">
            <div className="col-xl-8">
                <div className="card">
                    <div className="card-body">
                        <div className="d-flex flex-wrap justify-content-between align-items-center mb-3">
                            <div>
                                <h5 className="header-title mt-0 mb-1">
                                    Biểu đồ Doanh thu &amp; Đơn hàng ({summary?.periodDays ?? 7}{' '}
                                    ngày gần nhất)
                                </h5>
                                <p className="text-muted font-12 mb-0">
                                    Doanh thu kỳ này:{' '}
                                    <strong className="text-primary">
                                        {summary?.periodRevenueFormatted ?? '$0.00'}
                                    </strong>{' '}
                                    ({summary?.periodPaidOrderCount ?? 0} đơn PAID) · Tổng đã hoàn
                                    tiền:{' '}
                                    <strong className="text-danger">
                                        {summary?.refundedAmountFormatted ?? '$0.00'}
                                    </strong>{' '}
                                    ({summary?.refundedOrderCount ?? 0} đơn)
                                </p>
                            </div>
                        </div>

                        {isLoading ? (
                            <div className="py-5 text-center text-muted">
                                Đang tải dữ liệu biểu đồ...
                            </div>
                        ) : chartData.length === 0 ? (
                            <div className="py-5 text-center text-muted">
                                Chưa có dữ liệu doanh thu trong giai đoạn này.
                            </div>
                        ) : (
                            <div style={{ width: '100%', height: 260 }}>
                                <ResponsiveContainer width="100%" height="100%">
                                    <ComposedChart data={chartData}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="#eee" />
                                        <XAxis dataKey="shortDate" tick={{ fontSize: 11 }} />
                                        <YAxis
                                            yAxisId="left"
                                            tick={{ fontSize: 11 }}
                                            tickFormatter={(v) => `$${v}`}
                                        />
                                        <YAxis
                                            yAxisId="right"
                                            orientation="right"
                                            allowDecimals={false}
                                            tick={{ fontSize: 11 }}
                                        />
                                        <Tooltip
                                            formatter={(value, name) =>
                                                name === 'revenue'
                                                    ? [formatUsdPrice(Number(value)), 'Doanh thu']
                                                    : [String(value), 'Đơn PAID']
                                            }
                                            labelFormatter={(label) => `Ngày ${label}`}
                                        />
                                        <Area
                                            yAxisId="left"
                                            type="monotone"
                                            dataKey="revenue"
                                            name="revenue"
                                            stroke="#605daf"
                                            fill="rgba(96, 93, 175, 0.18)"
                                            strokeWidth={2}
                                        />
                                        <Bar
                                            yAxisId="right"
                                            dataKey="orders"
                                            name="orders"
                                            fill="#5dd099"
                                            barSize={14}
                                            radius={[3, 3, 0, 0]}
                                        />
                                    </ComposedChart>
                                </ResponsiveContainer>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="col-xl-4">
                <div className="card">
                    <div className="card-body">
                        <h5 className="header-title mt-0 mb-2">Phân bổ Trạng thái Đơn hàng</h5>
                        <div style={{ width: '100%', height: 155 }}>
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={orderStatusData} layout="vertical">
                                    <XAxis type="number" allowDecimals={false} hide />
                                    <YAxis
                                        type="category"
                                        dataKey="status"
                                        width={92}
                                        tick={{ fontSize: 11 }}
                                    />
                                    <Tooltip formatter={(val) => [`${val} đơn`, 'Số lượng']} />
                                    <Bar
                                        dataKey="count"
                                        fill="#605daf"
                                        barSize={14}
                                        radius={[0, 4, 4, 0]}
                                    />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>

                        <hr className="my-2" />
                        <div className="small text-muted mb-2 font-weight-bold">
                            Theo trạng thái thanh toán:
                        </div>
                        <div className="d-flex flex-wrap">
                            {(summary?.paymentStatusBreakdown ?? []).map((row) => (
                                <div key={row.status} className="mr-2 mb-2">
                                    <span className={PAYMENT_STATUS_BADGE[row.status]}>
                                        {row.status}: {row.count}
                                    </span>{' '}
                                    <span className="font-12 text-muted">
                                        ({formatUsdPrice(row.amountUsd)})
                                    </span>
                                </div>
                            ))}
                        </div>
                        <div className="d-flex flex-wrap mt-1">
                            {(summary?.orderStatusBreakdown ?? []).map((row) => (
                                <span
                                    key={row.status}
                                    className={`${ORDER_STATUS_META[row.status].badgeClass} mr-1 mb-1`}
                                >
                                    {row.status}: {row.count}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
