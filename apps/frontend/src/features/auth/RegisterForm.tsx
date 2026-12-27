'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { registerSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { PasswordInputField } from '../../components/shared/PasswordInputField';
import { ApiClientError } from '../../lib/api-client';
import { sanitizeReturnUrl } from '../../lib/return-url';
import { useAuthMutations } from './useAuth';

type RegisterFormValues = z.infer<typeof registerSchema>;

export function RegisterForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const returnUrl = sanitizeReturnUrl(searchParams?.get('returnUrl'), '/');
    const { registerMutation } = useAuthMutations();
    const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
        null,
    );

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<RegisterFormValues>({
        resolver: zodResolver(registerSchema),
        defaultValues: { username: '', password: '', fullname: '', email: '' },
    });

    const onSubmit = async (values: RegisterFormValues) => {
        setFeedback(null);
        try {
            const res = await registerMutation.mutateAsync(values);
            setFeedback({ type: 'success', text: res.message });
            setTimeout(() => {
                router.push(
                    returnUrl !== '/'
                        ? `/auth/login/form?returnUrl=${encodeURIComponent(returnUrl)}`
                        : '/auth/login/form',
                );
            }, 1500);
        } catch (err) {
            const msg =
                err instanceof ApiClientError ? err.message : 'Please correct the error below!';
            setFeedback({ type: 'error', text: msg });
        }
    };

    return (
        <>
            <PageHeaderBanner title="Registration" breadcrumbCurrent="Account" />

            <section className="account-area">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-6 col-md-8 m-auto">
                            <div className="account-form-wrap">
                                <div className="login-form">
                                    <div className="content">
                                        <h4 className="title">Account Registration</h4>
                                        <p>Please register using account detail bellow.</p>
                                    </div>

                                    <form onSubmit={handleSubmit(onSubmit)} noValidate>
                                        <div className="row">
                                            {feedback && (
                                                <div className="col-12 mb-2">
                                                    <div
                                                        className={`alert ${
                                                            feedback.type === 'success'
                                                                ? 'alert-success'
                                                                : 'alert-warning'
                                                        } p-2`}
                                                    >
                                                        <span
                                                            className={
                                                                feedback.type === 'success'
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
                                                <div className="form-group">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="reg-username"
                                                    >
                                                        Username
                                                    </label>
                                                    <input
                                                        id="reg-username"
                                                        className="form-control"
                                                        type="text"
                                                        autoComplete="username"
                                                        spellCheck={false}
                                                        placeholder="Enter your username"
                                                        required
                                                        {...register('username')}
                                                    />
                                                    {errors.username && (
                                                        <small style={{ color: 'red' }}>
                                                            {errors.username.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="form-group">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="reg-password"
                                                    >
                                                        Password
                                                    </label>
                                                    <PasswordInputField
                                                        id="reg-password"
                                                        className="form-control"
                                                        autoComplete="new-password"
                                                        placeholder="Enter your password"
                                                        required
                                                        {...register('password')}
                                                    />
                                                    {errors.password && (
                                                        <small style={{ color: 'red' }}>
                                                            {errors.password.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="form-group">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="reg-fullname"
                                                    >
                                                        Fullname
                                                    </label>
                                                    <input
                                                        id="reg-fullname"
                                                        className="form-control"
                                                        type="text"
                                                        autoComplete="name"
                                                        placeholder="Enter your fullname"
                                                        required
                                                        {...register('fullname')}
                                                    />
                                                    {errors.fullname && (
                                                        <small style={{ color: 'red' }}>
                                                            {errors.fullname.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="form-group">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="reg-email"
                                                    >
                                                        Email address
                                                    </label>
                                                    <input
                                                        id="reg-email"
                                                        className="form-control"
                                                        type="email"
                                                        autoComplete="email"
                                                        placeholder="Enter your email"
                                                        required
                                                        {...register('email')}
                                                    />
                                                    {errors.email && (
                                                        <small style={{ color: 'red' }}>
                                                            {errors.email.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="login-form-group">
                                                    <button
                                                        className="btn-sign"
                                                        type="submit"
                                                        disabled={
                                                            isSubmitting ||
                                                            registerMutation.isPending
                                                        }
                                                    >
                                                        {isSubmitting || registerMutation.isPending
                                                            ? 'Signing Up...'
                                                            : 'Sign Up'}
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="account-optional-group">
                                                    <div className="text-center">
                                                        Already have an account?{' '}
                                                        <Link
                                                            className="btn-create fw-bold"
                                                            href="/auth/login/form"
                                                        >
                                                            Sign In
                                                        </Link>
                                                    </div>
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
