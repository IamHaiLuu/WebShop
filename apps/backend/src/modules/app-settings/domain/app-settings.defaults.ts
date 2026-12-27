import { SiteAboutStatDto, SiteHeroSlideDto, SiteSettingsDto } from '@webshop/contracts';
import { z } from 'zod';
import { loadAppEnv } from '../../../config/env.config';

export const SETTINGS_KEY = 'site_settings';
export const SETTINGS_CACHE_KEY = 'cache:settings:public';
export const SETTINGS_CACHE_TTL = 300; // 5 minutes

export interface RuntimeBusinessConfig {
    domesticShippingFeeUsd: number;
    internationalShippingFeeUsd: number;
    exchangeRateUsdToVnd: number;
    orderReservationTtlMinutes: number;
    lowStockThreshold: number;
}

function isSafeUrlOrPath(raw: string): boolean {
    const val = raw.trim();
    if (!val) return true;
    if (val.startsWith('/') || val.startsWith('#')) return true;
    try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

const safeUrlSchema = z
    .string()
    .trim()
    .max(500)
    .refine(isSafeUrlOrPath, 'Đường dẫn chỉ chấp nhận đường dẫn tương đối (/...) hoặc http(s)://');

const heroSlideSchema = z.object({
    id: z.string().trim().min(1).max(60),
    bgWebp: safeUrlSchema.refine((v) => v.length > 0, 'Vui lòng cung cấp ảnh banner'),
    bgFallback: safeUrlSchema.refine((v) => v.length > 0, 'Vui lòng cung cấp ảnh banner dự phòng'),
    subTitle: z.string().trim().max(120),
    title: z.string().trim().min(1, 'Tiêu đề banner không được để trống').max(120),
    offer: z.string().trim().max(160),
    desc: z.string().trim().max(400),
    ctaText: z.string().trim().min(1).max(60),
    ctaHref: safeUrlSchema.refine((v) => v.length > 0, 'Đường dẫn nút bấm không được để trống'),
});

const aboutStatSchema = z.object({
    value: z.string().trim().min(1).max(40),
    label: z.string().trim().min(1).max(120),
});

export const updateSettingsSchema = z.object({
    storeName: z.string().trim().min(1).max(80).optional(),
    siteTitle: z.string().trim().min(1).max(140).optional(),
    logoUrl: safeUrlSchema.optional(),
    brandAccentColor: z
        .string()
        .trim()
        .regex(/^#[0-9a-fA-F]{6}$/, 'Màu chủ đạo phải có định dạng hex #RRGGBB')
        .optional(),
    hotline: z.string().trim().max(40).optional(),
    supportEmail: z.string().trim().email('Email hỗ trợ không hợp lệ').max(150).optional(),
    storeAddress: z.string().trim().min(3).max(300).optional(),
    workingHours: z.string().trim().max(160).optional(),
    copyrightText: z.string().trim().max(200).optional(),
    announcementEnabled: z.boolean().optional(),
    announcementText: z.string().trim().max(260).optional(),
    announcementLink: safeUrlSchema.optional(),
    maintenanceMode: z.boolean().optional(),
    maintenanceMessage: z.string().trim().max(500).optional(),
    domesticShippingFeeUsd: z
        .string()
        .trim()
        .regex(/^\d+(\.\d{1,2})?$/, 'Phí vận chuyển nội địa không hợp lệ')
        .optional(),
    internationalShippingFeeUsd: z
        .string()
        .trim()
        .regex(/^\d+(\.\d{1,2})?$/, 'Phí vận chuyển quốc tế không hợp lệ')
        .optional(),
    exchangeRateUsdToVnd: z.coerce.number().min(1000).max(1_000_000).optional(),
    orderReservationTtlMinutes: z.coerce.number().int().min(5).max(1440).optional(),
    lowStockThreshold: z.coerce.number().int().min(1).max(500).optional(),
    checkoutNotice: z.string().trim().max(400).optional(),
    heroSlides: z.array(heroSlideSchema).min(1).max(8).optional(),
    aboutPageTitle: z.string().trim().min(1).max(120).optional(),
    aboutHeading: z.string().trim().min(1).max(200).optional(),
    aboutParagraph1: z.string().trim().max(1500).optional(),
    aboutParagraph2: z.string().trim().max(1500).optional(),
    aboutParagraph3: z.string().trim().max(1500).optional(),
    aboutImageUrl: safeUrlSchema.optional(),
    aboutStats: z.array(aboutStatSchema).min(1).max(8).optional(),
    contactPageTitle: z.string().trim().min(1).max(120).optional(),
    contactDirectTitle: z.string().trim().min(1).max(120).optional(),
    contactVisitTitle: z.string().trim().min(1).max(120).optional(),
    contactVisitLine1: z.string().trim().max(200).optional(),
    contactVisitLine2: z.string().trim().max(250).optional(),
    contactWorkTitle: z.string().trim().min(1).max(120).optional(),
    contactWorkSubtitle: z.string().trim().max(200).optional(),
    contactFormHeading: z.string().trim().min(1).max(160).optional(),
});

export const DEFAULT_HERO_SLIDES: SiteHeroSlideDto[] = [
    {
        id: 'slide-1',
        bgWebp: '/assets/img/slider/slider-01.webp',
        bgFallback: '/assets/img/slider/slider-01.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Khám phá bộ sưu tập đồng hồ, phụ kiện và thiết bị công nghệ chính hãng được tuyển chọn kỹ lưỡng tại cửa hàng Julie.',
        ctaText: 'Mua ngay',
        ctaHref: '#products',
    },
    {
        id: 'slide-2',
        bgWebp: '/assets/img/slider/slider-02.webp',
        bgFallback: '/assets/img/slider/slider-02.jpg',
        subTitle: 'GIÁ TỐT NHẤT : $866',
        title: 'SẢN PHẨM MỚI',
        offer: 'GIẢM 70% MÙA ĐÔNG NÀY',
        desc: 'Mua sắm trực tuyến an toàn với ưu đãi hấp dẫn, giao hàng nhanh chóng và dịch vụ hỗ trợ khách hàng tận tâm mỗi ngày.',
        ctaText: 'Mua ngay',
        ctaHref: '#products',
    },
];

export const DEFAULT_ABOUT_STATS: SiteAboutStatDto[] = [
    { value: '10,000+', label: 'Khách hàng hài lòng' },
    { value: '5,000+', label: 'Sản phẩm có sẵn' },
    { value: '50+', label: 'Danh mục sản phẩm' },
    { value: '99.9%', label: 'Khách hàng hài lòng' },
];

export function buildDefaultSiteSettings(): SiteSettingsDto {
    const env = loadAppEnv();
    return {
        storeName: 'Julie',
        siteTitle: 'Julie - Cửa hàng trực tuyến',
        logoUrl: '/assets/img/logo.png',
        brandAccentColor: '#f76b6a',
        hotline: '+84 347 424 675',
        supportEmail: 'email@example.com',
        storeAddress: 'Km 10 Nguyen Trai Street, Mo Lao Ward, Ha Dong District, Ha Noi',
        workingHours: '08:00 - 21:00 (Thứ 2 - Chủ Nhật)',
        copyrightText: '© 2025, Julie. Made with love by Dương Hải Liu',
        announcementEnabled: false,
        announcementText: 'Miễn phí vận chuyển nội địa · Hỗ trợ khách hàng 24/7',
        announcementLink: '/search',
        maintenanceMode: false,
        maintenanceMessage:
            'Cửa hàng đang bảo trì nâng cấp hệ thống. Quý khách vui lòng quay lại sau ít phút.',
        domesticShippingFeeUsd: env.SHIPPING_FEE_VN_USD.toFixed(2),
        internationalShippingFeeUsd: env.SHIPPING_FEE_INTL_USD.toFixed(2),
        exchangeRateUsdToVnd: env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
        orderReservationTtlMinutes: env.ORDER_RESERVATION_TTL_MINUTES,
        lowStockThreshold: 5,
        checkoutNotice: '',
        heroSlides: DEFAULT_HERO_SLIDES,
        aboutPageTitle: 'Về chúng tôi',
        aboutHeading: 'Chào mừng đến với cửa hàng trực tuyến của chúng tôi',
        aboutParagraph1:
            'Chúng tôi là một nền tảng bán lẻ trực tuyến hàng đầu, chuyên cung cấp các sản phẩm chất lượng cao với giá cả cạnh tranh. Kể từ khi thành lập, chúng tôi cam kết mang đến dịch vụ khách hàng xuất sắc và trải nghiệm mua sắm tuyệt vời.',
        aboutParagraph2:
            'Sứ mệnh của chúng tôi là làm cho việc mua sắm trực tuyến trở nên thuận tiện, an toàn và thú vị cho mọi người. Chúng tôi tuyển chọn kỹ lưỡng các sản phẩm để đảm bảo rằng mỗi sản phẩm đều đáp ứng tiêu chuẩn chất lượng nghiêm ngặt và mang lại giá trị tốt nhất.',
        aboutParagraph3:
            'Với trang web thân thiện với người dùng, giao hàng nhanh chóng và hỗ trợ khách hàng tận tình, chúng tôi phấn đấu vượt qua mong đợi của bạn ở mọi bước trong hành trình mua sắm.',
        aboutImageUrl: '/assets/img/about.png',
        aboutStats: DEFAULT_ABOUT_STATS,
        contactPageTitle: 'Liên hệ',
        contactDirectTitle: 'LIÊN HỆ TRỰC TIẾP',
        contactVisitTitle: 'THĂM QUAN TRƯỜNG CỦA CHÚNG TÔI',
        contactVisitLine1: 'Học viện Công nghệ Bưu chính Viễn thông,',
        contactVisitLine2: 'Km 10 Đường Nguyễn Trãi, Phường Mỗ Lao, Quận Hà Đông, Hà Nội',
        contactWorkTitle: 'LÀM VIỆC VỚI CHÚNG TÔI',
        contactWorkSubtitle: 'Gửi email cho chúng tôi:',
        contactFormHeading: 'Liên hệ với chúng tôi',
        updatedAt: null,
    };
}
