'use client';

import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { contactFormSchema } from '@webshop/contracts';
import { z } from 'zod';
import { PageHeaderBanner } from '../../../components/shared/PageHeaderBanner';
import { catalogApi } from '../../../services/catalog.service';
import { useSiteSettings } from '../../../hooks/use-shop-queries';
import { ApiClientError } from '../../../lib/api-client';

type ContactFormValues = z.infer<typeof contactFormSchema>;

export default function ContactPage() {
    const { data: settings } = useSiteSettings();
    const [statusMessage, setStatusMessage] = useState<{
        type: 'success' | 'danger';
        text: string;
    } | null>(null);

    const {
        register,
        handleSubmit,
        reset,
        formState: { errors, isSubmitting },
    } = useForm<ContactFormValues>({
        resolver: zodResolver(contactFormSchema),
        defaultValues: { name: '', email: '', phone: '', message: '' },
    });

    const onSubmit = async (values: ContactFormValues) => {
        setStatusMessage(null);
        try {
            const res = await catalogApi.submitContact(values);
            setStatusMessage({ type: 'success', text: res.message });
            reset();
        } catch (err) {
            const msg =
                err instanceof ApiClientError
                    ? err.message
                    : 'Có lỗi xảy ra khi gửi tin nhắn. Vui lòng thử lại.';
            setStatusMessage({ type: 'danger', text: msg });
        }
    };

    const supportEmail = settings?.supportEmail || 'email@example.com';
    const hotline = settings?.hotline || '+84 347 424 675';
    const pageTitle = settings?.contactPageTitle || 'Liên hệ';
    const directTitle = settings?.contactDirectTitle || 'LIÊN HỆ TRỰC TIẾP';
    const visitTitle = settings?.contactVisitTitle || 'THĂM QUAN TRƯỜNG CỦA CHÚNG TÔI';
    const visitLine1 = settings?.contactVisitLine1 || 'Học viện Công nghệ Bưu chính Viễn thông,';
    const visitLine2 =
        settings?.contactVisitLine2 ||
        'Km 10 Đường Nguyễn Trãi, Phường Mỗ Lao, Quận Hà Đông, Hà Nội';
    const workTitle = settings?.contactWorkTitle || 'LÀM VIỆC VỚI CHÚNG TÔI';
    const workSubtitle = settings?.contactWorkSubtitle || 'Gửi email cho chúng tôi:';
    const formHeading = settings?.contactFormHeading || 'Liên hệ với chúng tôi';

    return (
        <>
            <PageHeaderBanner title={pageTitle} breadcrumbCurrent="Contact" />

            <section className="contact-info-area">
                <div className="container">
                    <div className="row">
                        <div className="col-md-6 col-lg-4">
                            <div className="contact-info-item">
                                <h4>{directTitle}</h4>
                                <p>{supportEmail}</p>
                                <p>{hotline}</p>
                            </div>
                        </div>
                        <div className="col-md-6 col-lg-4">
                            <div className="contact-info-item">
                                <h4>{visitTitle}</h4>
                                <p>{visitLine1}</p>
                                <p>{visitLine2}</p>
                            </div>
                        </div>
                        <div className="col-md-6 offset-md-3 col-lg-4 offset-lg-0">
                            <div className="contact-info-item">
                                <h4>{workTitle}</h4>
                                <p>{workSubtitle}</p>
                                <p>{supportEmail}</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            <section className="contact-area">
                <div className="container">
                    <div className="row">
                        <div className="col-12">
                            <div className="section-title">
                                <h2>{formHeading}</h2>
                            </div>
                        </div>
                        <div className="col-lg-12">
                            <div className="contact-form-content">
                                <div className="contact-form">
                                    <form id="contact-form" onSubmit={handleSubmit(onSubmit)}>
                                        <div className="row">
                                            <div className="col-md-9 m-auto">
                                                <div className="row">
                                                    <div className="col-md-4">
                                                        <div className="form-group">
                                                            <input
                                                                className="form-control"
                                                                type="text"
                                                                autoComplete="name"
                                                                placeholder="Tên của bạn"
                                                                {...register('name')}
                                                            />
                                                            {errors.name && (
                                                                <small className="text-danger">
                                                                    {errors.name.message}
                                                                </small>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="col-md-4">
                                                        <div className="form-group">
                                                            <input
                                                                className="form-control"
                                                                type="email"
                                                                autoComplete="email"
                                                                placeholder="Email của bạn"
                                                                {...register('email')}
                                                            />
                                                            {errors.email && (
                                                                <small className="text-danger">
                                                                    {errors.email.message}
                                                                </small>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="col-md-4">
                                                        <div className="form-group">
                                                            <input
                                                                className="form-control"
                                                                type="tel"
                                                                autoComplete="tel"
                                                                placeholder="Số điện thoại"
                                                                {...register('phone')}
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="col-md-12">
                                                        <div className="form-group">
                                                            <textarea
                                                                className="form-control"
                                                                placeholder="Tin nhắn của bạn"
                                                                {...register('message')}
                                                            ></textarea>
                                                            {errors.message && (
                                                                <small className="text-danger">
                                                                    {errors.message.message}
                                                                </small>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <div className="col-md-12">
                                                        <div className="form-group text-center">
                                                            <button
                                                                className="btn btn-link btn-contact"
                                                                type="submit"
                                                                disabled={isSubmitting}
                                                            >
                                                                {isSubmitting
                                                                    ? 'Đang gửi...'
                                                                    : 'Gửi tin nhắn'}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </form>
                                </div>
                                {statusMessage && (
                                    <div
                                        className={`form-message alert alert-${statusMessage.type} mt-3 text-center`}
                                    >
                                        {statusMessage.text}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
