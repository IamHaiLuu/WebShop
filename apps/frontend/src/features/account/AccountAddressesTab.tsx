'use client';

import React, { useState } from 'react';
import { UserAddressDto, UserDto } from '@webshop/contracts';
import { ListLoadErrorState } from '../../components/shared/ListLoadErrorState';
import { useAccountActions, useMyAddresses } from './useAccount';

interface AddressFormState {
    id: string | null;
    label: string;
    recipientName: string;
    phone: string;
    address: string;
    country: string;
    postalCode: string;
    isDefault: boolean;
}

const createEmptyAddress = (user: UserDto): AddressFormState => ({
    id: null,
    label: 'Nhà riêng',
    recipientName: user.fullname,
    phone: '',
    address: '',
    country: 'Vietnam',
    postalCode: '',
    isDefault: false,
});

export function AccountAddressesTab({ user }: { user: UserDto }) {
    const { data: addresses = [], isLoading, isError, error, refetch } = useMyAddresses(true);
    const { createAddressMutation, updateAddressMutation, deleteAddressMutation } =
        useAccountActions();

    const [form, setForm] = useState<AddressFormState>(() => createEmptyAddress(user));
    const [formError, setFormError] = useState<string | null>(null);

    const isSaving = createAddressMutation.isPending || updateAddressMutation.isPending;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setFormError(null);
        if (!form.recipientName.trim()) {
            setFormError('Vui lòng nhập tên người nhận.');
            return;
        }
        if (form.address.trim().length < 3) {
            setFormError('Vui lòng nhập địa chỉ giao hàng chi tiết (tối thiểu 3 ký tự).');
            return;
        }

        const payload = {
            label: form.label.trim() || 'Nhà riêng',
            recipientName: form.recipientName.trim(),
            phone: form.phone.trim(),
            address: form.address.trim(),
            country: form.country,
            postalCode: form.postalCode.trim(),
            isDefault: form.isDefault,
        };

        if (form.id) {
            await updateAddressMutation.mutateAsync({ addressId: form.id, payload });
        } else {
            await createAddressMutation.mutateAsync(payload);
        }
        setForm(createEmptyAddress(user));
    };

    const startEdit = (addr: UserAddressDto) => {
        setFormError(null);
        setForm({
            id: addr.id,
            label: addr.label,
            recipientName: addr.recipientName,
            phone: addr.phone,
            address: addr.address,
            country: addr.country,
            postalCode: addr.postalCode,
            isDefault: addr.isDefault,
        });
    };

    return (
        <div className="row g-4">
            <div className="col-lg-5">
                <div className="account-form-wrap">
                    <div className="login-form">
                        <div className="content mb-3">
                            <h4 className="title">
                                {form.id ? 'Chỉnh sửa địa chỉ' : 'Thêm địa chỉ mới'}
                            </h4>
                            <p>Địa chỉ mặc định sẽ tự động điền khi bạn tiến hành thanh toán.</p>
                        </div>

                        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
                            {formError && (
                                <div className="alert alert-warning p-2 mb-3" role="alert">
                                    <span className="text-danger">{formError}</span>
                                </div>
                            )}

                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="addr-label">
                                    Nhãn địa chỉ
                                </label>
                                <input
                                    id="addr-label"
                                    type="text"
                                    className="form-control"
                                    placeholder="VD: Nhà riêng, Văn phòng"
                                    value={form.label}
                                    onChange={(e) =>
                                        setForm((p) => ({ ...p, label: e.target.value }))
                                    }
                                />
                            </div>

                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="addr-recipient">
                                    Người nhận <span aria-hidden="true">*</span>
                                </label>
                                <input
                                    id="addr-recipient"
                                    type="text"
                                    className="form-control"
                                    autoComplete="name"
                                    required
                                    value={form.recipientName}
                                    onChange={(e) =>
                                        setForm((p) => ({ ...p, recipientName: e.target.value }))
                                    }
                                />
                            </div>

                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="addr-phone">
                                    Số điện thoại
                                </label>
                                <input
                                    id="addr-phone"
                                    type="tel"
                                    className="form-control"
                                    autoComplete="tel"
                                    placeholder="09xx xxx xxx"
                                    value={form.phone}
                                    onChange={(e) =>
                                        setForm((p) => ({ ...p, phone: e.target.value }))
                                    }
                                />
                            </div>

                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="addr-street">
                                    Địa chỉ chi tiết <span aria-hidden="true">*</span>
                                </label>
                                <textarea
                                    id="addr-street"
                                    rows={2}
                                    className="form-control"
                                    autoComplete="street-address"
                                    placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành..."
                                    required
                                    value={form.address}
                                    onChange={(e) =>
                                        setForm((p) => ({ ...p, address: e.target.value }))
                                    }
                                />
                            </div>

                            <div className="row">
                                <div className="col-sm-7 mb-3">
                                    <label className="form-label" htmlFor="addr-country">
                                        Quốc gia / Khu vực
                                    </label>
                                    <select
                                        id="addr-country"
                                        className="form-select form-control"
                                        autoComplete="country-name"
                                        value={form.country}
                                        onChange={(e) =>
                                            setForm((p) => ({ ...p, country: e.target.value }))
                                        }
                                    >
                                        <option value="Vietnam">Vietnam</option>
                                        <option value="Singapore">Singapore</option>
                                        <option value="United States">United States</option>
                                    </select>
                                </div>
                                <div className="col-sm-5 mb-3">
                                    <label className="form-label" htmlFor="addr-postal">
                                        Mã bưu chính
                                    </label>
                                    <input
                                        id="addr-postal"
                                        type="text"
                                        className="form-control"
                                        autoComplete="postal-code"
                                        placeholder="100000"
                                        value={form.postalCode}
                                        onChange={(e) =>
                                            setForm((p) => ({ ...p, postalCode: e.target.value }))
                                        }
                                    />
                                </div>
                            </div>

                            <div className="form-check mb-3">
                                <input
                                    id="addr-default"
                                    type="checkbox"
                                    className="form-check-input"
                                    checked={form.isDefault}
                                    onChange={(e) =>
                                        setForm((p) => ({ ...p, isDefault: e.target.checked }))
                                    }
                                />
                                <label className="form-check-label" htmlFor="addr-default">
                                    Đặt làm địa chỉ giao hàng mặc định
                                </label>
                            </div>

                            <div className="login-form-group flex-wrap gap-2">
                                <button type="submit" className="btn-sign" disabled={isSaving}>
                                    {isSaving
                                        ? 'Đang lưu...'
                                        : form.id
                                          ? 'Cập nhật địa chỉ'
                                          : 'Thêm vào sổ địa chỉ'}
                                </button>
                                {form.id && (
                                    <button
                                        type="button"
                                        className="btn btn-outline-secondary rounded-0"
                                        onClick={() => setForm(createEmptyAddress(user))}
                                    >
                                        Hủy sửa
                                    </button>
                                )}
                            </div>
                        </form>
                    </div>
                </div>
            </div>

            <div className="col-lg-7">
                <div className="account-form-wrap">
                    <div className="login-form">
                        <div className="content mb-3">
                            <h4 className="title">Sổ địa chỉ đã lưu ({addresses.length}/10)</h4>
                        </div>

                        {isLoading ? (
                            <div className="py-4 text-center text-muted">
                                Đang tải sổ địa chỉ...
                            </div>
                        ) : isError ? (
                            <ListLoadErrorState
                                title="Không thể tải sổ địa chỉ"
                                error={error}
                                fallbackMessage="Đã xảy ra lỗi khi tải danh sách địa chỉ đã lưu."
                                onRetry={() => void refetch()}
                            />
                        ) : addresses.length === 0 ? (
                            <div className="text-center py-4 text-muted">
                                Bạn chưa lưu địa chỉ giao hàng nào. Hãy thêm địa chỉ bên cạnh để
                                thanh toán nhanh hơn!
                            </div>
                        ) : (
                            <div className="d-flex flex-column gap-3">
                                {addresses.map((addr) => (
                                    <div
                                        key={addr.id}
                                        className={`border rounded p-3 ${addr.isDefault ? 'border-danger bg-light' : ''}`}
                                    >
                                        <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-1">
                                            <div>
                                                <strong>{addr.label}</strong>
                                                {addr.isDefault && (
                                                    <span className="badge bg-danger ms-2">
                                                        Mặc định
                                                    </span>
                                                )}
                                            </div>
                                            <div className="d-flex flex-wrap gap-1">
                                                {!addr.isDefault && (
                                                    <button
                                                        type="button"
                                                        className="btn btn-sm btn-outline-success"
                                                        disabled={updateAddressMutation.isPending}
                                                        onClick={() =>
                                                            updateAddressMutation.mutate({
                                                                addressId: addr.id,
                                                                payload: { isDefault: true },
                                                            })
                                                        }
                                                    >
                                                        Đặt mặc định
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-secondary"
                                                    onClick={() => startEdit(addr)}
                                                >
                                                    Sửa
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn btn-sm btn-outline-danger"
                                                    disabled={deleteAddressMutation.isPending}
                                                    onClick={() =>
                                                        deleteAddressMutation.mutate(addr.id)
                                                    }
                                                >
                                                    Xóa
                                                </button>
                                            </div>
                                        </div>
                                        <div className="small">
                                            <div>
                                                <strong>{addr.recipientName}</strong>
                                                {addr.phone ? ` · ${addr.phone}` : ''}
                                            </div>
                                            <div className="text-muted">
                                                {addr.address}
                                                {addr.country ? `, ${addr.country}` : ''}
                                                {addr.postalCode ? ` (${addr.postalCode})` : ''}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
