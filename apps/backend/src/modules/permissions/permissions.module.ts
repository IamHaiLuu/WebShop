import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RoleCode } from '@webshop/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { Roles } from '../../common/decorators/auth.decorators';

@Injectable()
export class PermissionsService {
    constructor(private readonly prisma: PrismaService) {}

    async findAll() {
        const perms = await this.prisma.permission.findMany({
            orderBy: { code: 'asc' },
            include: {
                rolePermissions: {
                    include: {
                        role: { select: { code: true, legacyCode: true } },
                    },
                },
            },
        });
        return perms.map((p) => ({
            id: p.id,
            code: p.code,
            description: p.description,
            roles: p.rolePermissions.map((rp) => rp.role.code),
        }));
    }
}

@ApiTags('Permissions')
@Controller('permissions')
export class PermissionsController {
    constructor(private readonly permissionsService: PermissionsService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get()
    @ApiOperation({ summary: 'List all RBAC permissions' })
    async findAll() {
        return this.permissionsService.findAll();
    }
}

@Module({
    controllers: [PermissionsController],
    providers: [PermissionsService],
    exports: [PermissionsService],
})
export class PermissionsModule {}
