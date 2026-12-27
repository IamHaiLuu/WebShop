import React from 'react';
import Link from 'next/link';
import { PageHeaderBanner } from '../../../components/shared/PageHeaderBanner';

export default function AboutPage() {
    return (
        <>
            <PageHeaderBanner title="Về chúng tôi" breadcrumbCurrent="About" />

            <section className="about-area py-5">
                <div className="container">
                    <div className="row align-items-center mb-5">
                        <div className="col-lg-6">
                            <div className="about-thumb">
                                <img
                                    className="w-100 rounded shadow"
                                    src="/assets/img/about.png"
                                    alt="About Our Store"
                                />
                            </div>
                        </div>
                        <div className="col-lg-6">
                            <div className="about-content">
                                <h4 className="title mb-3">
                                    Chào mừng đến với cửa hàng trực tuyến của chúng tôi
                                </h4>
                                <p className="mb-3">
                                    Chúng tôi là một nền tảng bán lẻ trực tuyến hàng đầu, chuyên
                                    cung cấp các sản phẩm chất lượng cao với giá cả cạnh tranh. Kể
                                    từ khi thành lập, chúng tôi cam kết mang đến dịch vụ khách hàng
                                    xuất sắc và trải nghiệm mua sắm tuyệt vời.
                                </p>
                                <p className="mb-3">
                                    Sứ mệnh của chúng tôi là làm cho việc mua sắm trực tuyến trở nên
                                    thuận tiện, an toàn và thú vị cho mọi người. Chúng tôi tuyển
                                    chọn kỹ lưỡng các sản phẩm để đảm bảo rằng mỗi sản phẩm đều đáp
                                    ứng tiêu chuẩn chất lượng nghiêm ngặt và mang lại giá trị tốt
                                    nhất.
                                </p>
                                <p className="mb-4">
                                    Với trang web thân thiện với người dùng, giao hàng nhanh chóng
                                    và hỗ trợ khách hàng tận tình, chúng tôi phấn đấu vượt qua mong
                                    đợi của bạn ở mọi bước trong hành trình mua sắm.
                                </p>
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
                        <div className="col-lg-3 col-md-6 mb-3">
                            <div className="stat-item">
                                <h2 className="text-primary mb-1">10,000+</h2>
                                <p className="mb-0">Khách hàng hài lòng</p>
                            </div>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-3">
                            <div className="stat-item">
                                <h2 className="text-primary mb-1">5,000+</h2>
                                <p className="mb-0">Sản phẩm có sẵn</p>
                            </div>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-3">
                            <div className="stat-item">
                                <h2 className="text-primary mb-1">50+</h2>
                                <p className="mb-0">Danh mục sản phẩm</p>
                            </div>
                        </div>
                        <div className="col-lg-3 col-md-6 mb-3">
                            <div className="stat-item">
                                <h2 className="text-primary mb-1">99.9%</h2>
                                <p className="mb-0">Khách hàng hài lòng</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </>
    );
}
