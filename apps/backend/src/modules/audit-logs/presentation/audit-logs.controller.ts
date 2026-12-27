import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@webshop/contracts';
import { Roles } from '../../../common/decorators/auth.decorators';
import { AuditLogsService } from '../application/services/audit-logs.service';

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
