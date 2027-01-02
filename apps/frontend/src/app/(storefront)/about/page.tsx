'use client';

import React from 'react';
import Link from 'next/link';
import { PageHeaderBanner } from '../../../components/shared/PageHeaderBanner';
import { useSiteSettings } from '../../../hooks/use-shop-queries';
import { withBasePath } from '../../../lib/base-path';

const DEFAULT_STATS = [
    { value: '10,000+', label: 'Khách hàng hài lòng' },
    { value: '5,000+', label: 'Sản phẩm có sẵn' },
    { value: '50+', label: 'Danh mục sản phẩm' },
    { value: '99.9%', label: 'Khách hàng hài lòng' },
];

export default function AboutPage() {
    const { data: settings } = useSiteSettings();

    const pageTitle = settings?.aboutPageTitle || 'Về chúng tôi';
    const heading = settings?.aboutHeading || 'Chào mừng đến với cửa hàng trực tuyến của chúng tôi';
    const p1 =
        settings?.aboutParagraph1 ||
        'Chúng tôi là một nền tảng bán lẻ trực tuyến hàng đầu, chuyên cung cấp các sản phẩm chất lượng cao với giá cả cạnh tranh. Kể từ khi thành lập, chúng tôi cam kết mang đến dịch vụ khách hàng xuất sắc và trải nghiệm mua sắm tuyệt vời.';
    const p2 =
        settings?.aboutParagraph2 ||
        'Sứ mệnh của chúng tôi là làm cho việc mua sắm trực tuyến trở nên thuận tiện, an toàn và thú vị cho mọi người. Chúng tôi tuyển chọn kỹ lưỡng các sản phẩm để đảm bảo rằng mỗi sản phẩm đều đáp ứng tiêu chuẩn chất lượng nghiêm ngặt và mang lại giá trị tốt nhất.';
    const p3 =
        settings?.aboutParagraph3 ||
        'Với trang web thân thiện với người dùng, giao hàng nhanh chóng và hỗ trợ khách hàng tận tình, chúng tôi phấn đấu vượt qua mong đợi của bạn ở mọi bước trong hành trình mua sắm.';
    const imageUrl = withBasePath(settings?.aboutImageUrl || '/assets/img/about.png');
    const stats =
        settings?.aboutStats && settings.aboutStats.length > 0
            ? settings.aboutStats
            : DEFAULT_STATS;

    return (
        <>
            <PageHeaderBanner title={pageTitle} breadcrumbCurrent="About" />

            <section className="about-area py-5">
                <div className="container">
                    <div className="row align-items-center mb-5">
                        <div className="col-lg-6">
                            <div className="about-thumb">
                                <img
                                    className="w-100 rounded shadow"
                                    src={imageUrl}
                                    alt={settings?.storeName || 'About Our Store'}
                                />
                            </div>
                        </div>
                        <div className="col-lg-6">
                            <div className="about-content">
                                <h4 className="title mb-3">{heading}</h4>
                                {p1 && <p className="mb-3">{p1}</p>}
                                {p2 && <p className="mb-3">{p2}</p>}
                                {p3 && <p className="mb-4">{p3}</p>}
                                <Link className="btn-theme" href="/contact">
                                    Liên hệ chúng tôi
                                </Link>
                            </div>
                        </div>
                    </div>

                    <div className="row text-center mb-5">
                        <div className="col-12">
                            <h3 className="mb-5">Tại sao chọn chúng tôi?</h3>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-4">
                            <div className="feature-item p-4 border rounded">
                                <i
                                    className="zmdi zmdi-check-circle text-primary mb-3"
                                    style={{ fontSize: '3rem' }}
                                ></i>
                                <h5>Sản phẩm chất lượng</h5>
                                <p>
                                    Chúng tôi đảm bảo tất cả sản phẩm đều đáp ứng tiêu chuẩn chất
                                    lượng cao trước khi đến tay khách hàng.
                                </p>
                            </div>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-4">
                            <div className="feature-item p-4 border rounded">
                                <i
                                    className="zmdi zmdi-truck text-primary mb-3"
                                    style={{ fontSize: '3rem' }}
                                ></i>
                                <h5>Giao hàng nhanh</h5>
                                <p>
                                    Dịch vụ giao hàng nhanh chóng và đáng tin cậy để mang đơn hàng
                                    đến bạn sớm nhất có thể.
                                </p>
                            </div>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-4">
                            <div className="feature-item p-4 border rounded">
                                <i
                                    className="zmdi zmdi-shield-security text-primary mb-3"
                                    style={{ fontSize: '3rem' }}
                                ></i>
                                <h5>Thanh toán an toàn</h5>
                                <p>
                                    Xử lý thanh toán an toàn và bảo mật để bảo vệ thông tin tài
                                    chính của bạn.
                                </p>
                            </div>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-4">
                            <div className="feature-item p-4 border rounded">
                                <i
                                    className="zmdi zmdi-headset text-primary mb-3"
                                    style={{ fontSize: '3rem' }}
                                ></i>
                                <h5>Hỗ trợ 24/7</h5>
                                <p>Đội ngũ chăm sóc khách hàng sẵn sàng hỗ trợ bạn 24/7.</p>
                            </div>
                        </div>
                    </div>

                    <div className="row text-center bg-light p-5 rounded">
                        <div className="col-12">
                            <h3 className="mb-4">Thành tựu của chúng tôi</h3>
                        </div>
                        {stats.map((st, idx) => (
                            <div className="col-lg-3 col-md-6 mb-3" key={`${st.label}-${idx}`}>
                                <div className="stat-item">
                                    <h2 className="text-primary mb-1">{st.value}</h2>
                                    <p className="mb-0">{st.label}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </section>
        </>
    );
}
