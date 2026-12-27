'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { forgotPasswordSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { ApiClientError } from '../../lib/api-client';
import { useAuthMutations } from './useAuth';

type ForgotFormValues = z.infer<typeof forgotPasswordSchema>;

export function ForgotPasswordForm() {
    const { forgotPasswordMutation } = useAuthMutations();
    const [message, setMessage] = useState<string | null>(null);
    const [isError, setIsError] = useState(false);

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<ForgotFormValues>({
        resolver: zodResolver(forgotPasswordSchema),
        defaultValues: { email: '' },
    });

    const onSubmit = async (values: ForgotFormValues) => {
        setMessage(null);
        setIsError(false);
        try {
            const res = await forgotPasswordMutation.mutateAsync(values.email);
            setMessage(res.message);
        } catch (err) {
            setIsError(true);
            setMessage(err instanceof ApiClientError ? err.message : 'Error while sending email');
        }
    };

    return (
        <>
            <PageHeaderBanner title="Forgot Password" breadcrumbCurrent="Account" />

            <section className="account-area">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-8 col-md-8 m-auto">
                            <div className="account-form-wrap">
                                <div className="login-form">
                                    <div className="content">
                                        <h4 className="title">Forgot Password</h4>
                                        <p>
                                            Please enter your email address so we can send you an
                                            email to reset your password.
                                        </p>
                                    </div>

                                    <form onSubmit={handleSubmit(onSubmit)} noValidate>
                                        <div className="row">
                                            {message && (
                                                <div className="col-12 mb-2">
                                                    <div
                                                        className={`alert ${isError ? 'alert-warning' : 'alert-success'} p-2`}
                                                    >
                                                        <span
                                                            className={
                                                                isError
                                                                    ? 'text-danger'
                                                                    : 'text-success'
                                                            }
                                                        >
                                                            {message}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="col-12">
                                                <label
                                                    className="form-label"
                                                    htmlFor="forgot-email"
                                                >
                                                    Email address
                                                </label>
                                                <div className="form-group">
                                                    <input
                                                        id="forgot-email"
                                                        className="form-control"
                                                        type="email"
                                                        autoComplete="email"
                                                        placeholder="Enter your email"
                                                        required
                                                        {...register('email')}
                                                    />
                                                    {errors.email && (
                                                        <small className="text-danger">
                                                            {errors.email.message}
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
                                                            forgotPasswordMutation.isPending
                                                        }
                                                    >
                                                        {isSubmitting ||
                                                        forgotPasswordMutation.isPending
                                                            ? 'Submitting...'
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
