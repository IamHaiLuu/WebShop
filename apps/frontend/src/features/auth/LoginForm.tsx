'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../components/shared/PageHeaderBanner';
import { PasswordInputField } from '../../components/shared/PasswordInputField';
import { ApiClientError } from '../../lib/api-client';
import { withBasePath } from '../../lib/base-path';
import { sanitizeReturnUrl } from '../../lib/return-url';
import { useToastStore } from '../../stores/toast.store';
import { useAuthMutations, useAuthSession } from './useAuth';

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();
    const { loginMutation } = useAuthMutations();

    const initialMsg = searchParams?.get('message') || null;
    const returnUrl = sanitizeReturnUrl(searchParams?.get('returnUrl'), '/');
    const [serverError, setServerError] = useState<string | null>(initialMsg);

    const {
        register,
        handleSubmit,
        formState: { errors, isSubmitting },
    } = useForm<LoginFormValues>({
        resolver: zodResolver(loginSchema),
        defaultValues: { username: '', password: '', rememberMe: false },
    });

    const onSubmit = async (values: LoginFormValues) => {
        setServerError(null);
        try {
            await loginMutation.mutateAsync(values);
            showToast('success', 'Logged in successfully');
            router.push(returnUrl);
        } catch (err) {
            const msg = err instanceof ApiClientError ? err.message : 'Wrong login information!';
            setServerError(msg);
        }
    };

    return (
        <>
            <PageHeaderBanner title="Login" breadcrumbCurrent="Account" />

            <section className="account-area">
                <div className="container">
                    <div className="row">
                        <div className="col-lg-6 col-md-8 m-auto">
                            <div className="account-form-wrap">
                                <div className="login-form">
                                    <div className="content">
                                        <h4 className="title">Đăng nhập</h4>
                                        <br />
                                    </div>

                                    <form onSubmit={handleSubmit(onSubmit)} noValidate>
                                        <div className="row">
                                            {serverError && (
                                                <div className="col-12 mb-2">
                                                    <div className="alert alert-warning p-2">
                                                        <span className="text-danger">
                                                            {serverError}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="col-12">
                                                <div className="form-group">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="login-username"
                                                    >
                                                        Tên đăng nhập
                                                    </label>
                                                    <input
                                                        id="login-username"
                                                        className="form-control mb-1"
                                                        type="text"
                                                        autoComplete="username"
                                                        spellCheck={false}
                                                        placeholder="Nhập tên đăng nhập"
                                                        required
                                                        {...register('username')}
                                                    />
                                                    {errors.username && (
                                                        <small className="text-danger">
                                                            {errors.username.message}
                                                        </small>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="form-group">
                                                    <label
                                                        className="form-label"
                                                        htmlFor="login-password"
                                                    >
                                                        Mật khẩu
                                                    </label>
                                                    <PasswordInputField
                                                        id="login-password"
                                                        className="form-control mb-1"
                                                        autoComplete="current-password"
                                                        placeholder="Nhập mật khẩu"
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
                                                <div className="form-group">
                                                    <label
                                                        className="checkbox-inline"
                                                        htmlFor="login-remember"
                                                    >
                                                        <input
                                                            id="login-remember"
                                                            type="checkbox"
                                                            {...register('rememberMe')}
                                                        />{' '}
                                                        <span className="text">Ghi nhớ</span>
                                                    </label>
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="login-form-group">
                                                    <button
                                                        className="btn-sign"
                                                        type="submit"
                                                        disabled={
                                                            isSubmitting || loginMutation.isPending
                                                        }
                                                    >
                                                        {isSubmitting || loginMutation.isPending
                                                            ? 'Đang xử lý...'
                                                            : 'Đăng nhập'}
                                                    </button>
                                                    <Link
                                                        className="btn-pass-forgot"
                                                        href="/auth/forgot-password"
                                                    >
                                                        Quên mật khẩu?
                                                    </Link>
                                                </div>
                                            </div>

                                            <div className="col-12">
                                                <div className="account-optional-group">
                                                    <div className="text-center">
                                                        Chưa có tài khoản?{' '}
                                                        <Link
                                                            className="btn-create fw-bold"
                                                            href={
                                                                returnUrl !== '/'
                                                                    ? `/auth/register?returnUrl=${encodeURIComponent(returnUrl)}`
                                                                    : '/auth/register'
                                                            }
                                                        >
                                                            Đăng ký
                                                        </Link>
                                                    </div>

                                                    <div className="text-center my-3">
                                                        <p className="fw-bold">HOẶC</p>
                                                        <a
                                                            href={withBasePath(
                                                                '/api/v1/auth/google',
                                                            )}
                                                            className="btn btn-danger rounded-0 me-2"
                                                            onClick={(e) => {
                                                                if (
                                                                    session &&
                                                                    !session.oauthGoogleEnabled
                                                                ) {
                                                                    e.preventDefault();
                                                                    setServerError(
                                                                        'Đăng nhập Google OAuth2 hiện đang tắt trong cấu hình local (.env).',
                                                                    );
                                                                }
                                                            }}
                                                        >
                                                            <i className="fa fa-google"></i> Google
                                                        </a>
                                                        <button
                                                            type="button"
                                                            className="btn btn-primary rounded-0"
                                                            onClick={() =>
                                                                setServerError(
                                                                    'Đăng nhập Facebook không được kích hoạt.',
                                                                )
                                                            }
                                                        >
                                                            <i className="fa fa-facebook"></i>{' '}
                                                            Facebook
                                                        </button>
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
