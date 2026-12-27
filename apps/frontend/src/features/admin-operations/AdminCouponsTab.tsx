'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CouponDiscountType, CouponDto, CreateCouponPayload } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { ApiClientError } from '../../lib/api-client';
import { adminApi } from '../../services/admin.service';
import { useToastStore } from '../../stores/toast.store';

interface CouponFormState {
    id: string | null;
    code: string;
    description: string;
    discountType: CouponDiscountType;
    discountValue: string;
    minOrderUsd: string;
    maxDiscountUsd: string;
    usageLimit: string;
    expiresAt: string;
    isActive: boolean;
}

const EMPTY_FORM: CouponFormState = {
    id: null,
    code: '',
    description: '',
    discountType: CouponDiscountType.PERCENT,
    discountValue: '10',
    minOrderUsd: '0',
    maxDiscountUsd: '',
    usageLimit: '',
    expiresAt: '',
    isActive: true,
};

export function AdminCouponsTab({ isAdmin }: { isAdmin: boolean }) {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);

    const { data: coupons = [], isLoading } = useQuery({
        queryKey: QUERY_KEYS.adminCoupons,
        queryFn: () => adminApi.getCoupons(),
    });

    const saveMutation = useMutation({
        mutationFn: async (state: CouponFormState) => {
            const payload: CreateCouponPayload = {
                code: state.code.trim().toUpperCase(),
                description: state.description.trim(),
                discountType: state.discountType,
                discountValue: Number(state.discountValue),
                minOrderUsd: Number(state.minOrderUsd || 0),
                maxDiscountUsd: state.maxDiscountUsd.trim() ? Number(state.maxDiscountUsd) : null,
                usageLimit: state.usageLimit.trim() ? Number(state.usageLimit) : null,
                expiresAt: state.expiresAt.trim()
                    ? new Date(`${state.expiresAt}T23:59:59.000Z`).toISOString()
                    : null,
                isActive: state.isActive,
            };
            if (state.id) {
                return adminApi.updateCoupon(state.id, payload);
            }
            return adminApi.createCoupon(payload);
        },
        onSuccess: (saved) => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminCoupons });
            showToast(
                'success',
                form.id ? `Đã cập nhật mã ${saved.code}` : `Đã tạo mã giảm giá ${saved.code}`,
            );
            setForm(EMPTY_FORM);
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Không thể lưu mã giảm giá.',
            );
        },
    });

    const toggleMutation = useMutation({
        mutationFn: (c: CouponDto) => adminApi.updateCoupon(c.id, { isActive: !c.isActive }),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminCoupons });
            showToast('success', 'Đã cập nhật trạng thái mã giảm giá.');
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id: string) => adminApi.deleteCoupon(id),
        onSuccess: () => {
            void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminCoupons });
            showToast('success', 'Đã xóa mã giảm giá.');
        },
    });

    const startEdit = (c: CouponDto) => {
        setForm({
            id: c.id,
            code: c.code,
            description: c.description,
            discountType: c.discountType,
            discountValue: c.discountValue,
            minOrderUsd: c.minOrderUsd,
            maxDiscountUsd: c.maxDiscountUsd ?? '',
            usageLimit: c.usageLimit !== null ? String(c.usageLimit) : '',
            expiresAt: c.expiresAt ? c.expiresAt.slice(0, 10) : '',
            isActive: c.isActive,
        });
    };

    return (
        <div>
            {isAdmin && (
                <form
                    className="border rounded p-3 mb-4 bg-light"
                    onSubmit={(e) => {
                        e.preventDefault();
                        saveMutation.mutate(form);
                    }}
                >
                    <h6 className="mb-3 font-weight-bold">
                        {form.id ? `Chỉnh sửa mã ${form.code}` : 'Tạo mã giảm giá (Voucher) mới'}
                    </h6>
                    <div className="form-row">
                        <div className="form-group col-md-3">
                            <label className="small mb-1" htmlFor="coupon-code">
                                Mã code *
                            </label>
                            <input
                                id="coupon-code"
                                type="text"
                                className="form-control form-control-sm text-uppercase"
                                placeholder="VD: WELCOME10"
                                required
                                value={form.code}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))
                                }
                            />
                        </div>
                        <div className="form-group col-md-3">
                            <label className="small mb-1" htmlFor="coupon-type">
                                Loại giảm *
                            </label>
                            <select
                                id="coupon-type"
                                className="form-control form-control-sm"
                                value={form.discountType}
                                onChange={(e) =>
                                    setForm((p) => ({
                                        ...p,
                                        discountType: e.target.value as CouponDiscountType,
                                    }))
                                }
                            >
                                <option value={CouponDiscountType.PERCENT}>Phần trăm (%)</option>
                                <option value={CouponDiscountType.FIXED_USD}>
                                    Số tiền cố định (USD)
                                </option>
                            </select>
                        </div>
                        <div className="form-group col-md-2">
                            <label className="small mb-1" htmlFor="coupon-val">
                                Giá trị giảm *
                            </label>
                            <input
                                id="coupon-val"
                                type="number"
                                step="0.01"
                                min="0.01"
                                className="form-control form-control-sm"
                                required
                                value={form.discountValue}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, discountValue: e.target.value }))
                                }
                            />
                        </div>
                        <div className="form-group col-md-2">
                            <label className="small mb-1" htmlFor="coupon-min">
                                Đơn tối thiểu ($)
                            </label>
                            <input
                                id="coupon-min"
                                type="number"
                                step="0.01"
                                min="0"
                                className="form-control form-control-sm"
                                value={form.minOrderUsd}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, minOrderUsd: e.target.value }))
                                }
                            />
                        </div>
                        <div className="form-group col-md-2">
                            <label className="small mb-1" htmlFor="coupon-cap">
                                Giảm tối đa ($)
                            </label>
                            <input
                                id="coupon-cap"
                                type="number"
                                step="0.01"
                                min="0.01"
                                className="form-control form-control-sm"
                                placeholder="Không giới hạn"
                                value={form.maxDiscountUsd}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, maxDiscountUsd: e.target.value }))
                                }
                            />
                        </div>
                    </div>

                    <div className="form-row align-items-end">
                        <div className="form-group col-md-5 mb-2">
                            <label className="small mb-1" htmlFor="coupon-desc">
                                Mô tả ngắn
                            </label>
                            <input
                                id="coupon-desc"
                                type="text"
                                className="form-control form-control-sm"
                                placeholder="VD: Giảm 10% cho đơn đầu tiên"
                                value={form.description}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, description: e.target.value }))
                                }
                            />
                        </div>
                        <div className="form-group col-md-2 mb-2">
                            <label className="small mb-1" htmlFor="coupon-limit">
                                Giới hạn lượt
                            </label>
                            <input
                                id="coupon-limit"
                                type="number"
                                min="1"
                                className="form-control form-control-sm"
                                placeholder="Không giới hạn"
                                value={form.usageLimit}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, usageLimit: e.target.value }))
                                }
                            />
                        </div>
                        <div className="form-group col-md-3 mb-2">
                            <label className="small mb-1" htmlFor="coupon-exp">
                                Hạn sử dụng
                            </label>
                            <input
                                id="coupon-exp"
                                type="date"
                                className="form-control form-control-sm"
                                value={form.expiresAt}
                                onChange={(e) =>
                                    setForm((p) => ({ ...p, expiresAt: e.target.value }))
                                }
                            />
                        </div>
                        <div className="form-group col-md-2 mb-2 d-flex gap-1">
                            <button
                                type="submit"
                                className="btn btn-dark btn-sm flex-grow-1"
                                disabled={saveMutation.isPending}
                            >
                                {saveMutation.isPending
                                    ? 'Đang lưu...'
                                    : form.id
                                      ? 'Cập nhật'
                                      : 'Tạo mã'}
                            </button>
                            {form.id && (
                                <button
                                    type="button"
                                    className="btn btn-outline-secondary btn-sm ml-1"
                                    onClick={() => setForm(EMPTY_FORM)}
                                >
                                    Hủy
                                </button>
                            )}
                        </div>
                    </div>
                </form>
            )}

            <div className="table-responsive">
                <table className="table table-bordered table-hover table-sm">
                    <thead className="thead-light">
                        <tr>
                            <th>Mã giảm giá</th>
                            <th>Mức giảm</th>
                            <th>Đơn tối thiểu</th>
                            <th>Lượt dùng</th>
                            <th>Hạn dùng</th>
                            <th>Trạng thái</th>
                            {isAdmin && <th style={{ width: '190px' }}>Thao tác</th>}
                        </tr>
                    </thead>
                    <tbody>
                        {isLoading ? (
                            <tr>
                                <td colSpan={isAdmin ? 7 : 6} className="text-center py-4">
                                    Đang tải danh sách mã giảm giá...
                                </td>
                            </tr>
                        ) : coupons.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={isAdmin ? 7 : 6}
                                    className="text-center py-4 text-muted"
                                >
                                    Chưa có mã giảm giá nào.
                                </td>
                            </tr>
                        ) : (
                            coupons.map((c) => (
                                <tr key={c.id}>
                                    <td>
                                        <strong>{c.code}</strong>
                                        {c.description && (
                                            <div className="small text-muted">{c.description}</div>
                                        )}
                                    </td>
                                    <td>
                                        {c.discountType === CouponDiscountType.PERCENT
                                            ? `${c.discountValueNumber}%`
                                            : formatUsdPrice(c.discountValue)}
                                        {c.maxDiscountUsd && (
                                            <div className="small text-muted">
                                                Tối đa {formatUsdPrice(c.maxDiscountUsd)}
                                            </div>
                                        )}
                                    </td>
                                    <td>{formatUsdPrice(c.minOrderUsd)}</td>
                                    <td>
                                        {c.usedCount} / {c.usageLimit ?? '∞'}
                                    </td>
                                    <td>
                                        {c.expiresAt ? c.expiresAt.slice(0, 10) : 'Không giới hạn'}
                                    </td>
                                    <td>
                                        <span
                                            className={`badge ${c.isActive ? 'badge-success' : 'badge-secondary'}`}
                                        >
                                            {c.isActive ? 'Đang bật' : 'Tạm tắt'}
                                        </span>
                                    </td>
                                    {isAdmin && (
                                        <td>
                                            <button
                                                type="button"
                                                className="btn btn-outline-primary btn-sm mr-1"
                                                onClick={() => startEdit(c)}
                                            >
                                                Sửa
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-outline-secondary btn-sm mr-1"
                                                disabled={toggleMutation.isPending}
                                                onClick={() => toggleMutation.mutate(c)}
                                            >
                                                {c.isActive ? 'Tắt' : 'Bật'}
                                            </button>
                                            <button
                                                type="button"
                                                className="btn btn-outline-danger btn-sm"
                                                disabled={deleteMutation.isPending}
                                                onClick={() => deleteMutation.mutate(c.id)}
                                            >
                                                Xóa
                                            </button>
                                        </td>
                                    )}
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
