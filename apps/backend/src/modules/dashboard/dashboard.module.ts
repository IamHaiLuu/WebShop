import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrderStatusEnum, PaymentStatusEnum } from '@prisma/client';
import { DashboardSummaryDto, RoleCode } from '@webshop/contracts';
import { formatUsdPrice } from '@webshop/shared-utils';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { Roles } from '../../common/decorators/auth.decorators';
import { AuditLogsService } from '../audit-logs/audit-logs.module';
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
        case 'PRODUCT_CREATED':
            return `${who} đã thêm sản phẩm mới${ref}.`;
        case 'PRODUCT_UPDATED':
            return `${who} đã cập nhật thông tin sản phẩm${ref}.`;
        case 'PRODUCT_DELETED':
            return `${who} đã ngừng kinh doanh sản phẩm${ref}.`;
        case 'CATEGORY_CREATED':
        case 'CATEGORY_UPDATED':
            return `${who} đã cập nhật danh mục${ref}.`;
        case 'USER_REGISTERED':
            return `Tài khoản khách hàng mới đăng ký${ref}.`;
        case 'ROLE_GRANTED':
        case 'ROLE_REVOKED':
            return `${who} đã thay đổi phân quyền hệ thống (${ref.trim()}).`;
        default:
            return `${who} thực hiện ${action.toLowerCase().replace(/_/g, ' ')} trên ${entityType}${ref}.`;
    }
}

@Injectable()
export class DashboardService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
        private readonly auditLogs: AuditLogsService,
    ) {}

    async getSummary(): Promise<DashboardSummaryDto> {
        const cacheKey = 'cache:dashboard:summary';
        const cached = await this.redis.getJson<DashboardSummaryDto>(cacheKey);
        if (cached) {
            return cached;
        }

        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);

        const [
            productCount,
            categoryCount,
            customerCount,
            totalOrderCount,
            revenueAgg,
            latestUser,
            recentAudits,
            recentPaidOrders,
        ] = await Promise.all([
            this.prisma.product.count({ where: { deletedAt: null } }),
            this.prisma.category.count({ where: { deletedAt: null } }),
            this.prisma.user.count({ where: { deletedAt: null } }),
            this.prisma.order.count(),
            // FIXED LEGACY BUG: Revenue is computed strictly from qualified PAID orders (not cancelled/refunded, NEVER inventory price * quantity!)
            this.prisma.order.aggregate({
                where: {
                    paymentStatus: PaymentStatusEnum.PAID,
                    orderStatus: { not: OrderStatusEnum.CANCELLED },
                },
                _sum: { totalAmount: true },
                _count: { id: true },
            }),
            this.prisma.user.findFirst({
                where: { deletedAt: null },
                orderBy: { id: 'desc' },
                include: { userRoles: { include: { role: true } } },
            }),
            this.auditLogs.findRecent(6),
            this.prisma.order.findMany({
                where: {
                    paymentStatus: PaymentStatusEnum.PAID,
                    createdAt: { gte: sevenDaysAgo },
                },
                select: { createdAt: true, totalAmount: true },
            }),
        ]);

        const revenueDec = revenueAgg._sum.totalAmount;
        const revenueUsd = revenueDec ? revenueDec.toFixed(2) : '0.00';
        const revenueUsdNumber = Number(revenueUsd);

        const byDayMap = new Map<string, { revenue: number; orders: number }>();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(Date.now() - i * 24 * 3600 * 1000);
            const key = d.toISOString().slice(0, 10);
            byDayMap.set(key, { revenue: 0, orders: 0 });
        }
        for (const o of recentPaidOrders) {
            const key = o.createdAt.toISOString().slice(0, 10);
            const bucket = byDayMap.get(key) ?? { revenue: 0, orders: 0 };
            bucket.revenue = Number((bucket.revenue + Number(o.totalAmount.toFixed(2))).toFixed(2));
            bucket.orders += 1;
            byDayMap.set(key, bucket);
        }

        const summary: DashboardSummaryDto = {
            productCount,
            categoryCount,
            customerCount,
            paidOrderCount: revenueAgg._count.id,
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
    @ApiOperation({ summary: 'Get Admin Dashboard statistics & genuine transaction revenue' })
    async getSummary() {
        return this.dashboardService.getSummary();
    }
}

@Module({
    controllers: [DashboardController],
    providers: [DashboardService],
    exports: [DashboardService],
})
export class DashboardModule {}
