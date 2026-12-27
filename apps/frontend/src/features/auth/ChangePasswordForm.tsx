'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { changePasswordSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ApiClientError } from '../../lib/api-client';
import { useAuthMutations, useAuthSession } from './useAuth';

type ChangePassValues = z.infer<typeof changePasswordSchema>;

export function ChangePasswordForm() {
    const router = useRouter();
    const { data: session, isLoading } = useAuthSession();
    const { changePasswordMutation } = useAuthMutations();
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
        if (!isLoading && !session?.authenticated) {
            router.replace('/auth/login/form');
        }
    }, [isLoading, session, router]);

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<ChangePassValues>({
        resolver: zodResolver(changePasswordSchema),
        defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
    });

    const onSubmit = async (values: ChangePassValues) => {
        setFeedback(null);
        try {
            const res = await changePasswordMutation.mutateAsync({
                currentPassword: values.currentPassword,
                newPassword: values.newPassword,
            });
            setFeedback({ ok: true, text: res.message });
            reset();
        } catch (err) {
            setFeedback({
                ok: false,
                text: err instanceof ApiClientError ? err.message : 'Đổi mật khẩu thất bại',
            });
        }
    };

    return (
        <>
            <PageHeaderBanner title="Change Password" breadcrumbCurrent="Account" />

            <section className="account-area">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-8 col-md-8 m-auto">
                            <div className="account-form-wrap">
                                <div className="login-form">
                                    <div className="content">
                                        <h4 className="title">Change Password</h4>
                                        <p>
                                            Choose a strong password and don&apos;t reuse the
                                            password for other accounts.
                                        </p>
                                    </div>

                                    <form onSubmit={handleSubmit(onSubmit)} noValidate>
                                        <div className="row">
                                            {feedback && (
                                                <div className="col-12 mb-2">
                                                    <div
                                                        className={`alert ${feedback.ok ? 'alert-success' : 'alert-warning'} p-2`}
                                                    >
                                                        <span
                                                            className={
                                                                feedback.ok
                                                                    ? 'text-success'
                                                                    : 'text-danger'
                                                            }
                                                        >
                                                            {feedback.text}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="col-12">
                                                <label className="form-label" htmlFor="cp-username">
                                                    Username
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="cp-username"
                                                        className="form-control text-muted"
                                                        type="text"
                                                        value={session?.user?.username ?? ''}
                                                        readOnly
                                                    />
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <label className="form-label" htmlFor="cp-current">
                                                    Current Password
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="cp-current"
                                                        className="form-control"
                                                        type="password"
                                                        autoComplete="current-password"
                                                        placeholder="Enter your current password"
                                                        required
                                                        {...register('currentPassword')}
                                                    />
                                                    {errors.currentPassword && (
                                                        <small className="text-danger">
                                                            {errors.currentPassword.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <label className="form-label" htmlFor="cp-new">
                                                    New Password
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="cp-new"
                                                        className="form-control"
                                                        type="password"
                                                        autoComplete="new-password"
                                                        placeholder="Enter your new password"
                                                        required
                                                        {...register('newPassword')}
                                                    />
                                                    {errors.newPassword && (
                                                        <small className="text-danger">
                                                            {errors.newPassword.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <label className="form-label" htmlFor="cp-confirm">
                                                    Confirm Password
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="cp-confirm"
                                                        className="form-control"
                                                        type="password"
                                                        autoComplete="new-password"
                                                        placeholder="Enter confirm password"
                                                        required
                                                        {...register('confirmPassword')}
                                                    />
                                                    {errors.confirmPassword && (
                                                        <small className="text-danger">
                                                            {errors.confirmPassword.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="login-form-group mt-0">
                                                    <button
                                                        className="btn-sign d-block w-100"
                                                        type="submit"
                                                        disabled={
                                                            isSubmitting ||
                                                            changePasswordMutation.isPending
                                                        }
                                                    >
                                                        {isSubmitting ||
                                                        changePasswordMutation.isPending
                                                            ? 'Updating...'
                                                            : 'Submit'}
                                                    </button>
                                                </div>
                                            </div>
                                        </div>
                                    </form>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
