'use client';

import React, { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { resetPasswordSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ApiClientError } from '../../lib/api-client';
import { useAuthMutations } from './useAuth';

type ResetFormValues = z.infer<typeof resetPasswordSchema>;

export function ResetPasswordForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { resetPasswordMutation } = useAuthMutations();
    const token = searchParams?.get('token') ?? '';
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<ResetFormValues>({
        resolver: zodResolver(resetPasswordSchema),
        defaultValues: { token, password: '', confirmPassword: '' },
    });

    const onSubmit = async (values: ResetFormValues) => {
        setFeedback(null);
        try {
            const res = await resetPasswordMutation.mutateAsync({
                token: values.token,
                password: values.password,
            });
            setFeedback({ ok: true, text: res.message });
            setTimeout(() => {
                router.push('/auth/login/form');
            }, 1500);
        } catch (err) {
            setFeedback({
                ok: false,
                text: err instanceof ApiClientError ? err.message : 'Invalid token!',
            });
        }
    };

    return (
        <>
            <PageHeaderBanner title="Reset Password" breadcrumbCurrent="Account" />

            <section className="account-area">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-8 col-md-8 m-auto">
                            <div className="account-form-wrap">
                                <div className="login-form">
                                    <div className="content mb-3">
                                        <h4 className="title">Reset Now</h4>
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

                                            <input type="hidden" {...register('token')} />

                                            <div className="col-12">
                                                <label
                                                    className="form-label"
                                                    htmlFor="reset-password"
                                                >
                                                    Password
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="reset-password"
                                                        className="form-control"
                                                        type="password"
                                                        autoComplete="new-password"
                                                        placeholder="Enter your password"
                                                        required
                                                        {...register('password')}
                                                    />
                                                    {errors.password && (
                                                        <small className="text-danger">
                                                            {errors.password.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <label
                                                    className="form-label"
                                                    htmlFor="reset-confirm"
                                                >
                                                    Confirm Password
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="reset-confirm"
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
                                                            resetPasswordMutation.isPending
                                                        }
                                                    >
                                                        {isSubmitting ||
                                                        resetPasswordMutation.isPending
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
