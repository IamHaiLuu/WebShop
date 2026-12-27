'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { loginSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../../../../components/shared/PageHeaderBanner';
import { authApi } from '../../../../../services/auth.service';
import { QUERY_KEYS, useAuthSession } from '../../../../../hooks/use-shop-queries';
import { ApiClientError } from '../../../../../lib/api-client';
import { useToastStore } from '../../../../../stores/toast.store';

type LoginFormValues = z.infer<typeof loginSchema>;

function LoginFormContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const queryClient = useQueryClient();
    const showToast = useToastStore((s) => s.showToast);
    const { data: session } = useAuthSession();

    const initialMsg = searchParams?.get('message') || null;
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
            const authState = await authApi.login(values);
            queryClient.setQueryData(QUERY_KEYS.session, authState);
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart });
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist });
            showToast('success', 'Logged in successfully');
            router.push('/');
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
                                                    <input
                                                        id="login-password"
                                                        className="form-control mb-1"
                                                        type="password"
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
                                                        disabled={isSubmitting}
                                                    >
                                                        {isSubmitting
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
                                                            href="/auth/register"
                                                        >
                                                            Đăng ký
                                                        </Link>
                                                    </div>

                                                    <div className="text-center my-3">
                                                        <p className="fw-bold">HOẶC</p>
                                                        <a
                                                            href="/api/v1/auth/google"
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

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="py-5 text-center">Đang tải...</div>}>
            <LoginFormContent />
        </Suspense>
    );
}
