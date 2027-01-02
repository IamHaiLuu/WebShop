'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RoleCode } from '@webshop/contracts';
import { withBasePath } from '../../lib/base-path';
import { buildLoginUrlWithReturn } from '../../lib/return-url';
import { useAuthSession } from '../auth/useAuth';
import { useProductReviewActions, useProductReviewsQuery } from './useCatalog';

function formatReviewDate(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function ProductReviewsSection({ productId }: { productId: number }) {
    const { data: session } = useAuthSession();
    const isAuthenticated = Boolean(session?.authenticated && session.user);
    const currentUserId = session?.user?.id ?? null;
    const isModerator = Boolean(
        session?.user?.roles.includes(RoleCode.ADMIN) ||
        session?.user?.roles.includes(RoleCode.STAFF),
    );

    const { data: reviewsData, isLoading } = useProductReviewsQuery(productId);
    const { submitReviewMutation, deleteReviewMutation } = useProductReviewActions(productId);

    const existingMine = reviewsData?.items.find((r) => r.userId === currentUserId) ?? null;

    const [rating, setRating] = useState<number>(5);
    const [comment, setComment] = useState<string>('');
    const [validationError, setValidationError] = useState<string | null>(null);

    useEffect(() => {
        if (existingMine) {
            setRating(existingMine.rating);
            setComment(existingMine.comment);
        }
    }, [existingMine]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setValidationError(null);
        const trimmed = comment.trim();
        if (trimmed.length < 3) {
            setValidationError('Vui lòng nhập nhận xét tối thiểu 3 ký tự.');
            return;
        }
        await submitReviewMutation.mutateAsync({ rating, comment: trimmed });
    };

    const items = reviewsData?.items ?? [];
    const totalReviews = reviewsData?.totalReviews ?? 0;
    const avg = reviewsData?.averageRating ?? 0;

    return (
        <div className="product-review-content">
            <div className="review-content-header d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                    <h3 className="mb-1">Đánh giá của khách hàng ({totalReviews})</h3>
                    {totalReviews > 0 ? (
                        <div className="small text-muted">
                            Điểm trung bình:{' '}
                            <strong className="text-dark">{avg.toFixed(1)} / 5</strong>{' '}
                            <span className="text-warning ms-1" aria-hidden="true">
                                {'★'.repeat(Math.round(avg))}
                                {'☆'.repeat(5 - Math.round(avg))}
                            </span>
                        </div>
                    ) : (
                        <div className="small text-muted">
                            Chưa có đánh giá nào. Hãy là người đầu tiên nhận xét sản phẩm này!
                        </div>
                    )}
                </div>
            </div>

            {isLoading ? (
                <div className="py-3 text-muted">Đang tải đánh giá...</div>
            ) : items.length > 0 ? (
                <div className="my-4 d-flex flex-column gap-3">
                    {items.map((rev) => {
                        const canDelete = isModerator || rev.userId === currentUserId;
                        return (
                            <div key={rev.id} className="border rounded p-3 bg-light">
                                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                                    <div className="d-flex align-items-center gap-2">
                                        <img
                                            src={withBasePath(rev.authorAvatarUrl)}
                                            alt={rev.authorName}
                                            width={36}
                                            height={36}
                                            className="rounded-circle"
                                            style={{ objectFit: 'cover' }}
                                            onError={(e) => {
                                                e.currentTarget.src =
                                                    withBasePath('/assetss/img/avatar.jpg');
                                            }}
                                        />
                                        <div>
                                            <strong className="me-2">{rev.authorName}</strong>
                                            {rev.verifiedPurchase && (
                                                <span className="badge bg-success">
                                                    Đã mua hàng
                                                </span>
                                            )}
                                            <div className="small text-muted">
                                                {formatReviewDate(rev.createdAt)}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="d-flex align-items-center gap-2">
                                        <span
                                            className="text-warning"
                                            aria-label={`${rev.rating} trên 5 sao`}
                                        >
                                            {'★'.repeat(rev.rating)}
                                            {'☆'.repeat(5 - rev.rating)}
                                        </span>
                                        {canDelete && (
                                            <button
                                                type="button"
                                                className="btn btn-sm btn-outline-danger py-0 px-2"
                                                disabled={deleteReviewMutation.isPending}
                                                onClick={() => deleteReviewMutation.mutate(rev.id)}
                                            >
                                                Xóa
                                            </button>
                                        )}
                                    </div>
                                </div>
                                <p className="mb-0">{rev.comment}</p>
                            </div>
                        );
                    })}
                </div>
            ) : null}

            <div className="reviews-form-area show mt-4">
                <h4 className="title">
                    {existingMine ? 'Cập nhật đánh giá của bạn' : 'Viết đánh giá của bạn'}
                </h4>

                {!isAuthenticated ? (
                    <div className="alert alert-light border mt-2">
                        Vui lòng{' '}
                        <Link
                            href={buildLoginUrlWithReturn(`/product/detail/${productId}`)}
                            className="fw-bold text-decoration-underline"
                        >
                            đăng nhập
                        </Link>{' '}
                        để gửi đánh giá cho sản phẩm này.
                    </div>
                ) : (
                    <div className="reviews-form-content">
                        <form onSubmit={(e) => void handleSubmit(e)} noValidate>
                            <div className="row">
                                {validationError && (
                                    <div className="col-12 mb-2">
                                        <div className="alert alert-warning py-2 px-3" role="alert">
                                            <span className="text-danger">{validationError}</span>
                                        </div>
                                    </div>
                                )}

                                <div className="col-md-12 mb-3">
                                    <fieldset className="border-0 p-0 m-0">
                                        <legend className="form-label fs-6 mb-2">
                                            Chọn mức đánh giá <span aria-hidden="true">*</span>
                                        </legend>
                                        <div className="d-flex flex-wrap gap-3">
                                            {[5, 4, 3, 2, 1].map((star) => (
                                                <label
                                                    key={star}
                                                    className="d-inline-flex align-items-center gap-1"
                                                    style={{ cursor: 'pointer' }}
                                                >
                                                    <input
                                                        type="radio"
                                                        name="review-rating"
                                                        value={star}
                                                        checked={rating === star}
                                                        onChange={() => setRating(star)}
                                                    />
                                                    <span className="text-warning">
                                                        {'★'.repeat(star)}
                                                    </span>
                                                    <span className="small text-muted">
                                                        ({star} sao)
                                                    </span>
                                                </label>
                                            ))}
                                        </div>
                                    </fieldset>
                                </div>

                                <div className="col-md-12">
                                    <div className="form-group">
                                        <label htmlFor="review-comment">
                                            Nhận xét của bạn <span aria-hidden="true">*</span>
                                        </label>
                                        <textarea
                                            id="review-comment"
                                            name="comment"
                                            className="form-control"
                                            rows={3}
                                            required
                                            placeholder="Chia sẻ trải nghiệm thực tế của bạn về sản phẩm..."
                                            value={comment}
                                            onChange={(e) => {
                                                setComment(e.target.value);
                                                if (validationError) setValidationError(null);
                                            }}
                                        ></textarea>
                                    </div>
                                </div>

                                <div className="col-md-12">
                                    <div className="form-submit-btn">
                                        <button
                                            type="submit"
                                            className="btn-submit"
                                            disabled={submitReviewMutation.isPending}
                                        >
                                            {submitReviewMutation.isPending
                                                ? 'Đang gửi...'
                                                : existingMine
                                                  ? 'Cập nhật đánh giá'
                                                  : 'Gửi đánh giá'}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
