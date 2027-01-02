'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RoleCode, SiteSettingsDto } from '@webshop/contracts';
import { formatVndAmount } from '@webshop/shared-utils';
import { adminApi } from '../../../../services/admin.service';
import { catalogApi } from '../../../../services/catalog.service';
import { QUERY_KEYS, useAuthSession } from '../../../../hooks/use-shop-queries';
import { useToastStore } from '../../../../stores/toast.store';
import { ApiClientError } from '../../../../lib/api-client';
import { withBasePath } from '../../../../lib/base-path';
import { SettingsHeroSlidesEditor } from '../../../../features/admin-settings/SettingsHeroSlidesEditor';
import { SettingsCmsPagesEditor } from '../../../../features/admin-settings/SettingsCmsPagesEditor';

type SettingsTab = 'brand' | 'banners' | 'cms' | 'commerce';

export default function AdminSettingsPage() {
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const isAdmin = Boolean(session?.user?.roles.includes(RoleCode.ADMIN));

    const [activeTab, setActiveTab] = useState<SettingsTab>('brand');
    const [form, setForm] = useState<SiteSettingsDto | null>(null);
    const [uploadingLogo, setUploadingLogo] = useState(false);
    const resetDialogRef = useRef<HTMLDialogElement>(null);
    const resetDialogTitleId = useId();

    const { data: serverSettings, isLoading } = useQuery({
        queryKey: QUERY_KEYS.adminSiteSettings,
        queryFn: () => adminApi.getSiteSettings(),
    });

    useEffect(() => {
        if (serverSettings) {
            setForm(serverSettings);
        }
    }, [serverSettings]);

    const patchForm = (patch: Partial<SiteSettingsDto>) => {
        setForm((prev) => (prev ? { ...prev, ...patch } : prev));
    };

    const syncAfterChange = (updated: SiteSettingsDto) => {
        setForm(updated);
        queryClient.setQueryData(QUERY_KEYS.adminSiteSettings, updated);
        queryClient.setQueryData(QUERY_KEYS.siteSettings, updated);
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.session });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminInventorySummary });
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.adminAuditLogs });
    };

    const saveMutation = useMutation({
        mutationFn: () => {
            if (!form) throw new Error('Chưa tải xong cấu hình.');
            const { updatedAt: _u, ...payload } = form;
            return adminApi.updateSiteSettings(payload);
        },
        onSuccess: (updated) => {
            syncAfterChange(updated);
            showToast(
                'success',
                'Đã lưu cấu hình ứng dụng thành công! Mọi thay đổi có hiệu lực ngay trên Storefront và Checkout.',
            );
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError
                    ? err.message
                    : err instanceof Error
                      ? err.message
                      : 'Lưu cấu hình thất bại.',
            );
        },
    });

    const resetMutation = useMutation({
        mutationFn: () => adminApi.resetSiteSettings(),
        onSuccess: (updated) => {
            syncAfterChange(updated);
            resetDialogRef.current?.close();
            showToast('success', 'Đã khôi phục toàn bộ cấu hình về mặc định chuẩn Julie.');
        },
        onError: (err: unknown) => {
            showToast(
                'error',
                err instanceof ApiClientError ? err.message : 'Khôi phục mặc định thất bại.',
            );
        },
    });

    const handleLogoUpload = async (file: File) => {
        if (!file.type.startsWith('image/')) {
            showToast('warning', 'Vui lòng chọn file hình ảnh hợp lệ.');
            return;
        }
        setUploadingLogo(true);
        try {
            const uploaded = await catalogApi.uploadMedia(file, 'CATEGORY');
            patchForm({ logoUrl: uploaded.variants?.detail || uploaded.url });
            showToast('success', 'Đã tải logo mới lên Garage.');
        } catch {
            showToast('error', 'Tải logo thất bại.');
        } finally {
            setUploadingLogo(false);
        }
    };

    const sampleOrderVnd = form
        ? Math.round(
              (100 + Number(form.internationalShippingFeeUsd || '0')) *
                  Number(form.exchangeRateUsdToVnd || 25000),
          )
        : 0;

    return (
        <div className="page-content-wrapper">
            <style>{`
                dialog.admin-confirm-dialog {
                    border: 0;
                    border-radius: 6px;
                    padding: 0;
                    max-width: 500px;
                    width: calc(100% - 32px);
                    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
                }
                dialog.admin-confirm-dialog:modal {
                    overscroll-behavior: contain;
                }
                dialog.admin-confirm-dialog::backdrop {
                    overflow: hidden;
                    overscroll-behavior: contain;
                    background: rgba(0, 0, 0, 0.45);
                }
            `}</style>

            <dialog
                ref={resetDialogRef}
                className="admin-confirm-dialog"
                aria-labelledby={resetDialogTitleId}
            >
                <div className="p-4">
                    <h1 id={resetDialogTitleId} className="h5 text-danger mb-2">
                        Khôi phục toàn bộ cấu hình về mặc định?
                    </h1>
                    <p className="small text-muted mb-3">
                        Thao tác này sẽ đưa thông tin cửa hàng, banner trang chủ, nội dung About /
                        Contact, phí vận chuyển và tỷ giá về thiết lập chuẩn ban đầu của hệ thống.
                    </p>
                    <div className="d-flex justify-content-end">
                        <button
                            type="button"
                            className="btn btn-sm btn-secondary mr-2"
                            autoFocus
                            onClick={() => resetDialogRef.current?.close()}
                        >
                            Hủy
                        </button>
                        <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={resetMutation.isPending}
                            onClick={() => resetMutation.mutate()}
                        >
                            {resetMutation.isPending ? 'Đang khôi phục...' : 'Xác nhận khôi phục'}
                        </button>
                    </div>
                </div>
            </dialog>

            <div className="container-fluid">
                <div className="row">
                    <div className="col-sm-12">
                        <div className="page-title-box">
                            <div className="btn-group float-right">
                                <ol className="breadcrumb hide-phone p-0 m-0">
                                    <li className="breadcrumb-item">
                                        <a href={withBasePath('/admin')}>Julie</a>
                                    </li>
                                    <li className="breadcrumb-item active">App Settings</li>
                                </ol>
                            </div>
                            <h4 className="page-title">
                                App Settings &amp; No-Code Storefront CMS
                            </h4>
                        </div>
                    </div>
                </div>

                {!isAdmin && (
                    <div className="alert alert-warning mb-3">
                        Chế độ chỉ xem: Chỉ tài khoản quyền <strong>ADMIN</strong> mới được thay đổi
                        cấu hình ứng dụng, banner và chính sách vận hành không cần sửa code.
                    </div>
                )}

                <nav>
                    <div className="nav nav-tabs" role="tablist">
                        <a
                            href="#brand"
                            className={`nav-link ${activeTab === 'brand' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'brand'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('brand');
                            }}
                        >
                            BRAND &amp; STORE
                        </a>
                        <a
                            href="#banners"
                            className={`nav-link ${activeTab === 'banners' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'banners'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('banners');
                            }}
                        >
                            HERO BANNERS ({form?.heroSlides.length ?? 0})
                        </a>
                        <a
                            href="#cms"
                            className={`nav-link ${activeTab === 'cms' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'cms'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('cms');
                            }}
                        >
                            ABOUT &amp; CONTACT
                        </a>
                        <a
                            href="#commerce"
                            className={`nav-link ${activeTab === 'commerce' ? 'active' : ''}`}
                            role="tab"
                            aria-selected={activeTab === 'commerce'}
                            onClick={(e) => {
                                e.preventDefault();
                                setActiveTab('commerce');
                            }}
                        >
                            COMMERCE &amp; RULES
                        </a>
                    </div>
                </nav>

                {isLoading || !form ? (
                    <div className="bg-white p-5 text-center text-muted">
                        Đang tải cấu hình ứng dụng...
                    </div>
                ) : (
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            if (isAdmin) saveMutation.mutate();
                        }}
                    >
                        <div className="tab-content bg-white p-3">
                            {activeTab === 'brand' && (
                                <div role="tabpanel">
                                    <div className="form-row">
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-store-name">Tên cửa hàng</label>
                                            <input
                                                id="set-store-name"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.storeName}
                                                onChange={(e) =>
                                                    patchForm({ storeName: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-5">
                                            <label htmlFor="set-site-title">
                                                Tiêu đề trình duyệt (Site Title)
                                            </label>
                                            <input
                                                id="set-site-title"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.siteTitle}
                                                onChange={(e) =>
                                                    patchForm({ siteTitle: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-3">
                                            <label htmlFor="set-accent">
                                                Màu chủ đạo (Mặc định #f76b6a)
                                            </label>
                                            <div className="input-group input-group-sm">
                                                <input
                                                    type="color"
                                                    aria-label="Chọn màu chủ đạo"
                                                    disabled={!isAdmin}
                                                    value={form.brandAccentColor}
                                                    onChange={(e) =>
                                                        patchForm({
                                                            brandAccentColor: e.target.value,
                                                        })
                                                    }
                                                    style={{ width: 42, padding: 2 }}
                                                    className="form-control"
                                                />
                                                <input
                                                    id="set-accent"
                                                    type="text"
                                                    className="form-control"
                                                    disabled={!isAdmin}
                                                    value={form.brandAccentColor}
                                                    onChange={(e) =>
                                                        patchForm({
                                                            brandAccentColor: e.target.value,
                                                        })
                                                    }
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="form-row align-items-end">
                                        <div className="form-group col-md-6">
                                            <label htmlFor="set-logo-url">Đường dẫn Logo</label>
                                            <input
                                                id="set-logo-url"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.logoUrl}
                                                onChange={(e) =>
                                                    patchForm({ logoUrl: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-logo-upload">
                                                Tải logo mới lên Garage
                                            </label>
                                            <input
                                                id="set-logo-upload"
                                                type="file"
                                                accept="image/*"
                                                className="form-control-file small"
                                                disabled={!isAdmin || uploadingLogo}
                                                onChange={(e) => {
                                                    const f = e.target.files?.[0];
                                                    if (f) void handleLogoUpload(f);
                                                }}
                                            />
                                        </div>
                                        <div className="form-group col-md-2 text-center">
                                            <img
                                                src={withBasePath(
                                                    form.logoUrl || '/assets/img/logo.png',
                                                )}
                                                alt="Logo preview"
                                                style={{ maxHeight: 38, objectFit: 'contain' }}
                                            />
                                        </div>
                                    </div>

                                    <div className="form-row">
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-hotline">Hotline</label>
                                            <input
                                                id="set-hotline"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.hotline}
                                                onChange={(e) =>
                                                    patchForm({ hotline: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-email">Email hỗ trợ</label>
                                            <input
                                                id="set-email"
                                                type="email"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.supportEmail}
                                                onChange={(e) =>
                                                    patchForm({ supportEmail: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-hours">Giờ làm việc</label>
                                            <input
                                                id="set-hours"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.workingHours}
                                                onChange={(e) =>
                                                    patchForm({ workingHours: e.target.value })
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="form-row">
                                        <div className="form-group col-md-7">
                                            <label htmlFor="set-address">
                                                Địa chỉ cửa hàng (Footer &amp; Hóa đơn)
                                            </label>
                                            <input
                                                id="set-address"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.storeAddress}
                                                onChange={(e) =>
                                                    patchForm({ storeAddress: e.target.value })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-5">
                                            <label htmlFor="set-copyright">
                                                Dòng bản quyền Footer
                                            </label>
                                            <input
                                                id="set-copyright"
                                                type="text"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.copyrightText}
                                                onChange={(e) =>
                                                    patchForm({ copyrightText: e.target.value })
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="card border mb-3">
                                        <div className="card-header bg-light py-2">
                                            <strong>
                                                Thanh thông báo khuyến mãi đầu trang (Announcement
                                                Bar)
                                            </strong>
                                        </div>
                                        <div className="card-body">
                                            <div className="custom-control custom-checkbox mb-2">
                                                <input
                                                    type="checkbox"
                                                    className="custom-control-input"
                                                    id="set-ann-enabled"
                                                    disabled={!isAdmin}
                                                    checked={form.announcementEnabled}
                                                    onChange={(e) =>
                                                        patchForm({
                                                            announcementEnabled: e.target.checked,
                                                        })
                                                    }
                                                />
                                                <label
                                                    className="custom-control-label"
                                                    htmlFor="set-ann-enabled"
                                                >
                                                    Bật hiển thị thanh thông báo phía trên Header
                                                    Storefront
                                                </label>
                                            </div>
                                            <div className="form-row">
                                                <div className="form-group col-md-8 mb-0">
                                                    <label htmlFor="set-ann-text">
                                                        Nội dung thông báo
                                                    </label>
                                                    <input
                                                        id="set-ann-text"
                                                        type="text"
                                                        className="form-control form-control-sm"
                                                        disabled={!isAdmin}
                                                        value={form.announcementText}
                                                        onChange={(e) =>
                                                            patchForm({
                                                                announcementText: e.target.value,
                                                            })
                                                        }
                                                    />
                                                </div>
                                                <div className="form-group col-md-4 mb-0">
                                                    <label htmlFor="set-ann-link">
                                                        Link khi bấm (tùy chọn)
                                                    </label>
                                                    <input
                                                        id="set-ann-link"
                                                        type="text"
                                                        className="form-control form-control-sm"
                                                        disabled={!isAdmin}
                                                        value={form.announcementLink}
                                                        onChange={(e) =>
                                                            patchForm({
                                                                announcementLink: e.target.value,
                                                            })
                                                        }
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="card border border-warning mb-0">
                                        <div className="card-header bg-light py-2">
                                            <strong className="text-danger">
                                                Chế độ thông báo bảo trì Storefront
                                            </strong>
                                        </div>
                                        <div className="card-body">
                                            <div className="custom-control custom-checkbox mb-2">
                                                <input
                                                    type="checkbox"
                                                    className="custom-control-input"
                                                    id="set-maint-enabled"
                                                    disabled={!isAdmin}
                                                    checked={form.maintenanceMode}
                                                    onChange={(e) =>
                                                        patchForm({
                                                            maintenanceMode: e.target.checked,
                                                        })
                                                    }
                                                />
                                                <label
                                                    className="custom-control-label"
                                                    htmlFor="set-maint-enabled"
                                                >
                                                    Hiển thị cảnh báo bảo trì nổi bật trên toàn
                                                    Storefront (Admin vẫn truy cập bình thường)
                                                </label>
                                            </div>
                                            <input
                                                type="text"
                                                aria-label="Nội dung thông báo bảo trì"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.maintenanceMessage}
                                                onChange={(e) =>
                                                    patchForm({
                                                        maintenanceMessage: e.target.value,
                                                    })
                                                }
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}

                            {activeTab === 'banners' && (
                                <div role="tabpanel">
                                    <SettingsHeroSlidesEditor
                                        slides={form.heroSlides}
                                        isAdmin={isAdmin}
                                        onChange={(nextSlides) =>
                                            patchForm({ heroSlides: nextSlides })
                                        }
                                    />
                                </div>
                            )}

                            {activeTab === 'cms' && (
                                <div role="tabpanel">
                                    <SettingsCmsPagesEditor
                                        form={form}
                                        isAdmin={isAdmin}
                                        onPatch={patchForm}
                                    />
                                </div>
                            )}

                            {activeTab === 'commerce' && (
                                <div role="tabpanel">
                                    <div className="alert alert-info small mb-3">
                                        Các thông số dưới đây áp dụng <strong>trực tiếp</strong> cho
                                        Checkout, tính phí vận chuyển, tỷ giá VNPay/Mock, thời gian
                                        giữ tồn kho và ngưỡng cảnh báo tồn kho trên toàn hệ thống —
                                        không cần sửa <code>.env</code> hay khởi động lại server.
                                    </div>
                                    <div className="form-row">
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-ship-vn">
                                                Phí giao hàng nội địa Việt Nam ($)
                                            </label>
                                            <input
                                                id="set-ship-vn"
                                                type="text"
                                                inputMode="decimal"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.domesticShippingFeeUsd}
                                                onChange={(e) =>
                                                    patchForm({
                                                        domesticShippingFeeUsd: e.target.value,
                                                    })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-ship-intl">
                                                Phí giao hàng quốc tế ($)
                                            </label>
                                            <input
                                                id="set-ship-intl"
                                                type="text"
                                                inputMode="decimal"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.internationalShippingFeeUsd}
                                                onChange={(e) =>
                                                    patchForm({
                                                        internationalShippingFeeUsd: e.target.value,
                                                    })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-fx-rate">
                                                Tỷ giá quy đổi USD → VND
                                            </label>
                                            <input
                                                id="set-fx-rate"
                                                type="number"
                                                min="1000"
                                                step="100"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.exchangeRateUsdToVnd}
                                                onChange={(e) =>
                                                    patchForm({
                                                        exchangeRateUsdToVnd: Number(
                                                            e.target.value,
                                                        ),
                                                    })
                                                }
                                            />
                                        </div>
                                    </div>

                                    <div className="form-row">
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-res-ttl">
                                                Thời gian giữ tồn kho đơn chưa TT (phút)
                                            </label>
                                            <input
                                                id="set-res-ttl"
                                                type="number"
                                                min="5"
                                                max="1440"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.orderReservationTtlMinutes}
                                                onChange={(e) =>
                                                    patchForm({
                                                        orderReservationTtlMinutes: Number(
                                                            e.target.value,
                                                        ),
                                                    })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <label htmlFor="set-low-stock">
                                                Ngưỡng cảnh báo sắp hết hàng (SKU &lt;= N)
                                            </label>
                                            <input
                                                id="set-low-stock"
                                                type="number"
                                                min="1"
                                                max="500"
                                                className="form-control form-control-sm"
                                                disabled={!isAdmin}
                                                value={form.lowStockThreshold}
                                                onChange={(e) =>
                                                    patchForm({
                                                        lowStockThreshold: Number(e.target.value),
                                                    })
                                                }
                                            />
                                        </div>
                                        <div className="form-group col-md-4">
                                            <div className="small text-muted mt-4">
                                                Ví dụ đơn $100 ship quốc tế:{' '}
                                                <strong className="text-primary">
                                                    {formatVndAmount(sampleOrderVnd)}
                                                </strong>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="form-group mb-0">
                                        <label htmlFor="set-checkout-notice">
                                            Thông báo hiển thị trên trang Checkout (để trống nếu ẩn)
                                        </label>
                                        <textarea
                                            id="set-checkout-notice"
                                            rows={2}
                                            className="form-control form-control-sm"
                                            placeholder="VD: Miễn phí giao hàng nội địa trong 2-4 ngày làm việc..."
                                            disabled={!isAdmin}
                                            value={form.checkoutNotice}
                                            onChange={(e) =>
                                                patchForm({ checkoutNotice: e.target.value })
                                            }
                                        />
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="card-header text-center">
                            <button
                                type="submit"
                                className="btn btn-success mr-2"
                                disabled={!isAdmin || saveMutation.isPending}
                            >
                                <i className="far fa-save mr-1"></i>
                                {saveMutation.isPending ? 'Đang lưu...' : 'Lưu cấu hình ứng dụng'}
                            </button>
                            <button
                                type="button"
                                className="btn btn-secondary mr-2"
                                disabled={!serverSettings}
                                onClick={() => serverSettings && setForm(serverSettings)}
                            >
                                <i className="fas fa-undo mr-1"></i> Hủy thay đổi chưa lưu
                            </button>
                            {isAdmin && (
                                <button
                                    type="button"
                                    className="btn btn-outline-danger"
                                    onClick={() => resetDialogRef.current?.showModal()}
                                >
                                    <i className="fas fa-history mr-1"></i> Khôi phục mặc định Julie
                                </button>
                            )}
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
}
