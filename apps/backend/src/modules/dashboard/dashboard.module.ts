import {
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Injectable,
    Module,
    Optional,
    Post,
    Query,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrderStatusEnum, PaymentStatusEnum } from '@prisma/client';
import { DashboardSummaryDto, OrderStatus, PaymentStatus, RoleCode } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    type RequestWithAuth,
    Roles,
} from '../../common/decorators/auth.decorators';
import { AuditLogsService } from '../audit-logs/audit-logs.module';
import { AppSettingsService } from '../app-settings/app-settings.module';
import { toUserDto } from '../users/user.mapper';

const DASHBOARD_CACHE_TTL = 60; // 1 minute

const MONTH_SHORT = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
];

function formatActivityDateLabel(date: Date): string {
    return `${date.getDate()}/ ${MONTH_SHORT[date.getMonth()]}`;
}

function summarizeAuditAction(
    action: string,
    entityType: string,
    entityId: string | null,
    actorName: string | null,
): string {
    const who = actorName ? `${actorName}` : 'System';
    const ref = entityId ? ` #${entityId}` : '';
    switch (action) {
        case 'ORDER_PAID':
        case 'PAYMENT_CONFIRMED':
            return `${who} hoàn tất thanh toán đơn hàng${ref}.`;
        case 'ORDER_CHECKOUT_CREATED':
            return `${who} khởi tạo đơn đặt hàng mới${ref}.`;
        case 'ORDER_STATUS_UPDATED':
            return `${who} cập nhật trạng thái đơn hàng${ref}.`;
        case 'ADMIN_ORDER_OVERRIDE':
            return `${who} can thiệp ngoại lệ trực tiếp trên đơn hàng${ref}.`;
        case 'ORDER_REFUND_CONFIRMED':
            return `${who} xác nhận hoàn tiền đơn hàng${ref}.`;
        case 'PRODUCT_CREATED':
            return `${who} đã thêm sản phẩm mới${ref}.`;
        case 'PRODUCT_UPDATED':
            return `${who} đã cập nhật thông tin sản phẩm${ref}.`;
        case 'PRODUCT_DELETED':
            return `${who} đã ngừng kinh doanh sản phẩm${ref}.`;
        case 'ADMIN_PRODUCT_RESTORED':
            return `${who} đã khôi phục sản phẩm${ref}.`;
        case 'ADMIN_INVENTORY_ADJUSTED':
            return `${who} đã điều chỉnh tồn kho sản phẩm${ref}.`;
        case 'ADMIN_EXPIRED_RESERVATIONS_RELEASED':
            return `${who} đã giải phóng tồn kho đơn quá hạn.`;
        case 'CATEGORY_CREATED':
        case 'CATEGORY_UPDATED':
            return `${who} đã cập nhật danh mục${ref}.`;
        case 'ADMIN_CATEGORY_RESTORED':
            return `${who} đã khôi phục danh mục${ref}.`;
        case 'USER_REGISTERED':
            return `Tài khoản khách hàng mới đăng ký${ref}.`;
        case 'ADMIN_USER_RESTORED':
            return `${who} đã khôi phục tài khoản${ref}.`;
        case 'ADMIN_USER_SESSIONS_REVOKED':
            return `${who} đã thu hồi toàn bộ phiên đăng nhập của tài khoản${ref}.`;
        case 'ADMIN_CACHE_CLEARED':
            return `${who} đã xóa làm mới bộ nhớ đệm hệ thống.`;
        case 'ADMIN_SITE_SETTINGS_UPDATED':
            return `${who} đã cập nhật cấu hình cửa hàng & giao diện không cần code.`;
        case 'ADMIN_SITE_SETTINGS_RESET':
            return `${who} đã khôi phục cấu hình ứng dụng về mặc định.`;
        case 'ORDER_SUPPORT_NOTE_UPDATED':
            return `${who} cập nhật ghi chú vận hành / mã vận đơn cho đơn hàng${ref}.`;
        case 'CONTACT_TICKET_UPDATED':
            return `${who} cập nhật trạng thái xử lý yêu cầu liên hệ${ref}.`;
        case 'STAFF_PASSWORD_RESET_ISSUED':
            return `${who} đã cấp liên kết đặt lại mật khẩu hỗ trợ khách hàng${ref}.`;
        case 'ROLE_GRANTED':
        case 'ROLE_REVOKED':
            return `${who} đã thay đổi phân quyền hệ thống (${ref.trim()}).`;
        default:
            return `${who} thực hiện ${action.toLowerCase().replace(/_/g, ' ')} trên ${entityType}${ref}.`;
    }
}

function normalizePeriodDays(raw?: number): 7 | 30 | 90 {
    if (raw === 30) return 30;
    if (raw === 90) return 90;
    return 7;
}

@Injectable()
export class DashboardService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
        private readonly auditLogs: AuditLogsService,
        @Optional() private readonly appSettings?: AppSettingsService,
    ) {}

    async clearSystemCaches(
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ clearedPrefixes: string[]; clearedAt: string }> {
        const prefixes = [
            'cache:dashboard:',
            'cache:products:',
            'cache:categories:',
            'cache:settings:',
        ];
        await Promise.all(prefixes.map((p) => this.redis.invalidateByPrefix(p)));

        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_CACHE_CLEARED',
            entityType: 'System',
            entityId: 'redis-cache',
            metadata: { prefixes },
            ipAddress,
        });

        return {
            clearedPrefixes: prefixes,
            clearedAt: new Date().toISOString(),
        };
    }

    async getSummary(rawDays?: number): Promise<DashboardSummaryDto> {
        const periodDays = normalizePeriodDays(rawDays);
        const cacheKey = `cache:dashboard:summary:${periodDays}`;
        const cached = await this.redis.getJson<DashboardSummaryDto>(cacheKey);
        if (cached) {
            return cached;
        }

        const runtimeCfg = this.appSettings
            ? await this.appSettings.getRuntimeBusinessConfig()
            : { lowStockThreshold: 5 };
        const lowStockThreshold = runtimeCfg.lowStockThreshold;

        const now = new Date();
        const periodStart = new Date(now.getTime() - (periodDays - 1) * 24 * 3600 * 1000);
        periodStart.setUTCHours(0, 0, 0, 0);

        const [
            productCount,
            categoryCount,
            customerCount,
            totalOrderCount,
            revenueAgg,
            refundedAgg,
            refundPendingAgg,
            pendingOrderCount,
            expiredReservationOrderCount,
            lowStockProductCount,
            outOfStockProductCount,
            hiddenProductCount,
            deletedProductCount,
            lockedCustomerCount,
            deletedCustomerCount,
            contactMessageCount,
            openContactCount,
            newsletterSubscriberCount,
            latestUser,
            recentAudits,
            periodPaidOrders,
            orderStatusGroups,
            paymentStatusGroups,
            paidOrderItems,
            categoriesWithProducts,
            lowStockRows,
            attentionOrderRows,
        ] = await Promise.all([
            this.prisma.product.count({ where: { deletedAt: null } }),
            this.prisma.category.count({ where: { deletedAt: null } }),
            this.prisma.user.count({ where: { deletedAt: null } }),
            this.prisma.order.count(),
            this.prisma.order.aggregate({
                where: {
                    paymentStatus: PaymentStatusEnum.PAID,
                    orderStatus: { not: OrderStatusEnum.CANCELLED },
                },
                _sum: { totalAmount: true },
                _count: { id: true },
            }),
            this.prisma.order.aggregate({
                where: { paymentStatus: PaymentStatusEnum.REFUNDED },
                _sum: { totalAmount: true },
                _count: { id: true },
            }),
            this.prisma.order.aggregate({
                where: { paymentStatus: PaymentStatusEnum.REFUND_PENDING },
                _sum: { totalAmount: true },
                _count: { id: true },
            }),
            this.prisma.order.count({
                where: { orderStatus: OrderStatusEnum.PENDING },
            }),
            this.prisma.order.count({
                where: {
                    orderStatus: OrderStatusEnum.PENDING,
                    paymentStatus: PaymentStatusEnum.PENDING,
                    inventoryReleasedAt: null,
                    reservationExpiresAt: { lt: now },
                },
            }),
            this.prisma.product.count({
                where: {
                    deletedAt: null,
                    available: true,
                    quantity: { gt: 0, lte: lowStockThreshold },
                },
            }),
            this.prisma.product.count({
                where: { deletedAt: null, quantity: { lte: 0 } },
            }),
            this.prisma.product.count({
                where: { deletedAt: null, available: false },
            }),
            this.prisma.product.count({
                where: { deletedAt: { not: null } },
            }),
            this.prisma.user.count({
                where: { deletedAt: null, isActive: false },
            }),
            this.prisma.user.count({
                where: { deletedAt: { not: null } },
            }),
            this.prisma.contactMessage.count(),
            this.prisma.contactMessage.count({ where: { status: { not: 'RESOLVED' } } }),
            this.prisma.newsletterSubscriber.count({ where: { isActive: true } }),
            this.prisma.user.findFirst({
                where: { deletedAt: null },
                orderBy: { id: 'desc' },
                include: { userRoles: { include: { role: true } } },
            }),
            this.auditLogs.findRecent(10),
            this.prisma.order.findMany({
                where: {
                    paymentStatus: PaymentStatusEnum.PAID,
                    orderStatus: { not: OrderStatusEnum.CANCELLED },
                    createdAt: { gte: periodStart },
                },
                select: { createdAt: true, totalAmount: true },
            }),
            this.prisma.order.groupBy({
                by: ['orderStatus'],
                _count: { id: true },
            }),
            this.prisma.order.groupBy({
                by: ['paymentStatus'],
                _count: { id: true },
                _sum: { totalAmount: true },
            }),
            this.prisma.orderItem.findMany({
                where: {
                    order: {
                        paymentStatus: PaymentStatusEnum.PAID,
                        orderStatus: { not: OrderStatusEnum.CANCELLED },
                    },
                },
                select: {
                    productId: true,
                    productNameSnapshot: true,
                    quantity: true,
                    lineTotal: true,
                    product: { select: { categoryId: true } },
                },
            }),
            this.prisma.category.findMany({
                where: { deletedAt: null },
                orderBy: { id: 'asc' },
                select: {
                    id: true,
                    name: true,
                    products: {
                        where: { deletedAt: null },
                        select: { quantity: true },
                    },
                },
            }),
            this.prisma.product.findMany({
                where: {
                    deletedAt: null,
                    OR: [{ quantity: { lte: lowStockThreshold } }, { available: false }],
                },
                orderBy: [{ quantity: 'asc' }, { id: 'asc' }],
                take: 8,
                include: { category: { select: { name: true } } },
            }),
            this.prisma.order.findMany({
                where: {
                    OR: [
                        { paymentStatus: PaymentStatusEnum.REFUND_PENDING },
                        {
                            orderStatus: OrderStatusEnum.PENDING,
                            paymentStatus: PaymentStatusEnum.PENDING,
                            reservationExpiresAt: { lt: now },
                        },
                        {
                            orderStatus: {
                                in: [OrderStatusEnum.CONFIRMED, OrderStatusEnum.PROCESSING],
                            },
                            paymentStatus: PaymentStatusEnum.PAID,
                        },
                    ],
                },
                orderBy: [{ createdAt: 'desc' }],
                take: 8,
                include: { user: { select: { fullname: true } } },
            }),
        ]);

        const revenueDec = revenueAgg._sum.totalAmount;
        const revenueUsd = revenueDec ? revenueDec.toFixed(2) : '0.00';
        const revenueUsdNumber = Number(revenueUsd);
        const paidOrderCount = revenueAgg._count.id;

        const aovNumber = paidOrderCount > 0 ? revenueUsdNumber / paidOrderCount : 0;
        const averageOrderValueUsd = aovNumber.toFixed(2);
        const paymentSuccessRate =
            totalOrderCount > 0 ? Number(((paidOrderCount / totalOrderCount) * 100).toFixed(1)) : 0;

        const refundedAmountUsd = refundedAgg._sum.totalAmount
            ? refundedAgg._sum.totalAmount.toFixed(2)
            : '0.00';
        const refundPendingAmountUsd = refundPendingAgg._sum.totalAmount
            ? refundPendingAgg._sum.totalAmount.toFixed(2)
            : '0.00';

        // Revenue by day bucket over periodDays
        const byDayMap = new Map<string, { revenue: number; orders: number }>();
        for (let i = periodDays - 1; i >= 0; i--) {
            const d = new Date(now.getTime() - i * 24 * 3600 * 1000);
            const key = d.toISOString().slice(0, 10);
            byDayMap.set(key, { revenue: 0, orders: 0 });
        }

        let periodRevenueNum = 0;
        for (const o of periodPaidOrders) {
            const key = o.createdAt.toISOString().slice(0, 10);
            const amt = Number(o.totalAmount.toFixed(2));
            periodRevenueNum += amt;
            const bucket = byDayMap.get(key) ?? { revenue: 0, orders: 0 };
            bucket.revenue = Number((bucket.revenue + amt).toFixed(2));
            bucket.orders += 1;
            byDayMap.set(key, bucket);
        }
        const periodRevenueUsd = periodRevenueNum.toFixed(2);

        // Top selling products + revenue by category
        const productStats = new Map<
            string,
            { productId: number | null; productName: string; unitsSold: number; revenueUsd: number }
        >();
        const categoryRevenueMap = new Map<string, number>();

        for (const item of paidOrderItems) {
            const lineAmt = Number(item.lineTotal.toFixed(2));
            const key = item.productId
                ? `id:${item.productId}`
                : `name:${item.productNameSnapshot}`;
            const cur = productStats.get(key) ?? {
                productId: item.productId,
                productName: item.productNameSnapshot,
                unitsSold: 0,
                revenueUsd: 0,
            };
            cur.unitsSold += item.quantity;
            cur.revenueUsd = Number((cur.revenueUsd + lineAmt).toFixed(2));
            productStats.set(key, cur);

            if (item.product?.categoryId) {
                const prevCatRev = categoryRevenueMap.get(item.product.categoryId) ?? 0;
                categoryRevenueMap.set(
                    item.product.categoryId,
                    Number((prevCatRev + lineAmt).toFixed(2)),
                );
            }
        }

        const topProducts = Array.from(productStats.values())
            .sort((a, b) => b.revenueUsd - a.revenueUsd || b.unitsSold - a.unitsSold)
            .slice(0, 5);

        const categoryBreakdown = categoriesWithProducts
            .map((cat) => ({
                categoryId: cat.id,
                categoryName: cat.name,
                productCount: cat.products.length,
                stockUnits: cat.products.reduce((sum, p) => sum + p.quantity, 0),
                revenueUsd: categoryRevenueMap.get(cat.id) ?? 0,
            }))
            .sort((a, b) => b.revenueUsd - a.revenueUsd || b.productCount - a.productCount);

        const orderStatusMap = new Map<string, number>(
            orderStatusGroups.map((g) => [g.orderStatus, g._count.id]),
        );
        const orderStatusBreakdown = Object.values(OrderStatus).map((status) => ({
            status,
            count: orderStatusMap.get(status) ?? 0,
        }));

        const paymentStatusMap = new Map<string, { count: number; amountUsd: number }>(
            paymentStatusGroups.map((g) => [
                g.paymentStatus,
                {
                    count: g._count.id,
                    amountUsd: Number(g._sum.totalAmount?.toFixed(2) ?? '0.00'),
                },
            ]),
        );
        const paymentStatusBreakdown = Object.values(PaymentStatus).map((status) => ({
            status,
            count: paymentStatusMap.get(status)?.count ?? 0,
            amountUsd: paymentStatusMap.get(status)?.amountUsd ?? 0,
        }));

        const summary: DashboardSummaryDto = {
            productCount,
            categoryCount,
            customerCount,
            paidOrderCount,
            totalOrderCount,
            revenueUsd,
            revenueUsdNumber,
            revenueFormatted: formatUsdPrice(revenueUsd, true),
            latestCustomer: latestUser ? toUserDto(latestUser) : null,
            recentActivities: recentAudits.map((a) => ({
                id: a.id,
                dateLabel: formatActivityDateLabel(a.createdAt),
                action: a.action,
                summary: summarizeAuditAction(
                    a.action,
                    a.entityType,
                    a.entityId,
                    a.actor?.fullname ?? a.actor?.username ?? null,
                ),
                actorUsername: a.actor?.username ?? null,
                createdAt: a.createdAt.toISOString(),
            })),
            revenueByDay: Array.from(byDayMap.entries()).map(([date, val]) => ({
                date,
                revenue: val.revenue,
                orders: val.orders,
            })),
            periodDays,
            periodRevenueUsd,
            periodRevenueFormatted: formatUsdPrice(periodRevenueUsd, true),
            periodPaidOrderCount: periodPaidOrders.length,
            averageOrderValueUsd,
            averageOrderValueFormatted: formatUsdPrice(averageOrderValueUsd, true),
            paymentSuccessRate,
            refundedOrderCount: refundedAgg._count.id,
            refundedAmountUsd,
            refundedAmountFormatted: formatUsdPrice(refundedAmountUsd, true),
            refundPendingCount: refundPendingAgg._count.id,
            refundPendingAmountUsd,
            refundPendingAmountFormatted: formatUsdPrice(refundPendingAmountUsd, true),
            pendingOrderCount,
            expiredReservationOrderCount,
            lowStockProductCount,
            outOfStockProductCount,
            hiddenProductCount,
            deletedProductCount,
            lockedCustomerCount,
            deletedCustomerCount,
            contactMessageCount,
            openContactCount,
            newsletterSubscriberCount,
            lowStockThreshold,
            orderStatusBreakdown,
            paymentStatusBreakdown,
            topProducts,
            categoryBreakdown,
            lowStockProducts: lowStockRows.map((p) => ({
                id: p.id,
                name: p.name,
                categoryName: p.category.name,
                quantity: p.quantity,
                price: p.price.toFixed(2),
                available: p.available,
            })),
            attentionOrders: attentionOrderRows.map((o) => ({
                id: o.id,
                orderCode: o.orderCode,
                customerFullname: o.user.fullname,
                orderStatus: o.orderStatus as unknown as OrderStatus,
                paymentStatus: o.paymentStatus as unknown as PaymentStatus,
                totalAmount: o.totalAmount.toFixed(2),
                createdAt: o.createdAt.toISOString(),
                reservationExpiresAt: o.reservationExpiresAt
                    ? o.reservationExpiresAt.toISOString()
                    : null,
            })),
        };

        await this.redis.setJson(cacheKey, summary, DASHBOARD_CACHE_TTL);
        return summary;
    }
}

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
    constructor(private readonly dashboardService: DashboardService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('summary')
    @ApiOperation({
        summary: 'Get Admin Dashboard statistics, charts, and operational exception alerts',
    })
    async getSummary(@Query('days') days?: string) {
        return this.dashboardService.getSummary(days ? Number(days) : undefined);
    }

    @Roles(RoleCode.ADMIN)
    @Post('clear-cache')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Clear Redis storefront & dashboard caches immediately (ADMIN only)',
    })
    async clearCache(@CurrentUser() actor: AuthenticatedSessionUser, @Req() req: RequestWithAuth) {
        return this.dashboardService.clearSystemCaches(actor, req.ip);
    }
}

@Module({
    controllers: [DashboardController],
    providers: [DashboardService],
    exports: [DashboardService],
})
export class DashboardModule {}
