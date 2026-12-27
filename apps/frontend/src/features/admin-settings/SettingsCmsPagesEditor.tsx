'use client';

import React from 'react';
import { SiteSettingsDto } from '@webshop/contracts';

export function SettingsCmsPagesEditor({
    form,
    isAdmin,
    onPatch,
}: {
    form: SiteSettingsDto;
    isAdmin: boolean;
    onPatch: (patch: Partial<SiteSettingsDto>) => void;
}) {
    const updateStat = (idx: number, field: 'value' | 'label', val: string) => {
        const next = form.aboutStats.map((st, i) => (i === idx ? { ...st, [field]: val } : st));
        onPatch({ aboutStats: next });
    };

    return (
        <div>
            <div className="card border mb-3">
                <div className="card-header bg-light py-2">
                    <strong>Nội dung trang Giới thiệu (/about)</strong>
                </div>
                <div className="card-body">
                    <div className="form-row">
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-about-title">Tiêu đề banner trang About</label>
                            <input
                                id="cms-about-title"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.aboutPageTitle}
                                onChange={(e) => onPatch({ aboutPageTitle: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-5">
                            <label htmlFor="cms-about-heading">Tiêu đề chính giới thiệu</label>
                            <input
                                id="cms-about-heading"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.aboutHeading}
                                onChange={(e) => onPatch({ aboutHeading: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-3">
                            <label htmlFor="cms-about-img">URL ảnh trang About</label>
                            <input
                                id="cms-about-img"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.aboutImageUrl}
                                onChange={(e) => onPatch({ aboutImageUrl: e.target.value })}
                            />
                        </div>
                    </div>

                    <div className="form-group">
                        <label htmlFor="cms-about-p1">Đoạn giới thiệu 1</label>
                        <textarea
                            id="cms-about-p1"
                            rows={2}
                            className="form-control form-control-sm"
                            disabled={!isAdmin}
                            value={form.aboutParagraph1}
                            onChange={(e) => onPatch({ aboutParagraph1: e.target.value })}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="cms-about-p2">Đoạn giới thiệu 2 (Sứ mệnh)</label>
                        <textarea
                            id="cms-about-p2"
                            rows={2}
                            className="form-control form-control-sm"
                            disabled={!isAdmin}
                            value={form.aboutParagraph2}
                            onChange={(e) => onPatch({ aboutParagraph2: e.target.value })}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="cms-about-p3">Đoạn giới thiệu 3 (Cam kết)</label>
                        <textarea
                            id="cms-about-p3"
                            rows={2}
                            className="form-control form-control-sm"
                            disabled={!isAdmin}
                            value={form.aboutParagraph3}
                            onChange={(e) => onPatch({ aboutParagraph3: e.target.value })}
                        />
                    </div>

                    <div className="small font-weight-bold text-muted mb-2">
                        4 chỉ số thành tựu hiển thị cuối trang About:
                    </div>
                    <div className="form-row">
                        {form.aboutStats.map((st, idx) => (
                            <div className="col-md-3 mb-2" key={idx}>
                                <div className="border rounded p-2">
                                    <input
                                        type="text"
                                        className="form-control form-control-sm mb-1"
                                        aria-label={`Chỉ số ${idx + 1}`}
                                        disabled={!isAdmin}
                                        value={st.value}
                                        onChange={(e) => updateStat(idx, 'value', e.target.value)}
                                    />
                                    <input
                                        type="text"
                                        className="form-control form-control-sm"
                                        aria-label={`Nhãn chỉ số ${idx + 1}`}
                                        disabled={!isAdmin}
                                        value={st.label}
                                        onChange={(e) => updateStat(idx, 'label', e.target.value)}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            <div className="card border mb-0">
                <div className="card-header bg-light py-2">
                    <strong>Nội dung trang Liên hệ (/contact)</strong>
                </div>
                <div className="card-body">
                    <div className="form-row">
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-contact-title">Tiêu đề banner trang Contact</label>
                            <input
                                id="cms-contact-title"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactPageTitle}
                                onChange={(e) => onPatch({ contactPageTitle: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-contact-direct">
                                Tiêu đề khối Liên hệ trực tiếp
                            </label>
                            <input
                                id="cms-contact-direct"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactDirectTitle}
                                onChange={(e) => onPatch({ contactDirectTitle: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-contact-form-h">Tiêu đề form gửi tin nhắn</label>
                            <input
                                id="cms-contact-form-h"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactFormHeading}
                                onChange={(e) => onPatch({ contactFormHeading: e.target.value })}
                            />
                        </div>
                    </div>

                    <div className="form-row">
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-contact-visit-t">Tiêu đề khối địa chỉ</label>
                            <input
                                id="cms-contact-visit-t"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactVisitTitle}
                                onChange={(e) => onPatch({ contactVisitTitle: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-contact-visit-1">Địa chỉ dòng 1</label>
                            <input
                                id="cms-contact-visit-1"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactVisitLine1}
                                onChange={(e) => onPatch({ contactVisitLine1: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-4">
                            <label htmlFor="cms-contact-visit-2">Địa chỉ dòng 2</label>
                            <input
                                id="cms-contact-visit-2"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactVisitLine2}
                                onChange={(e) => onPatch({ contactVisitLine2: e.target.value })}
                            />
                        </div>
                    </div>

                    <div className="form-row">
                        <div className="form-group col-md-6 mb-0">
                            <label htmlFor="cms-contact-work-t">Tiêu đề khối hợp tác</label>
                            <input
                                id="cms-contact-work-t"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactWorkTitle}
                                onChange={(e) => onPatch({ contactWorkTitle: e.target.value })}
                            />
                        </div>
                        <div className="form-group col-md-6 mb-0">
                            <label htmlFor="cms-contact-work-sub">Mô tả phụ khối hợp tác</label>
                            <input
                                id="cms-contact-work-sub"
                                type="text"
                                className="form-control form-control-sm"
                                disabled={!isAdmin}
                                value={form.contactWorkSubtitle}
                                onChange={(e) => onPatch({ contactWorkSubtitle: e.target.value })}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
