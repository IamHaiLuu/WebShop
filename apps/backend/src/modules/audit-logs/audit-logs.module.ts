import { Controller, Get, Global, Injectable, Logger, Module, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { AuditLogDto, PaginatedData, RoleCode } from '@webshop/contracts';
import { Roles } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const SENSITIVE_KEYS = new Set([
    'password',
    'passwordhash',
    'currentpassword',
    'newpassword',
    'confirmpassword',
    'token',
    'tokenhash',
    'secret',
    'csrftoken',
    'authorization',
    'cookie',
]);

function sanitizeMetadata(
    input: Record<string, unknown> | undefined,
): Prisma.InputJsonValue | undefined {
    if (!input) return undefined;
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
        if (SENSITIVE_KEYS.has(key.toLowerCase())) {
            clean[key] = '[REDACTED]';
        } else if (val !== null && typeof val === 'object' && !Array.isArray(val)) {
            clean[key] = sanitizeMetadata(val as Record<string, unknown>);
        } else {
            clean[key] = val;
        }
    }
    return clean as Prisma.InputJsonValue;
}

export interface RecordAuditParams {
    actorUserId?: number | null;
    action: string;
    entityType: string;
    entityId?: string | number | null;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
}

@Injectable()
export class AuditLogsService {
    private readonly logger = new Logger(AuditLogsService.name);

    constructor(private readonly prisma: PrismaService) {}

    async record(params: RecordAuditParams): Promise<void> {
        try {
            await this.prisma.auditLog.create({
                data: {
                    actorUserId: params.actorUserId ?? null,
                    action: params.action,
                    entityType: params.entityType,
                    entityId:
                        params.entityId !== undefined && params.entityId !== null
                            ? String(params.entityId)
                            : null,
                    metadata: sanitizeMetadata(params.metadata),
                    ipAddress: params.ipAddress ? params.ipAddress.slice(0, 64) : null,
                },
            });
        } catch (err) {
            this.logger.warn(
                `Failed to write audit log (${params.action}): ${(err as Error).message}`,
            );
        }
    }

    async findRecent(limit = 10) {
        return this.prisma.auditLog.findMany({
            take: limit,
            orderBy: { createdAt: 'desc' },
            include: {
                actor: {
                    select: { id: true, username: true, fullname: true },
                },
            },
        });
    }

    async findPaginated(params: {
        page?: number;
        limit?: number;
        action?: string;
        entityType?: string;
        entityId?: string;
        search?: string;
        fromDate?: string;
        toDate?: string;
    }): Promise<PaginatedData<AuditLogDto>> {
        const page = Math.max(1, Number.isFinite(params.page) ? Number(params.page) : 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.isFinite(params.limit) ? Number(params.limit) : 20),
        );
        const skip = (page - 1) * limit;

        const createdAtFilter: Prisma.DateTimeFilter = {};
        if (params.fromDate) {
            const d = new Date(params.fromDate);
            if (!Number.isNaN(d.getTime())) createdAtFilter.gte = d;
        }
        if (params.toDate) {
            const d = new Date(params.toDate);
            if (!Number.isNaN(d.getTime())) {
                d.setUTCHours(23, 59, 59, 999);
                createdAtFilter.lte = d;
            }
        }

        const rawSearch = params.search?.trim() || undefined;
        const where: Prisma.AuditLogWhereInput = {
            ...(params.action?.trim()
                ? { action: { contains: params.action.trim(), mode: 'insensitive' } }
                : {}),
            ...(params.entityType?.trim()
                ? { entityType: { equals: params.entityType.trim(), mode: 'insensitive' } }
                : {}),
            ...(params.entityId?.trim() ? { entityId: params.entityId.trim() } : {}),
            ...(Object.keys(createdAtFilter).length > 0 ? { createdAt: createdAtFilter } : {}),
            ...(rawSearch
                ? {
                      OR: [
                          { action: { contains: rawSearch, mode: 'insensitive' } },
                          { entityType: { contains: rawSearch, mode: 'insensitive' } },
                          { entityId: { contains: rawSearch, mode: 'insensitive' } },
                          { ipAddress: { contains: rawSearch, mode: 'insensitive' } },
                          { actor: { username: { contains: rawSearch, mode: 'insensitive' } } },
                          { actor: { fullname: { contains: rawSearch, mode: 'insensitive' } } },
                      ],
                  }
                : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.auditLog.count({ where }),
            this.prisma.auditLog.findMany({
                where,
                skip,
                take: limit,
                orderBy: [{ createdAt: 'desc' }],
                include: {
                    actor: {
                        select: { id: true, username: true, fullname: true },
                    },
                },
            }),
        ]);

        return {
            items: rows.map((r) => ({
                id: r.id,
                actorUserId: r.actorUserId,
                actorUsername: r.actor?.username ?? null,
                actorFullname: r.actor?.fullname ?? null,
                action: r.action,
                entityType: r.entityType,
                entityId: r.entityId,
                metadata:
                    r.metadata && typeof r.metadata === 'object' && !Array.isArray(r.metadata)
                        ? (r.metadata as Record<string, unknown>)
                        : null,
                ipAddress: r.ipAddress,
                createdAt: r.createdAt.toISOString(),
            })),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }
}

@ApiTags('Audit Logs')
@Controller('audit-logs')
export class AuditLogsController {
    constructor(private readonly auditLogsService: AuditLogsService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get()
    @ApiOperation({ summary: 'List paginated system audit logs (Admin & Staff)' })
    async findAll(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('action') action?: string,
        @Query('entityType') entityType?: string,
        @Query('entityId') entityId?: string,
        @Query('search') search?: string,
        @Query('fromDate') fromDate?: string,
        @Query('toDate') toDate?: string,
    ) {
        return this.auditLogsService.findPaginated({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            action,
            entityType,
            entityId,
            search,
            fromDate,
            toDate,
        });
    }
}

@Global()
@Module({
    controllers: [AuditLogsController],
    providers: [AuditLogsService],
    exports: [AuditLogsService],
})
export class AuditLogsModule {}
