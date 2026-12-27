import { Global, Injectable, Module, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
}

@Global()
@Module({
    providers: [AuditLogsService],
    exports: [AuditLogsService],
})
export class AuditLogsModule {}
