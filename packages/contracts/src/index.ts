import { z } from 'zod';

// ============================================================================
// Enums & Role Mappings
// ============================================================================

export enum RoleCode {
    ADMIN = 'ADMIN',
    STAFF = 'STAFF',
    CUSTOMER = 'CUSTOMER',
}

export const LEGACY_ROLE_MAP: Record<string, RoleCode> = {
    DIRE: RoleCode.ADMIN,
    STAF: RoleCode.STAFF,
    CUST: RoleCode.CUSTOMER,
    ADMIN: RoleCode.ADMIN,
    STAFF: RoleCode.STAFF,
    CUSTOMER: RoleCode.CUSTOMER,
};

export const ROLE_LEGACY_DISPLAY_MAP: Record<
    RoleCode,
    { legacyCode: string; displayName: string }
> = {
    [RoleCode.ADMIN]: { legacyCode: 'DIRE', displayName: 'Directors' },
    [RoleCode.STAFF]: { legacyCode: 'STAF', displayName: 'Staffs' },
    [RoleCode.CUSTOMER]: { legacyCode: 'CUST', displayName: 'Customers' },
};

export enum OrderStatus {
    PENDING = 'PENDING',
    CONFIRMED = 'CONFIRMED',
    PROCESSING = 'PROCESSING',
    COMPLETED = 'COMPLETED',
    CANCELLED = 'CANCELLED',
}

export enum PaymentStatus {
    PENDING = 'PENDING',
    PAID = 'PAID',
    REFUND_PENDING = 'REFUND_PENDING',
    FAILED = 'FAILED',
    CANCELLED = 'CANCELLED',
    REFUNDED = 'REFUNDED',
}

export enum OrderCancelReason {
    RESERVATION_EXPIRED = 'RESERVATION_EXPIRED',
    STAFF_CANCELLED = 'STAFF_CANCELLED',
    CUSTOMER_CANCELLED = 'CUSTOMER_CANCELLED',
    PAYMENT_FAILED = 'PAYMENT_FAILED',
    PAYMENT_AMOUNT_MISMATCH = 'PAYMENT_AMOUNT_MISMATCH',
}

export enum PaymentProviderCode {
    VNPAY = 'VNPAY',
    MOCK = 'MOCK',
    COD = 'COD',
}

export const ALLOWED_ORDER_STATUS_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
    [OrderStatus.PENDING]: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
    [OrderStatus.CONFIRMED]: [OrderStatus.PROCESSING, OrderStatus.COMPLETED, OrderStatus.CANCELLED],
    [OrderStatus.PROCESSING]: [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
    [OrderStatus.COMPLETED]: [],
    [OrderStatus.CANCELLED]: [],
};

export function getAllowedNextOrderStatuses(
    orderStatus: OrderStatus,
    paymentStatus: PaymentStatus,
    paymentMethod?: PaymentProviderCode,
): OrderStatus[] {
    if (orderStatus === OrderStatus.COMPLETED || orderStatus === OrderStatus.CANCELLED) {
        return [];
    }
    if (paymentStatus !== PaymentStatus.PAID && paymentMethod !== PaymentProviderCode.COD) {
        return [OrderStatus.CANCELLED];
    }
    return ALLOWED_ORDER_STATUS_TRANSITIONS[orderStatus] ?? [];
}

// ============================================================================
// Standard API Wrappers
// ============================================================================

export interface ApiSuccessResponse<T> {
    success: true;
    data: T;
    requestId?: string;
}

export interface PaginatedData<T> {
    items: T[];
    page: number;
    limit: number;
    totalItems: number;
    totalPages: number;
}

export interface ApiErrorResponse {
    success: false;
    statusCode: number;
    error: string;
    message: string | string[];
    requestId?: string;
    timestamp: string;
    path: string;
}

// ============================================================================
// Auth & Users Contracts
// ============================================================================

export interface RoleDto {
    id: string;
    code: RoleCode;
    legacyCode: string;
    name: string;
    description: string | null;
}

export interface UserDto {
    id: number;
    username: string;
    fullname: string;
    email: string;
    avatarUrl: string;
    avatarMediaId: string | null;
    isActive: boolean;
    requiresPasswordReset: boolean;
    deletedAt?: string | null;
    roles: RoleCode[];
    createdAt: string;
    updatedAt: string;
}

export interface AuthSessionDto {
    authenticated: boolean;
    user: UserDto | null;
    csrfToken: string;
    oauthGoogleEnabled: boolean;
    paymentProviders: {
        defaultProvider: PaymentProviderCode;
        vnpayEnabled: boolean;
        mockEnabled: boolean;
    };
    checkoutConfig?: {
        exchangeRateUsdToVnd: number;
        domesticShippingFeeUsd: string;
        internationalShippingFeeUsd: string;
    };
}

export interface UserAuthorityEntryDto {
    id: string;
    userId: number;
    username: string;
    roleCode: RoleCode;
    legacyRoleCode: string;
}

// ============================================================================
// Catalog & Media Contracts
// ============================================================================

export interface CategoryDto {
    id: string;
    name: string;
    note: string;
    description: string;
    productCount?: number;
    deletedAt?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface MediaVariantUrlsDto {
    thumbnail: string;
    detail: string;
    avatar?: string;
    original?: string;
}

export interface MediaDto {
    id: string;
    purpose: 'PRODUCT' | 'CATEGORY' | 'AVATAR' | 'DOCUMENT';
    originalFilename: string;
    mimeType: string;
    size: number;
    width: number | null;
    height: number | null;
    checksum: string;
    url: string;
    variants: MediaVariantUrlsDto;
    createdAt: string;
}

export interface ProductDto {
    id: number;
    name: string;
    price: string;
    priceNumber: number;
    currency: string;
    quantity: number;
    available: boolean;
    imageUrl: string;
    thumbnailUrl: string;
    primaryMediaId: string | null;
    categoryId: string;
    category: {
        id: string;
        name: string;
        note: string;
        description: string;
    };
    averageRating?: number;
    reviewCount?: number;
    createDate: string;
    deletedAt?: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ProductDetailDto extends ProductDto {
    relatedProducts: ProductDto[];
}

// ============================================================================
// Cart & Wishlist Contracts
// ============================================================================

export interface CartItemDto {
    productId: number;
    quantity: number;
    unitPrice: string;
    unitPriceNumber: number;
    subtotal: string;
    subtotalNumber: number;
    addedAt: string;
    product: {
        id: number;
        name: string;
        imageUrl: string;
        thumbnailUrl: string;
        price: string;
        priceNumber: number;
        quantity: number;
        available: boolean;
    };
}

export interface CartDto {
    items: CartItemDto[];
    totalQuantity: number;
    totalAmount: string;
    totalAmountNumber: number;
    currency: string;
}

export interface WishlistDto {
    items: ProductDto[];
    productIds: number[];
    count: number;
}

// ============================================================================
// Orders, Payments & Dashboard Contracts
// ============================================================================

export interface OrderItemDto {
    id: string;
    productId: number | null;
    productNameSnapshot: string;
    productImageSnapshot: string;
    unitPrice: string;
    unitPriceNumber: number;
    quantity: number;
    lineTotal: string;
    lineTotalNumber: number;
}

export interface PaymentDto {
    id: string;
    provider: PaymentProviderCode;
    status: PaymentStatus;
    transactionRef: string;
    externalTransactionId: string | null;
    refundRequestId?: string | null;
    refundTransactionId?: string | null;
    refundReason?: string | null;
    refundRequestedAt?: string | null;
    refundedAt?: string | null;
    amountUsd: string;
    exchangeRateUsdToVnd: number | null;
    amountVnd: string | null;
    responseCode: string | null;
    paidAt: string | null;
    createdAt: string;
}

export interface OrderDto {
    id: number;
    orderCode: string;
    userId: number;
    username: string;
    customerFullname: string;
    customerEmail: string;
    address: string;
    country: string | null;
    postalCode: string | null;
    orderStatus: OrderStatus;
    paymentStatus: PaymentStatus;
    currency: string;
    subtotalAmount?: string;
    couponCode?: string | null;
    discountAmount?: string;
    shippingFeeUsd?: string;
    totalAmount: string;
    totalAmountNumber: number;
    exchangeRateUsdToVnd?: number;
    totalAmountVnd?: string | null;
    paymentMethod?: PaymentProviderCode;
    vnpayTransactionId: string | null;
    trackingCode?: string | null;
    customerNote?: string | null;
    internalNote?: string | null;
    reservationExpiresAt?: string | null;
    cancelReason?: OrderCancelReason | null;
    canContinuePayment?: boolean;
    createDate: string;
    createdAt: string;
    items: OrderItemDto[];
    payments?: PaymentDto[];
}

export interface CheckoutQuoteLineDto {
    productId: number;
    productName: string;
    imageUrl: string;
    thumbnailUrl: string;
    quantity: number;
    unitPriceUsd: string;
    subtotalUsd: string;
    lineAmountVnd: number;
    liveStock: number;
    available: boolean;
}

export interface CheckoutQuoteDto {
    country: string;
    isDomesticVietnam: boolean;
    currency: string;
    subtotalUsd: string;
    discountUsd?: string;
    couponCode?: string | null;
    couponMessage?: string | null;
    shippingFeeUsd: string;
    totalUsd: string;
    exchangeRateUsdToVnd: number;
    subtotalVnd: number;
    discountVnd?: number;
    shippingFeeVnd: number;
    totalVnd: number;
    vnpAmountMinor: number;
    totalQuantity: number;
    items: CheckoutQuoteLineDto[];
}

export interface CheckoutRequestPayload {
    address: string;
    country?: string;
    postalCode?: string;
    provider?: PaymentProviderCode;
    couponCode?: string;
    customerNote?: string;
    confirmPriceChange?: boolean;
    expectedTotalUsd?: string;
    idempotencyKey?: string;
}

export interface CheckoutResultDto {
    order: OrderDto;
    paymentId: string;
    provider: PaymentProviderCode;
    paymentUrl: string;
}

export interface MockPaymentContextDto {
    paymentId: string;
    transactionRef: string;
    status: string;
    orderId: number;
    orderCode: string;
    amountUsd: string;
    amountVnd: string;
    exchangeRateUsdToVnd: number;
}

export interface ContinuePaymentResultDto {
    orderId: number;
    orderCode: string;
    paymentId: string;
    provider: PaymentProviderCode;
    amountUsd: string;
    amountVnd: string;
    reservationExpiresAt: string;
    paymentUrl: string;
}

export enum InventoryTxType {
    INITIAL_SEED = 'INITIAL_SEED',
    RESERVE = 'RESERVE',
    COMMIT = 'COMMIT',
    RELEASE = 'RELEASE',
    ADMIN_ADJUST = 'ADMIN_ADJUST',
}

export type AdminOrderOverrideInventoryAction = 'NONE' | 'RELEASE' | 'RESERVE';

export interface AdminOrderOverridePayload {
    address?: string;
    country?: string;
    postalCode?: string;
    orderStatus?: OrderStatus;
    paymentStatus?: PaymentStatus;
    cancelReason?: OrderCancelReason | null;
    vnpayTransactionId?: string | null;
    shippingFeeUsd?: string;
    totalAmount?: string;
    inventoryAction?: AdminOrderOverrideInventoryAction;
    overrideReason: string;
}

export interface InventoryTransactionDto {
    id: string;
    productId: number;
    productName: string;
    orderId: number | null;
    orderCode: string | null;
    actorUserId: number | null;
    actorUsername: string | null;
    type: InventoryTxType;
    quantityDelta: number;
    balanceAfter: number;
    note: string | null;
    createdAt: string;
}

export interface InventorySummaryDto {
    activeSkuCount: number;
    totalStockUnits: number;
    lowStockCount: number;
    outOfStockCount: number;
    hiddenProductCount: number;
    deletedProductCount: number;
    expiredReservationOrderCount: number;
}

export interface AdminInventoryAdjustPayload {
    productId: number;
    mode: 'DELTA' | 'SET';
    quantity: number;
    note: string;
    available?: boolean;
}

export interface AuditLogDto {
    id: string;
    actorUserId: number | null;
    actorUsername: string | null;
    actorFullname: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    metadata: Record<string, unknown> | null;
    ipAddress: string | null;
    createdAt: string;
}

export enum ContactTicketStatus {
    NEW = 'NEW',
    IN_PROGRESS = 'IN_PROGRESS',
    RESOLVED = 'RESOLVED',
}

export interface AdminContactMessageDto {
    id: string;
    name: string;
    email: string;
    phone: string;
    message: string;
    status: ContactTicketStatus;
    staffNote: string | null;
    handledByUserId: number | null;
    handledAt: string | null;
    ipAddress: string | null;
    createdAt: string;
}

export interface UpdateContactTicketPayload {
    status: ContactTicketStatus;
    staffNote?: string | null;
}

export interface OrderSupportNotePayload {
    trackingCode?: string | null;
    internalNote?: string | null;
}

export interface CustomerSupportSummaryDto {
    user: UserDto;
    stats: {
        totalOrders: number;
        paidOrders: number;
        refundPendingOrders: number;
        cancelledOrders: number;
        totalSpentUsd: string;
        cartItemCount: number;
        cartSubtotalUsd: string;
        wishlistCount: number;
    };
    recentOrders: Array<{
        id: number;
        orderCode: string;
        orderStatus: OrderStatus;
        paymentStatus: PaymentStatus;
        totalAmount: string;
        trackingCode: string | null;
        createdAt: string;
    }>;
    currentCartItems: Array<{
        productId: number;
        productName: string;
        quantity: number;
        unitPrice: string;
        livePrice: string;
        liveStock: number;
        available: boolean;
    }>;
    recentContacts: AdminContactMessageDto[];
}

export interface SiteHeroSlideDto {
    id: string;
    bgWebp: string;
    bgFallback: string;
    subTitle: string;
    title: string;
    offer: string;
    desc: string;
    ctaText: string;
    ctaHref: string;
}

export interface SiteAboutStatDto {
    value: string;
    label: string;
}

export interface SiteSettingsDto {
    storeName: string;
    siteTitle: string;
    logoUrl: string;
    brandAccentColor: string;
    hotline: string;
    supportEmail: string;
    storeAddress: string;
    workingHours: string;
    copyrightText: string;
    announcementEnabled: boolean;
    announcementText: string;
    announcementLink: string;
    maintenanceMode: boolean;
    maintenanceMessage: string;
    domesticShippingFeeUsd: string;
    internationalShippingFeeUsd: string;
    exchangeRateUsdToVnd: number;
    orderReservationTtlMinutes: number;
    lowStockThreshold: number;
    checkoutNotice: string;
    heroSlides: SiteHeroSlideDto[];
    aboutPageTitle: string;
    aboutHeading: string;
    aboutParagraph1: string;
    aboutParagraph2: string;
    aboutParagraph3: string;
    aboutImageUrl: string;
    aboutStats: SiteAboutStatDto[];
    contactPageTitle: string;
    contactDirectTitle: string;
    contactVisitTitle: string;
    contactVisitLine1: string;
    contactVisitLine2: string;
    contactWorkTitle: string;
    contactWorkSubtitle: string;
    contactFormHeading: string;
    updatedAt: string | null;
}

export type UpdateSiteSettingsPayload = Partial<Omit<SiteSettingsDto, 'updatedAt'>>;

export interface AdminNewsletterSubscriberDto {
    id: string;
    email: string;
    isActive: boolean;
    ipAddress: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface DashboardActivityItemDto {
    id: string;
    dateLabel: string;
    action: string;
    summary: string;
    actorUsername: string | null;
    createdAt: string;
}

export interface DashboardSummaryDto {
    productCount: number;
    categoryCount: number;
    customerCount: number;
    paidOrderCount: number;
    totalOrderCount: number;
    revenueUsd: string;
    revenueUsdNumber: number;
    revenueFormatted: string;
    latestCustomer: UserDto | null;
    recentActivities: DashboardActivityItemDto[];
    revenueByDay: Array<{ date: string; revenue: number; orders: number }>;
    periodDays: number;
    periodRevenueUsd: string;
    periodRevenueFormatted: string;
    periodPaidOrderCount: number;
    averageOrderValueUsd: string;
    averageOrderValueFormatted: string;
    paymentSuccessRate: number;
    refundedOrderCount: number;
    refundedAmountUsd: string;
    refundedAmountFormatted: string;
    refundPendingCount: number;
    refundPendingAmountUsd: string;
    refundPendingAmountFormatted: string;
    pendingOrderCount: number;
    expiredReservationOrderCount: number;
    lowStockProductCount: number;
    outOfStockProductCount: number;
    hiddenProductCount: number;
    deletedProductCount: number;
    lockedCustomerCount: number;
    deletedCustomerCount: number;
    contactMessageCount: number;
    openContactCount?: number;
    newsletterSubscriberCount: number;
    lowStockThreshold?: number;
    orderStatusBreakdown: Array<{ status: OrderStatus; count: number }>;
    paymentStatusBreakdown: Array<{ status: PaymentStatus; count: number; amountUsd: number }>;
    topProducts: Array<{
        productId: number | null;
        productName: string;
        unitsSold: number;
        revenueUsd: number;
    }>;
    categoryBreakdown: Array<{
        categoryId: string;
        categoryName: string;
        productCount: number;
        stockUnits: number;
        revenueUsd: number;
    }>;
    lowStockProducts: Array<{
        id: number;
        name: string;
        categoryName: string;
        quantity: number;
        price: string;
        available: boolean;
    }>;
    attentionOrders: Array<{
        id: number;
        orderCode: string;
        customerFullname: string;
        orderStatus: OrderStatus;
        paymentStatus: PaymentStatus;
        totalAmount: string;
        createdAt: string;
        reservationExpiresAt: string | null;
    }>;
}

// ============================================================================
// Zod Validation Schemas (Shared Frontend/Backend validation rules)
// ============================================================================

export const loginSchema = z.object({
    username: z.string().trim().min(1, 'Vui lòng nhập tên đăng nhập').max(100),
    password: z.string().min(1, 'Vui lòng nhập mật khẩu').max(255),
    rememberMe: z.boolean(),
});

export const registerSchema = z.object({
    username: z
        .string()
        .trim()
        .min(3, 'Tên đăng nhập phải từ 3 đến 50 ký tự')
        .max(50)
        .regex(/^[a-zA-Z0-9._@-]+$/, 'Tên đăng nhập chỉ chứa chữ, số và ký tự . _ @ -'),
    password: z.string().min(6, 'Mật khẩu phải từ 6 đến 128 ký tự').max(128),
    fullname: z.string().trim().min(1, 'Họ tên không được để trống').max(100),
    email: z.string().trim().email('Email không đúng định dạng').max(150),
});

export const forgotPasswordSchema = z.object({
    email: z.string().trim().email('Email không đúng định dạng').max(150),
});

export const resetPasswordSchema = z
    .object({
        token: z.string().trim().min(10, 'Token không hợp lệ'),
        password: z.string().min(6, 'Mật khẩu mới phải từ 6 ký tự').max(128),
        confirmPassword: z.string().min(6, 'Vui lòng xác nhận mật khẩu'),
    })
    .refine((val) => val.password === val.confirmPassword, {
        message: 'Mật khẩu xác nhận không khớp!',
        path: ['confirmPassword'],
    });

export const changePasswordSchema = z
    .object({
        currentPassword: z.string().min(1, 'Vui lòng nhập mật khẩu hiện tại'),
        newPassword: z.string().min(6, 'Mật khẩu mới phải từ 6 ký tự').max(128),
        confirmPassword: z.string().min(6, 'Vui lòng xác nhận mật khẩu mới'),
    })
    .refine((val) => val.newPassword === val.confirmPassword, {
        message: 'Mật khẩu xác nhận không khớp!',
        path: ['confirmPassword'],
    });

export const checkoutSchema = z.object({
    address: z.string().trim().min(3, 'Vui lòng nhập địa chỉ giao hàng').max(255),
    country: z.string().trim().max(80).optional().default('Vietnam'),
    postalCode: z.string().trim().max(30).optional().default(''),
    provider: z.nativeEnum(PaymentProviderCode).optional(),
    couponCode: z.string().trim().max(40).optional(),
    customerNote: z.string().trim().max(500).optional(),
    confirmPriceChange: z.boolean().optional().default(false),
    expectedTotalUsd: z
        .string()
        .trim()
        .regex(/^\d+(\.\d{1,2})?$/, 'Tổng tiền dự kiến không hợp lệ')
        .optional(),
    idempotencyKey: z.string().trim().min(8).max(100).optional(),
});

export const newsletterSubscribeSchema = z.object({
    email: z.string().trim().email('Vui lòng nhập địa chỉ email hợp lệ').max(150),
});

export const categoryFormSchema = z.object({
    id: z.string().trim().max(10).optional().or(z.literal('')),
    name: z.string().trim().min(1, 'Tên danh mục không được để trống').max(100),
    note: z.string().trim().max(255).default(''),
    description: z.string().trim().max(500).default(''),
});

export const productFormSchema = z.object({
    name: z.string().trim().min(1, 'Tên sản phẩm không được để trống').max(150),
    price: z.coerce.number().min(0, 'Giá sản phẩm không được âm').max(9999999),
    quantity: z.coerce.number().int().min(0, 'Số lượng không được âm').max(1000000),
    categoryId: z.string().trim().min(1, 'Vui lòng chọn danh mục'),
    available: z.boolean().default(true),
    createDate: z.string().optional(),
    primaryMediaId: z.string().nullable().optional(),
    imageUrl: z.string().optional(),
});

export const contactFormSchema = z.object({
    name: z.string().trim().min(1, 'Vui lòng nhập tên của bạn').max(100),
    email: z.string().trim().email('Email không đúng định dạng').max(150),
    phone: z.string().trim().max(30),
    message: z.string().trim().min(3, 'Vui lòng nhập nội dung tin nhắn').max(5000),
});

// ============================================================================
// Customer Self-Service Contracts (Profile, Address Book, Reviews, Order Track)
// ============================================================================

export type ProductSortOption = 'id_asc' | 'newest' | 'price_asc' | 'price_desc';

export interface UserAddressDto {
    id: string;
    label: string;
    recipientName: string;
    phone: string;
    address: string;
    country: string;
    postalCode: string;
    isDefault: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface CreateUserAddressPayload {
    label?: string;
    recipientName: string;
    phone?: string;
    address: string;
    country?: string;
    postalCode?: string;
    isDefault?: boolean;
}

export type UpdateUserAddressPayload = Partial<CreateUserAddressPayload>;

export interface UpdateMyProfilePayload {
    fullname?: string;
    email?: string;
    avatarMediaId?: string | null;
}

export interface ProductReviewDto {
    id: string;
    productId: number;
    userId: number;
    authorName: string;
    authorUsername: string;
    authorAvatarUrl: string;
    rating: number;
    comment: string;
    verifiedPurchase: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface ProductReviewsResponseDto {
    productId: number;
    averageRating: number;
    totalReviews: number;
    ratingBreakdown: Record<1 | 2 | 3 | 4 | 5, number>;
    items: ProductReviewDto[];
}

export interface UpsertProductReviewPayload {
    rating: number;
    comment: string;
}

export interface PublicOrderTrackingDto {
    orderCode: string;
    orderStatus: OrderStatus;
    paymentStatus: PaymentStatus;
    trackingCode: string | null;
    country: string | null;
    totalAmountUsd: string;
    totalAmountVnd: string | null;
    itemCount: number;
    createdAt: string;
    reservationExpiresAt: string | null;
    cancelReason: OrderCancelReason | null;
    items: Array<{
        productName: string;
        quantity: number;
        unitPriceUsd: string;
    }>;
}

export const updateProfileSchema = z.object({
    fullname: z.string().trim().min(1, 'Họ tên không được để trống').max(120),
    email: z.string().trim().email('Email không đúng định dạng').max(150),
});

export const userAddressSchema = z.object({
    label: z.string().trim().min(1, 'Vui lòng nhập nhãn địa chỉ').max(60).default('Nhà riêng'),
    recipientName: z.string().trim().min(1, 'Vui lòng nhập tên người nhận').max(120),
    phone: z.string().trim().max(30).default(''),
    address: z.string().trim().min(3, 'Vui lòng nhập địa chỉ giao hàng chi tiết').max(255),
    country: z.string().trim().min(1).max(80).default('Vietnam'),
    postalCode: z.string().trim().max(30).default(''),
    isDefault: z.boolean().default(false),
});

export const productReviewSchema = z.object({
    rating: z.coerce.number().int().min(1, 'Vui lòng chọn số sao').max(5),
    comment: z
        .string()
        .trim()
        .min(3, 'Vui lòng nhập nhận xét tối thiểu 3 ký tự')
        .max(2000, 'Nhận xét tối đa 2000 ký tự'),
});

export const orderTrackSchema = z.object({
    orderCode: z.string().trim().min(4, 'Vui lòng nhập mã đơn hàng (VD: WS-...)').max(40),
    email: z.string().trim().email('Vui lòng nhập email đặt hàng hợp lệ').max(150),
});

// ============================================================================
// Coupons / Vouchers Contracts
// ============================================================================

export enum CouponDiscountType {
    PERCENT = 'PERCENT',
    FIXED_USD = 'FIXED_USD',
}

export interface CouponDto {
    id: string;
    code: string;
    description: string;
    discountType: CouponDiscountType;
    discountValue: string;
    discountValueNumber: number;
    minOrderUsd: string;
    minOrderUsdNumber: number;
    maxDiscountUsd: string | null;
    maxDiscountUsdNumber: number | null;
    usageLimit: number | null;
    usedCount: number;
    isActive: boolean;
    startsAt: string | null;
    expiresAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface CouponValidationResultDto {
    valid: boolean;
    code: string;
    discountUsd: string;
    message: string;
    coupon?: Pick<
        CouponDto,
        'code' | 'description' | 'discountType' | 'discountValue' | 'minOrderUsd' | 'maxDiscountUsd'
    >;
}

export interface CreateCouponPayload {
    code: string;
    description?: string;
    discountType: CouponDiscountType;
    discountValue: number;
    minOrderUsd?: number;
    maxDiscountUsd?: number | null;
    usageLimit?: number | null;
    isActive?: boolean;
    startsAt?: string | null;
    expiresAt?: string | null;
}

export type UpdateCouponPayload = Partial<CreateCouponPayload>;

export const couponFormSchema = z.object({
    code: z
        .string()
        .trim()
        .min(3, 'Mã giảm giá tối thiểu 3 ký tự')
        .max(40, 'Mã giảm giá tối đa 40 ký tự')
        .regex(/^[A-Za-z0-9_-]+$/, 'Mã chỉ chứa chữ cái, số, dấu - hoặc _'),
    description: z.string().trim().max(255).default(''),
    discountType: z.nativeEnum(CouponDiscountType),
    discountValue: z.coerce.number().positive('Giá trị giảm phải lớn hơn 0').max(100000),
    minOrderUsd: z.coerce.number().min(0, 'Đơn tối thiểu không được âm').default(0),
    maxDiscountUsd: z.union([z.coerce.number().positive(), z.literal(''), z.null()]).optional(),
    usageLimit: z.union([z.coerce.number().int().positive(), z.literal(''), z.null()]).optional(),
    isActive: z.boolean().default(true),
    startsAt: z.string().nullable().optional(),
    expiresAt: z.string().nullable().optional(),
});
