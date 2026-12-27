import { Controller, Get, Injectable, Module } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { RoleCode, RoleDto } from '@webshop/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { Roles } from '../../common/decorators/auth.decorators';

@Injectable()
export class RolesService {
    constructor(private readonly prisma: PrismaService) {}

    async findAll(): Promise<RoleDto[]> {
        const roles = await this.prisma.role.findMany({
            orderBy: { legacyCode: 'asc' },
        });
        // Sort in legacy UI order: DIRE (ADMIN), STAF (STAFF), CUST (CUSTOMER)
        const orderRank: Record<string, number> = { ADMIN: 1, STAFF: 2, CUSTOMER: 3 };
        return roles
            .sort((a, b) => (orderRank[a.code] ?? 99) - (orderRank[b.code] ?? 99))
            .map((r) => ({
                id: r.id,
                code: r.code as unknown as RoleCode,
                legacyCode: r.legacyCode,
                name: r.name,
                description: r.description,
            }));
    }
}

@ApiTags('Roles')
@Controller('roles')
export class RolesController {
    constructor(private readonly rolesService: RolesService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get()
    @ApiOperation({ summary: 'List all RBAC roles' })
    async findAll(): Promise<RoleDto[]> {
        return this.rolesService.findAll();
    }
}

@Module({
    controllers: [RolesController],
    providers: [RolesService],
    exports: [RolesService],
})
export class RolesModule {}
