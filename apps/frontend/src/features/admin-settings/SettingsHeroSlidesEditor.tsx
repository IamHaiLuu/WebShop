'use client';

import React, { useState } from 'react';
import { SiteHeroSlideDto } from '@webshop/contracts';
import { catalogApi } from '../../services/catalog.service';
import { withBasePath } from '../../lib/base-path';
import { useToastStore } from '../../stores/toast.store';

export function SettingsHeroSlidesEditor({
    slides,
    isAdmin,
    onChange,
}: {
    slides: SiteHeroSlideDto[];
    isAdmin: boolean;
    onChange: (nextSlides: SiteHeroSlideDto[]) => void;
}) {
    const showToast = useToastStore((s) => s.showToast);
    const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);

    const updateSlide = (idx: number, patch: Partial<SiteHeroSlideDto>) => {
        onChange(slides.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
    };

    const moveSlide = (idx: number, dir: -1 | 1) => {
        const target = idx + dir;
        if (target < 0 || target >= slides.length) return;
        const copy = [...slides];
        const tmp = copy[idx];
        copy[idx] = copy[target];
        copy[target] = tmp;
        onChange(copy);
    };

    const removeSlide = (idx: number) => {
        if (slides.length <= 1) {
            showToast('warning', 'Trang chủ cần giữ tối thiểu 1 banner.');
            return;
        }
        onChange(slides.filter((_, i) => i !== idx));
    };

    const addSlide = () => {
        if (slides.length >= 8) {
            showToast('warning', 'Tối đa 8 slide banner trên trang chủ.');
            return;
        }
        onChange([
            ...slides,
            {
                id: `slide-${Date.now()}`,
                bgWebp: '/assets/img/slider/slider-01.webp',
                bgFallback: '/assets/img/slider/slider-01.jpg',
                subTitle: 'ƯU ĐÃI MỚI',
                title: 'BỘ SƯU TẬP NỔI BẬT',
                offer: 'KHUYẾN MÃI ĐẶC BIỆT',
                desc: 'Mô tả ngắn cho chiến dịch hoặc bộ sưu tập nổi bật của cửa hàng.',
                ctaText: 'Xem ngay',
                ctaHref: '#products',
            },
        ]);
    };

    const handleUploadBanner = async (idx: number, file: File) => {
        if (!file.type.startsWith('image/')) {
            showToast('warning', 'Vui lòng chọn tệp hình ảnh hợp lệ.');
            return;
        }
        setUploadingIdx(idx);
        try {
            const uploaded = await catalogApi.uploadMedia(file, 'CATEGORY');
            const detailUrl = uploaded.variants?.detail || uploaded.url;
            updateSlide(idx, { bgWebp: detailUrl, bgFallback: detailUrl });
            showToast('success', 'Đã tải ảnh banner mới lên Garage WebP.');
        } catch {
            showToast('error', 'Tải ảnh banner thất bại.');
        } finally {
            setUploadingIdx(null);
        }
    };

    return (
        <div>
            <div className="d-flex justify-content-between align-items-center mb-3">
                <div>
                    <h6 className="mb-1">Quản lý Banner trượt trang chủ ({slides.length}/8)</h6>
                    <div className="text-muted small">
                        Thay đổi nội dung, đường dẫn nút bấm và ảnh nền banner trực tiếp không cần
                        sửa mã nguồn.
                    </div>
                </div>
                <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={!isAdmin || slides.length >= 8}
                    onClick={addSlide}
                >
                    <i className="fas fa-plus mr-1"></i> Thêm slide banner
                </button>
            </div>

            {slides.map((slide, idx) => (
                <div className="card border mb-3" key={slide.id}>
                    <div className="card-header bg-light py-2 d-flex justify-content-between align-items-center">
                        <strong>
                            Banner #{idx + 1} — {slide.title || 'Chưa đặt tiêu đề'}
                        </strong>
                        <div className="btn-group btn-group-xs">
                            <button
                                type="button"
                                className="btn btn-outline-secondary mr-1"
                                disabled={!isAdmin || idx === 0}
                                onClick={() => moveSlide(idx, -1)}
                                aria-label="Di chuyển lên"
                            >
                                <i className="fas fa-arrow-up"></i>
                            </button>
                            <button
                                type="button"
                                className="btn btn-outline-secondary mr-1"
                                disabled={!isAdmin || idx === slides.length - 1}
                                onClick={() => moveSlide(idx, 1)}
                                aria-label="Di chuyển xuống"
                            >
                                <i className="fas fa-arrow-down"></i>
                            </button>
                            <button
                                type="button"
                                className="btn btn-danger"
                                disabled={!isAdmin || slides.length <= 1}
                                onClick={() => removeSlide(idx)}
                                aria-label="Xóa banner"
                            >
                                <i className="fas fa-trash"></i>
                            </button>
                        </div>
                    </div>

                    <div className="card-body">
                        <div className="row">
                            <div className="col-md-4 mb-3">
                                <img
                                    src={withBasePath(slide.bgWebp || slide.bgFallback)}
                                    alt={slide.title}
                                    className="img-fluid img-thumbnail mb-2"
                                    style={{ width: '100%', maxHeight: 150, objectFit: 'cover' }}
                                />
                                <div className="form-group mb-2">
                                    <label className="small mb-1" htmlFor={`slide-upload-${idx}`}>
                                        Tải ảnh mới (WebP via Garage)
                                    </label>
                                    <input
                                        id={`slide-upload-${idx}`}
                                        type="file"
                                        accept="image/*"
                                        className="form-control-file small"
                                        disabled={!isAdmin || uploadingIdx === idx}
                                        onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            if (f) void handleUploadBanner(idx, f);
                                        }}
                                    />
                                </div>
                                <div className="form-group mb-0">
                                    <label className="small mb-1" htmlFor={`slide-url-${idx}`}>
                                        Hoặc nhập URL ảnh
                                    </label>
                                    <input
                                        id={`slide-url-${idx}`}
                                        type="text"
                                        className="form-control form-control-sm"
                                        disabled={!isAdmin}
                                        value={slide.bgWebp}
                                        onChange={(e) =>
                                            updateSlide(idx, {
                                                bgWebp: e.target.value,
                                                bgFallback: e.target.value,
                                            })
                                        }
                                    />
                                </div>
                            </div>

                            <div className="col-md-8">
                                <div className="form-row">
                                    <div className="form-group col-md-6">
                                        <label className="small" htmlFor={`slide-sub-${idx}`}>
                                            Dòng phụ trên cùng (Sub-title)
                                        </label>
                                        <input
                                            id={`slide-sub-${idx}`}
                                            type="text"
                                            className="form-control form-control-sm"
                                            disabled={!isAdmin}
                                            value={slide.subTitle}
                                            onChange={(e) =>
                                                updateSlide(idx, { subTitle: e.target.value })
                                            }
                                        />
                                    </div>
                                    <div className="form-group col-md-6">
                                        <label className="small" htmlFor={`slide-title-${idx}`}>
                                            Tiêu đề lớn (Title)
                                        </label>
                                        <input
                                            id={`slide-title-${idx}`}
                                            type="text"
                                            className="form-control form-control-sm"
                                            disabled={!isAdmin}
                                            value={slide.title}
                                            onChange={(e) =>
                                                updateSlide(idx, { title: e.target.value })
                                            }
                                        />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label className="small" htmlFor={`slide-offer-${idx}`}>
                                        Dòng ưu đãi nổi bật (Offer)
                                    </label>
                                    <input
                                        id={`slide-offer-${idx}`}
                                        type="text"
                                        className="form-control form-control-sm"
                                        disabled={!isAdmin}
                                        value={slide.offer}
                                        onChange={(e) =>
                                            updateSlide(idx, { offer: e.target.value })
                                        }
                                    />
                                </div>

                                <div className="form-group">
                                    <label className="small" htmlFor={`slide-desc-${idx}`}>
                                        Mô tả ngắn
                                    </label>
                                    <textarea
                                        id={`slide-desc-${idx}`}
                                        rows={2}
                                        className="form-control form-control-sm"
                                        disabled={!isAdmin}
                                        value={slide.desc}
                                        onChange={(e) => updateSlide(idx, { desc: e.target.value })}
                                    />
                                </div>

                                <div className="form-row">
                                    <div className="form-group col-md-6 mb-0">
                                        <label className="small" htmlFor={`slide-cta-${idx}`}>
                                            Nhãn nút bấm (CTA)
                                        </label>
                                        <input
                                            id={`slide-cta-${idx}`}
                                            type="text"
                                            className="form-control form-control-sm"
                                            disabled={!isAdmin}
                                            value={slide.ctaText}
                                            onChange={(e) =>
                                                updateSlide(idx, { ctaText: e.target.value })
                                            }
                                        />
                                    </div>
                                    <div className="form-group col-md-6 mb-0">
                                        <label className="small" htmlFor={`slide-href-${idx}`}>
                                            Đường dẫn khi bấm nút
                                        </label>
                                        <input
                                            id={`slide-href-${idx}`}
                                            type="text"
                                            className="form-control form-control-sm"
                                            disabled={!isAdmin}
                                            value={slide.ctaHref}
                                            onChange={(e) =>
                                                updateSlide(idx, { ctaHref: e.target.value })
                                            }
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            ))}
        </div>
    );
}
