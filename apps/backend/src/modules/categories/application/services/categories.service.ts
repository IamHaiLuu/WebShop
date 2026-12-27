import {
    BadRequestException,
    ConflictException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { CategoryDto } from '@webshop/contracts';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { type AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import { toCategoryDto } from '../../infrastructure/mappers/category.mapper';
import { CreateCategoryDto, UpdateCategoryDto } from '../dto/categories.dto';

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

        const dtos = categories.map((c) => toCategoryDto(c));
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

        const dto = toCategoryDto(category);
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
                return toCategoryDto(revived, { productCountOverride: 0 });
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

        return toCategoryDto(created, { productCountOverride: 0 });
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

        return toCategoryDto(updated);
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
        return rows.map((c) => toCategoryDto(c, { includeDeletedAt: true }));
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

        return toCategoryDto(restored, { includeDeletedAt: true });
    }
}
