'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ResponsiveContainer, AreaChart, Area, Tooltip, XAxis } from 'recharts';
import { QUERY_KEYS } from '../../../hooks/use-shop-queries';
import { adminApi } from '../../../services/admin.service';

export default function AdminDashboardPage() {
    const { data: summary, isLoading } = useQuery({
        queryKey: QUERY_KEYS.dashboard,
        queryFn: () => adminApi.getDashboardSummary(),
    });

    const latestCustomer = summary?.latestCustomer ?? null;
    const activities = summary?.recentActivities ?? [];

    return (
        <div className="page-content-wrapper">
            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <a href="/admin">Julie</a>
                                    </li>
                                    <li className="breadcrumb-item active">Dashboard</li>
                                </ol>
                            </div>
                            <h4 className="page-title">Dashboard</h4>
                        </div>
                    </div>
                </div>

                {/* 4 Summary Cards matching static/admin/dashboard.html */}
                <div className="row">
                    <div className="col-lg-12">
                        <div className="row">
                            <div className="col-lg-3">
                                <div className="card">
                                    <div className="card-body">
                                        <div className="icon-contain">
                                            <div className="row">
                                                <div className="col-2 align-self-center">
                                                    <i className="fas fa-tasks text-gradient-success"></i>
                                                </div>
                                                <div className="col-10 text-right">
                                                    <h5 className="mt-0 mb-1">
                                                        {isLoading
                                                            ? '...'
                                                            : (summary?.productCount ?? 0)}
                                                    </h5>
                                                    <p className="mb-0 font-12 text-muted">
                                                        Products
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="col-lg-3">
                                <div className="card">
                                    <div className="card-body justify-content-center">
                                        <div className="icon-contain">
                                            <div className="row">
                                                <div className="col-2 align-self-center">
                                                    <i className="far fa-gem text-gradient-danger"></i>
                                                </div>
                                                <div className="col-10 text-right">
                                                    <h5 className="mt-0 mb-1">
                                                        {isLoading
                                                            ? '...'
                                                            : (summary?.categoryCount ?? 0)}
                                                    </h5>
                                                    <p className="mb-0 font-12 text-muted">
                                                        Categories
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="col-lg-3">
                                <div className="card">
                                    <div className="card-body">
                                        <div className="icon-contain">
                                            <div className="row">
                                                <div className="col-2 align-self-center">
                                                    <i className="fas fa-users text-gradient-warning"></i>
                                                </div>
                                                <div className="col-10 text-right">
                                                    <h5 className="mt-0 mb-1">
                                                        {isLoading
                                                            ? '...'
                                                            : (summary?.customerCount ?? 0)}
                                                    </h5>
                                                    <p className="mb-0 font-12 text-muted">
                                                        Customer
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="col-lg-3">
                                <div className="card">
                                    <div className="card-body">
                                        <div className="icon-contain">
                                            <div className="row">
                                                <div className="col-2 align-self-center">
                                                    <i className="fas fa-database text-gradient-primary"></i>
                                                </div>
                                                <div className="col-10 text-right">
                                                    <h5 className="mt-0 mb-1">
                                                        {isLoading
                                                            ? '...'
                                                            : (summary?.revenueFormatted ??
                                                              '$0.00')}
                                                    </h5>
                                                    <p className="mb-0 font-12 text-muted">
                                                        Revenue
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Bottom 3-Column Row matching static/admin/dashboard.html */}
                <div className="row">
                    <div className="col-xl-4">
                        <div className="card">
                            <div className="card-body">
                                <h5 className="header-title pb-3 mt-0">New Customer</h5>
                                <div className="table-responsive boxscroll">
                                    <div className="media">
                                        <img
                                            src={
                                                latestCustomer?.avatarUrl ||
                                                '/assetss/img/avatar.jpg'
                                            }
                                            alt={latestCustomer?.fullname || 'New customer'}
                                            className="thumb-md rounded-circle"
                                        />
                                        <div className="media-body ml-2">
                                            <p className="mb-0">
                                                {latestCustomer
                                                    ? latestCustomer.fullname
                                                    : 'No customer'}
                                            </p>
                                            <span className="font-12 text-muted">
                                                {latestCustomer ? latestCustomer.email : ''}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-xl-4 col-lg-6">
                        <div className="card">
                            <div className="card-body">
                                <h5 className="header-title mb-2 mt-0">Total Revenue</h5>
                                <h4 className="mb-2">
                                    {isLoading
                                        ? 'Loading...'
                                        : (summary?.revenueFormatted ?? '$0.00')}
                                </h4>
                                <p className="font-12 text-muted mb-2">
                                    Tính từ {summary?.paidOrderCount ?? 0} đơn hàng đã thanh toán
                                    (PAID)
                                </p>
                                {summary && summary.revenueByDay.length > 0 && (
                                    <div style={{ width: '100%', height: 90 }}>
                                        <ResponsiveContainer width="100%" height="100%">
                                            <AreaChart data={summary.revenueByDay}>
                                                <XAxis dataKey="date" hide />
                                                <Tooltip />
                                                <Area
                                                    type="monotone"
                                                    dataKey="revenue"
                                                    stroke="#605daf"
                                                    fill="rgba(96, 93, 175, 0.2)"
                                                />
                                            </AreaChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="card">
                            <div className="card-body">
                                <div className="d-sm-flex align-self-center">
                                    <img
                                        src="/assetss/img/code.svg"
                                        alt="System Status"
                                        height={100}
                                    />
                                    <div className="media-body ml-3">
                                        <h6>Code Confirmed</h6>
                                        <p className="text-muted font-13">
                                            Hệ thống tự host PostgreSQL + Redis + Garage Object
                                            Storage đang hoạt động ổn định.
                                        </p>
                                        <a href="/" className="btn btn-gradient-secondary">
                                            Storefront
                                        </a>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-xl-4 col-lg-6">
                        <div className="card timeline-card">
                            <div className="card-body p-0">
                                <div className="bg-gradient2 text-white text-center py-3 mb-4">
                                    <p className="mb-0 font-18">
                                        <i className="mdi mdi-clock-outline font-20"></i> This
                                        Week&apos;s Activity
                                    </p>
                                </div>
                            </div>
                            <div className="card-body boxscroll">
                                <div className="timeline">
                                    {activities.length === 0 ? (
                                        <div className="entry">
                                            <div className="title">
                                                <h6>Today</h6>
                                            </div>
                                            <div className="body">
                                                <p>Chưa có hoạt động quản trị mới.</p>
                                            </div>
                                        </div>
                                    ) : (
                                        activities.slice(0, 4).map((act) => (
                                            <div className="entry" key={act.id}>
                                                <div className="title">
                                                    <h6>{act.dateLabel}</h6>
                                                </div>
                                                <div className="body">
                                                    <p className="pb-1">{act.summary}</p>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
