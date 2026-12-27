import {
    BadRequestException,
    Body,
    ConflictException,
    Controller,
    Delete,
    Get,
    Injectable,
    Module,
    NotFoundException,
    Param,
    Patch,
    Post,
    Put,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { CategoryDto, RoleCode } from '@webshop/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    type RequestWithAuth,
    Roles,
} from '../../common/decorators/auth.decorators';
import { AuditLogsService } from '../audit-logs/audit-logs.module';

export class CreateCategoryDto {
    @IsOptional()
    @IsString()
    @MaxLength(16)
    id?: string;

    @IsString()
    @MinLength(1)
    @MaxLength(100)
    name: string;

    @IsOptional()
    @IsString()
    @MaxLength(255)
    note?: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    description?: string;
}

export class UpdateCategoryDto {
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    name?: string;

    @IsOptional()
    @IsString()
    @MaxLength(255)
    note?: string;

    @IsOptional()
    @IsString()
    @MaxLength(500)
    description?: string;
}

const CATEGORY_CACHE_TTL = 3600; // 1 hour

@Injectable()
export class CategoriesService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
        private readonly auditLogs: AuditLogsService,
    ) {}

    private async invalidateCatalogCaches(): Promise<void> {
        await Promise.all([
            this.redis.invalidateByPrefix('cache:categories:'),
            this.redis.invalidateByPrefix('cache:products:'),
            this.redis.invalidateByPrefix('cache:dashboard:'),
        ]);
    }

    async findAll(): Promise<CategoryDto[]> {
        const cacheKey = 'cache:categories:all';
        const cached = await this.redis.getJson<CategoryDto[]>(cacheKey);
        if (cached) {
            return cached;
        }

        const categories = await this.prisma.category.findMany({
            where: { deletedAt: null },
            orderBy: { id: 'asc' },
            include: {
                _count: {
                    select: {
                        products: { where: { deletedAt: null } },
                    },
                },
            },
        });

        const dtos: CategoryDto[] = categories.map((c) => ({
            id: c.id,
            name: c.name,
            note: c.note,
            description: c.description,
            productCount: c._count.products,
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.updatedAt.toISOString(),
        }));

        await this.redis.setJson(cacheKey, dtos, CATEGORY_CACHE_TTL);
        return dtos;
    }

    async findById(id: string): Promise<CategoryDto> {
        const cacheKey = `cache:categories:id:${id}`;
        const cached = await this.redis.getJson<CategoryDto>(cacheKey);
        if (cached) {
            return cached;
        }

        const category = await this.prisma.category.findFirst({
            where: { id, deletedAt: null },
            include: {
                _count: {
                    select: { products: { where: { deletedAt: null } } },
                },
            },
        });

        if (!category) {
            throw new NotFoundException('Không tìm thấy danh mục sản phẩm.');
        }

        const dto: CategoryDto = {
            id: category.id,
            name: category.name,
            note: category.note,
            description: category.description,
            productCount: category._count.products,
            createdAt: category.createdAt.toISOString(),
            updatedAt: category.updatedAt.toISOString(),
        };

        await this.redis.setJson(cacheKey, dto, CATEGORY_CACHE_TTL);
        return dto;
    }

    async create(
        dto: CreateCategoryDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<CategoryDto> {
        let targetId = dto.id?.trim();

        if (targetId) {
            const existing = await this.prisma.category.findUnique({ where: { id: targetId } });
            if (existing && !existing.deletedAt) {
                throw new ConflictException(`Mã danh mục "${targetId}" đã tồn tại!`);
            }
            if (existing && existing.deletedAt) {
                const revived = await this.prisma.category.update({
                    where: { id: targetId },
                    data: {
                        name: dto.name.trim(),
                        note: dto.note?.trim() ?? '',
                        description: dto.description?.trim() ?? '',
                        deletedAt: null,
                    },
                });
                await this.invalidateCatalogCaches();
                return {
                    id: revived.id,
                    name: revived.name,
                    note: revived.note,
                    description: revived.description,
                    productCount: 0,
                    createdAt: revived.createdAt.toISOString(),
                    updatedAt: revived.updatedAt.toISOString(),
                };
            }
        } else {
            // Auto-generate next 4-digit numeric ID compatible with legacy CategoryService
            const allIds = await this.prisma.category.findMany({ select: { id: true } });
            let maxNum = 999;
            for (const row of allIds) {
                const parsed = Number(row.id);
                if (Number.isInteger(parsed) && parsed > maxNum) {
                    maxNum = parsed;
                }
            }
            targetId = String(maxNum + 1);
        }

        const created = await this.prisma.category.create({
            data: {
                id: targetId,
                name: dto.name.trim(),
                note: dto.note?.trim() ?? '',
                description: dto.description?.trim() ?? '',
            },
        });

        await this.invalidateCatalogCaches();
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'CATEGORY_CREATED',
            entityType: 'Category',
            entityId: created.id,
            metadata: { name: created.name },
            ipAddress,
        });

        return {
            id: created.id,
            name: created.name,
            note: created.note,
            description: created.description,
            productCount: 0,
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
        };
    }

    async update(
        id: string,
        dto: UpdateCategoryDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<CategoryDto> {
        const existing = await this.prisma.category.findFirst({
            where: { id, deletedAt: null },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy danh mục cần cập nhật.');
        }

        const updated = await this.prisma.category.update({
            where: { id },
            data: {
                ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
                ...(dto.note !== undefined ? { note: dto.note.trim() } : {}),
                ...(dto.description !== undefined ? { description: dto.description.trim() } : {}),
            },
        });

        await this.invalidateCatalogCaches();
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'CATEGORY_UPDATED',
            entityType: 'Category',
            entityId: id,
            metadata: { name: updated.name },
            ipAddress,
        });

        return {
            id: updated.id,
            name: updated.name,
            note: updated.note,
            description: updated.description,
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
        };
    }

    async remove(
        id: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: true }> {
        const existing = await this.prisma.category.findFirst({
            where: { id, deletedAt: null },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy danh mục.');
        }

        const activeProductsCount = await this.prisma.product.count({
            where: { categoryId: id, deletedAt: null },
        });
        if (activeProductsCount > 0) {
            throw new BadRequestException(
                `Không thể xóa danh mục đang chứa ${activeProductsCount} sản phẩm hoạt động. Vui lòng chuyển hoặc xóa sản phẩm trước.`,
            );
        }

        const totalHistoricalProducts = await this.prisma.product.count({
            where: { categoryId: id },
        });

        if (totalHistoricalProducts > 0) {
            await this.prisma.category.update({
                where: { id },
                data: { deletedAt: new Date() },
            });
        } else {
            await this.prisma.category.delete({ where: { id } });
        }

        await this.invalidateCatalogCaches();
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'CATEGORY_DELETED',
            entityType: 'Category',
            entityId: id,
            metadata: { name: existing.name },
            ipAddress,
        });

        return { deleted: true };
    }

    async findDeleted(): Promise<CategoryDto[]> {
        const rows = await this.prisma.category.findMany({
            where: { deletedAt: { not: null } },
            orderBy: { deletedAt: 'desc' },
            include: {
                _count: {
                    select: { products: true },
                },
            },
        });
        return rows.map((c) => ({
            id: c.id,
            name: c.name,
            note: c.note,
            description: c.description,
            productCount: c._count.products,
            deletedAt: c.deletedAt ? c.deletedAt.toISOString() : null,
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.updatedAt.toISOString(),
        }));
    }

    async restore(
        id: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<CategoryDto> {
        const existing = await this.prisma.category.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy danh mục.');
        }
        if (!existing.deletedAt) {
            throw new BadRequestException('Danh mục này đang hoạt động, không cần khôi phục.');
        }

        const restored = await this.prisma.category.update({
            where: { id },
            data: { deletedAt: null },
        });
        await this.invalidateCatalogCaches();
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_CATEGORY_RESTORED',
            entityType: 'Category',
            entityId: id,
            metadata: { name: restored.name },
            ipAddress,
        });

        return {
            id: restored.id,
            name: restored.name,
            note: restored.note,
            description: restored.description,
            deletedAt: null,
            createdAt: restored.createdAt.toISOString(),
            updatedAt: restored.updatedAt.toISOString(),
        };
    }
}

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
    constructor(private readonly categoriesService: CategoriesService) {}

    @Public()
    @Get()
    @ApiOperation({ summary: 'List all active categories (cached via Redis)' })
    async findAll() {
        return this.categoriesService.findAll();
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('admin/deleted')
    @ApiOperation({ summary: 'List soft-deleted categories (Admin & Staff)' })
    async findDeleted() {
        return this.categoriesService.findDeleted();
    }

    @Public()
    @Get(':id')
    @ApiOperation({ summary: 'Get category by ID' })
    async findOne(@Param('id') id: string) {
        return this.categoriesService.findById(id);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post()
    @ApiOperation({ summary: 'Create category (Admin & Staff)' })
    async create(
        @Body() dto: CreateCategoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.create(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Put(':id')
    @ApiOperation({ summary: 'Update category via PUT (Admin & Staff)' })
    async put(
        @Param('id') id: string,
        @Body() dto: UpdateCategoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch(':id')
    @ApiOperation({ summary: 'Update category via PATCH (Admin & Staff)' })
    async patch(
        @Param('id') id: string,
        @Body() dto: UpdateCategoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Delete(':id')
    @ApiOperation({ summary: 'Delete category safely (Admin & Staff)' })
    async remove(
        @Param('id') id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.remove(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/restore')
    @ApiOperation({ summary: 'Restore a soft-deleted category (ADMIN only)' })
    async restore(
        @Param('id') id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.restore(id, actor, req.ip);
    }
}

@Module({
    controllers: [CategoriesController],
    providers: [CategoriesService],
    exports: [CategoriesService],
})
export class CategoriesModule {}
