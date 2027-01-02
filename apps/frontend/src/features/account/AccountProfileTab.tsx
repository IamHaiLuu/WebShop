'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { updateProfileSchema, UserDto } from '@webshop/contracts';
import { z } from 'zod';
import { withBasePath } from '../../lib/base-path';
import { useAccountActions } from './useAccount';

type ProfileFormValues = z.infer<typeof updateProfileSchema>;

export function AccountProfileTab({ user }: { user: UserDto }) {
    const { updateProfileMutation } = useAccountActions();
    const [avatarFile, setAvatarFile] = useState<File | null>(null);
    const [avatarPreview, setAvatarPreview] = useState<string>(user.avatarUrl);

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<ProfileFormValues>({
        resolver: zodResolver(updateProfileSchema),
        defaultValues: {
            fullname: user.fullname,
            email: user.email,
        },
    });

    useEffect(() => {
        reset({ fullname: user.fullname, email: user.email });
        setAvatarPreview(user.avatarUrl);
    }, [user.fullname, user.email, user.avatarUrl, reset]);

    const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0] ?? null;
        setAvatarFile(file);
        if (file) {
            const url = URL.createObjectURL(file);
            setAvatarPreview(url);
        } else {
            setAvatarPreview(user.avatarUrl);
        }
    };

    const onSubmit = async (values: ProfileFormValues) => {
        await updateProfileMutation.mutateAsync({
            payload: {
                fullname: values.fullname.trim(),
                email: values.email.trim(),
            },
            avatarFile,
        });
        setAvatarFile(null);
    };

    return (
        <div className="account-form-wrap">
            <div className="login-form">
                <div className="content mb-3">
                    <h4 className="title">Thông tin tài khoản</h4>
                    <p>Quản lý họ tên, email liên hệ và ảnh đại diện của bạn tại Julie.</p>
                </div>

                <form onSubmit={handleSubmit(onSubmit)} noValidate>
                    <div className="row">
                        <div className="col-md-4 text-center mb-4">
                            <img
                                src={withBasePath(avatarPreview)}
                                alt={user.fullname}
                                className="rounded-circle border mb-3"
                                style={{ width: 120, height: 120, objectFit: 'cover' }}
                                onError={(e) => {
                                    e.currentTarget.src = withBasePath('/assetss/img/avatar.jpg');
                                }}
                            />
                            <div>
                                <label
                                    htmlFor="profile-avatar-upload"
                                    className="btn btn-outline-secondary btn-sm"
                                    style={{ cursor: 'pointer' }}
                                >
                                    <i className="fa fa-camera me-1" aria-hidden="true"></i> Đổi ảnh
                                    đại diện
                                </label>
                                <input
                                    id="profile-avatar-upload"
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,image/gif"
                                    className="visually-hidden"
                                    onChange={handleAvatarChange}
                                />
                                {avatarFile && (
                                    <div className="small text-muted mt-1">{avatarFile.name}</div>
                                )}
                            </div>
                        </div>

                        <div className="col-md-8">
                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="acc-username">
                                    Tên đăng nhập
                                </label>
                                <input
                                    id="acc-username"
                                    type="text"
                                    className="form-control text-muted"
                                    value={user.username}
                                    readOnly
                                />
                            </div>

                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="acc-fullname">
                                    Họ và tên <span aria-hidden="true">*</span>
                                </label>
                                <input
                                    id="acc-fullname"
                                    type="text"
                                    className="form-control"
                                    autoComplete="name"
                                    aria-invalid={Boolean(errors.fullname)}
                                    required
                                    {...register('fullname')}
                                />
                                {errors.fullname && (
                                    <small className="text-danger">{errors.fullname.message}</small>
                                )}
                            </div>

                            <div className="form-group mb-3">
                                <label className="form-label" htmlFor="acc-email">
                                    Địa chỉ email <span aria-hidden="true">*</span>
                                </label>
                                <input
                                    id="acc-email"
                                    type="email"
                                    className="form-control"
                                    autoComplete="email"
                                    spellCheck={false}
                                    aria-invalid={Boolean(errors.email)}
                                    required
                                    {...register('email')}
                                />
                                {errors.email && (
                                    <small className="text-danger">{errors.email.message}</small>
                                )}
                            </div>

                            <div className="login-form-group flex-wrap gap-2 mt-3">
                                <button
                                    type="submit"
                                    className="btn-sign"
                                    disabled={isSubmitting || updateProfileMutation.isPending}
                                >
                                    {isSubmitting || updateProfileMutation.isPending
                                        ? 'Đang lưu...'
                                        : 'Lưu thay đổi'}
                                </button>
                                <Link
                                    href="/auth/change-password"
                                    className="btn btn-outline-secondary rounded-0"
                                >
                                    <i className="fa fa-key me-1" aria-hidden="true"></i> Đổi mật
                                    khẩu
                                </Link>
                            </div>
                        </div>
                    </div>
                </form>
            </div>
        </div>
    );
}
