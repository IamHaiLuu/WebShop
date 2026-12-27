import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    Injectable,
    Module,
    NotFoundException,
    Optional,
    Param,
    ParseIntPipe,
    Patch,
    Post,
    Put,
    Query,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
    IsBoolean,
    IsDateString,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    IsUUID,
    Max,
    MaxLength,
    Min,
    MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';
import { InventoryTxTypeEnum, Prisma } from '@prisma/client';
import { PaginatedData, ProductDetailDto, ProductDto, RoleCode } from '@webshop/contracts';
import { removeVietnameseAccents } from '@webshop/shared-utils';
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
import { AppSettingsService } from '../app-settings/app-settings.module';
import { toProductDto } from './product.mapper';

export class CreateProductDto {
    @IsString()
    @MinLength(1)
    @MaxLength(150)
    name: string;

    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    @Max(9999999)
    price: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(1000000)
    quantity?: number;

    @IsString()
    @MinLength(1)
    @MaxLength(16)
    categoryId: string;

    @IsOptional()
    @IsBoolean()
    available?: boolean;

    @IsOptional()
    @IsUUID()
    primaryMediaId?: string | null;

    @IsOptional()
    @IsDateString()
    createDate?: string;
}

export class UpdateProductDto {
    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(150)
    name?: string;

    @IsOptional()
    @Type(() => Number)
    @IsNumber({ maxDecimalPlaces: 2 })
    @Min(0)
    @Max(9999999)
    price?: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(1000000)
    quantity?: number;

    @IsOptional()
    @IsString()
    @MinLength(1)
    @MaxLength(16)
    categoryId?: string;

    @IsOptional()
    @IsBoolean()
    available?: boolean;

    @IsOptional()
    @IsUUID()
    primaryMediaId?: string | null;

    @IsOptional()
    @IsDateString()
    createDate?: string;
}

const PRODUCT_LIST_CACHE_TTL = 600; // 10 min
const PRODUCT_DETAIL_CACHE_TTL = 900; // 15 min
const PRODUCT_SEARCH_CACHE_TTL = 300; // 5 min

@Injectable()
export class ProductsService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly redis: RedisService,
        private readonly auditLogs: AuditLogsService,
        @Optional() private readonly appSettings?: AppSettingsService,
    ) {}

    async invalidateProductCaches(productId?: number): Promise<void> {
        const ops: Array<Promise<unknown>> = [
            this.redis.invalidateByPrefix('cache:products:list:'),
            this.redis.invalidateByPrefix('cache:products:search:'),
            this.redis.invalidateByPrefix('cache:dashboard:'),
        ];
        if (productId) {
            ops.push(this.redis.del(`cache:products:detail:${productId}`));
        } else {
            ops.push(this.redis.invalidateByPrefix('cache:products:detail:'));
        }
        await Promise.all(ops);
    }

    async findAll(params: {
        page?: number;
        limit?: number;
        categoryId?: string;
        keyword?: string;
        available?: boolean;
        sort?: 'newest' | 'price_asc' | 'price_desc' | 'id_asc';
    }): Promise<PaginatedData<ProductDto>> {
        const page = Math.max(1, params.page ?? 1);
        const limit = Math.min(200, Math.max(1, params.limit ?? 10));
        const skip = (page - 1) * limit;
        const categoryId = params.categoryId?.trim() || undefined;
        const rawKeyword = params.keyword?.trim() || undefined;
        const normalizedKeyword = rawKeyword ? removeVietnameseAccents(rawKeyword) : undefined;
        const sort = params.sort ?? 'id_asc';

        const cachePrefix = rawKeyword ? 'cache:products:search:' : 'cache:products:list:';
        const cacheKey = `${cachePrefix}p=${page}:l=${limit}:c=${categoryId ?? ''}:k=${normalizedKeyword ?? ''}:a=${params.available ?? ''}:s=${sort}`;
        const cached = await this.redis.getJson<PaginatedData<ProductDto>>(cacheKey);
        if (cached) {
            return cached;
        }

        const where: Prisma.ProductWhereInput = {
            deletedAt: null,
            ...(categoryId ? { categoryId } : {}),
            ...(params.available !== undefined ? { available: params.available } : {}),
            ...(normalizedKeyword
                ? {
                      OR: [
                          { normalizedName: { contains: normalizedKeyword, mode: 'insensitive' } },
                          { name: { contains: rawKeyword, mode: 'insensitive' } },
                          {
                              category: {
                                  name: { contains: rawKeyword, mode: 'insensitive' },
                              },
                          },
                      ],
                  }
                : {}),
        };

        const orderBy: Prisma.ProductOrderByWithRelationInput =
            sort === 'newest'
                ? { id: 'desc' }
                : sort === 'price_asc'
                  ? { price: 'asc' }
                  : sort === 'price_desc'
                    ? { price: 'desc' }
                    : { id: 'asc' };

        const [totalItems, rows] = await Promise.all([
            this.prisma.product.count({ where }),
            this.prisma.product.findMany({
                where,
                skip,
                take: limit,
                orderBy,
                include: { category: true },
            }),
        ]);

        const result: PaginatedData<ProductDto> = {
            items: rows.map(toProductDto),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };

        await this.redis.setJson(
            cacheKey,
            result,
            rawKeyword ? PRODUCT_SEARCH_CACHE_TTL : PRODUCT_LIST_CACHE_TTL,
        );
        return result;
    }

    async findById(id: number): Promise<ProductDetailDto> {
        const cacheKey = `cache:products:detail:${id}`;
        const cached = await this.redis.getJson<ProductDetailDto>(cacheKey);
        if (cached) {
            return cached;
        }

        const product = await this.prisma.product.findFirst({
            where: { id, deletedAt: null },
            include: { category: true },
        });
        if (!product) {
            throw new NotFoundException('Không tìm thấy sản phẩm.');
        }

        const relatedRows = await this.prisma.product.findMany({
            where: {
                categoryId: product.categoryId,
                id: { not: product.id },
                deletedAt: null,
                available: true,
            },
            take: 12,
            orderBy: { id: 'asc' },
            include: { category: true },
        });

        const dto: ProductDetailDto = {
            ...toProductDto(product),
            relatedProducts: relatedRows.map(toProductDto),
        };

        await this.redis.setJson(cacheKey, dto, PRODUCT_DETAIL_CACHE_TTL);
        return dto;
    }

    async create(
        dto: CreateProductDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<ProductDto> {
        const category = await this.prisma.category.findFirst({
            where: { id: dto.categoryId.trim(), deletedAt: null },
        });
        if (!category) {
            throw new BadRequestException('Danh mục sản phẩm không tồn tại.');
        }

        if (dto.primaryMediaId) {
            const media = await this.prisma.media.findUnique({ where: { id: dto.primaryMediaId } });
            if (!media) {
                throw new BadRequestException('Tệp hình ảnh được chọn không tồn tại.');
            }
        }

        const normalizedName = removeVietnameseAccents(dto.name);
        const decimalPrice = new Prisma.Decimal(dto.price.toFixed(2));
        const quantity = dto.quantity ?? 0;

        const created = await this.prisma.$transaction(async (tx) => {
            const prod = await tx.product.create({
                data: {
                    name: dto.name.trim(),
                    normalizedName,
                    price: decimalPrice,
                    currency: 'USD',
                    quantity,
                    available: dto.available ?? true,
                    categoryId: category.id,
                    primaryMediaId: dto.primaryMediaId ?? null,
                    createDate: dto.createDate ? new Date(dto.createDate) : new Date(),
                },
                include: { category: true },
            });

            if (dto.primaryMediaId) {
                await tx.productImage.upsert({
                    where: {
                        productId_mediaId: { productId: prod.id, mediaId: dto.primaryMediaId },
                    },
                    update: { isPrimary: true },
                    create: {
                        productId: prod.id,
                        mediaId: dto.primaryMediaId,
                        isPrimary: true,
                        sortOrder: 0,
                    },
                });
            }

            if (quantity > 0) {
                await tx.inventoryTransaction.create({
                    data: {
                        productId: prod.id,
                        actorUserId: actor.userId,
                        type: InventoryTxTypeEnum.ADMIN_ADJUST,
                        quantityDelta: quantity,
                        balanceAfter: quantity,
                        note: 'Initial stock on product creation',
                    },
                });
            }

            return prod;
        });

        await this.invalidateProductCaches();
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'PRODUCT_CREATED',
            entityType: 'Product',
            entityId: created.id,
            metadata: {
                name: created.name,
                price: created.price.toFixed(2),
                quantity: created.quantity,
                categoryId: created.categoryId,
            },
            ipAddress,
        });

        return toProductDto(created);
    }

    async update(
        id: number,
        dto: UpdateProductDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<ProductDto> {
        const existing = await this.prisma.product.findFirst({
            where: { id, deletedAt: null },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy sản phẩm cần cập nhật.');
        }

        if (dto.categoryId) {
            const cat = await this.prisma.category.findFirst({
                where: { id: dto.categoryId.trim(), deletedAt: null },
            });
            if (!cat) {
                throw new BadRequestException('Danh mục sản phẩm không tồn tại.');
            }
        }

        if (dto.primaryMediaId) {
            const media = await this.prisma.media.findUnique({ where: { id: dto.primaryMediaId } });
            if (!media) {
                throw new BadRequestException('Tệp hình ảnh được chọn không tồn tại.');
            }
        }

        const updated = await this.prisma.$transaction(async (tx) => {
            const prod = await tx.product.update({
                where: { id },
                data: {
                    ...(dto.name !== undefined
                        ? {
                              name: dto.name.trim(),
                              normalizedName: removeVietnameseAccents(dto.name),
                          }
                        : {}),
                    ...(dto.price !== undefined
                        ? { price: new Prisma.Decimal(dto.price.toFixed(2)) }
                        : {}),
                    ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}),
                    ...(dto.available !== undefined ? { available: dto.available } : {}),
                    ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId.trim() } : {}),
                    ...(dto.primaryMediaId !== undefined
                        ? { primaryMediaId: dto.primaryMediaId }
                        : {}),
                    ...(dto.createDate !== undefined
                        ? { createDate: new Date(dto.createDate) }
                        : {}),
                },
                include: { category: true },
            });

            if (dto.primaryMediaId) {
                await tx.productImage.updateMany({
                    where: { productId: id },
                    data: { isPrimary: false },
                });
                await tx.productImage.upsert({
                    where: { productId_mediaId: { productId: id, mediaId: dto.primaryMediaId } },
                    update: { isPrimary: true },
                    create: {
                        productId: id,
                        mediaId: dto.primaryMediaId,
                        isPrimary: true,
                        sortOrder: 0,
                    },
                });
            }

            if (dto.quantity !== undefined && dto.quantity !== existing.quantity) {
                await tx.inventoryTransaction.create({
                    data: {
                        productId: id,
                        actorUserId: actor.userId,
                        type: InventoryTxTypeEnum.ADMIN_ADJUST,
                        quantityDelta: dto.quantity - existing.quantity,
                        balanceAfter: dto.quantity,
                        note: 'Admin stock adjustment',
                    },
                });
            }

            return prod;
        });

        await this.invalidateProductCaches(id);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'PRODUCT_UPDATED',
            entityType: 'Product',
            entityId: id,
            metadata: {
                name: updated.name,
                price: updated.price.toFixed(2),
                quantity: updated.quantity,
                available: updated.available,
            },
            ipAddress,
        });

        return toProductDto(updated);
    }

    async softDelete(
        id: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: true }> {
        const existing = await this.prisma.product.findFirst({
            where: { id, deletedAt: null },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy sản phẩm.');
        }

        await this.prisma.$transaction([
            // Soft-delete preserves historical order_items while removing from active catalog & carts
            this.prisma.product.update({
                where: { id },
                data: {
                    available: false,
                    deletedAt: new Date(),
                },
            }),
            this.prisma.cartItem.deleteMany({
                where: { productId: id },
            }),
        ]);

        await this.invalidateProductCaches(id);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'PRODUCT_DELETED',
            entityType: 'Product',
            entityId: id,
            metadata: { name: existing.name },
            ipAddress,
        });

        return { deleted: true };
    }

    async findAllForAdmin(params: {
        page?: number;
        limit?: number;
        categoryId?: string;
        keyword?: string;
        stockStatus?: 'all' | 'low' | 'out' | 'hidden' | 'deleted';
    }): Promise<PaginatedData<ProductDto>> {
        const page = Math.max(1, Number.isFinite(params.page) ? Number(params.page) : 1);
        const limit = Math.min(
            200,
            Math.max(1, Number.isFinite(params.limit) ? Number(params.limit) : 20),
        );
        const skip = (page - 1) * limit;
        const categoryId = params.categoryId?.trim() || undefined;
        const rawKeyword = params.keyword?.trim() || undefined;
        const normalizedKeyword = rawKeyword ? removeVietnameseAccents(rawKeyword) : undefined;
        const stockStatus = params.stockStatus ?? 'all';
        const parsedId =
            rawKeyword && /^\d+$/.test(rawKeyword) && Number(rawKeyword) <= 2147483647
                ? Number(rawKeyword)
                : null;

        const lowThreshold = this.appSettings
            ? (await this.appSettings.getRuntimeBusinessConfig()).lowStockThreshold
            : 5;
        const where: Prisma.ProductWhereInput = {
            ...(stockStatus === 'deleted'
                ? { deletedAt: { not: null } }
                : stockStatus === 'hidden'
                  ? { deletedAt: null, available: false }
                  : stockStatus === 'out'
                    ? { deletedAt: null, quantity: { lte: 0 } }
                    : stockStatus === 'low'
                      ? { deletedAt: null, quantity: { gt: 0, lte: lowThreshold } }
                      : { deletedAt: null }),
            ...(categoryId ? { categoryId } : {}),
            ...(normalizedKeyword
                ? {
                      OR: [
                          { normalizedName: { contains: normalizedKeyword, mode: 'insensitive' } },
                          { name: { contains: rawKeyword, mode: 'insensitive' } },
                          { category: { name: { contains: rawKeyword, mode: 'insensitive' } } },
                          ...(parsedId !== null ? [{ id: parsedId }] : []),
                      ],
                  }
                : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.product.count({ where }),
            this.prisma.product.findMany({
                where,
                skip,
                take: limit,
                orderBy:
                    stockStatus === 'low' || stockStatus === 'out'
                        ? [{ quantity: 'asc' }, { id: 'asc' }]
                        : { id: 'desc' },
                include: { category: true },
            }),
        ]);

        return {
            items: rows.map(toProductDto),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }

    async restore(
        id: number,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<ProductDto> {
        const existing = await this.prisma.product.findUnique({
            where: { id },
            include: { category: true },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy sản phẩm.');
        }
        if (!existing.deletedAt) {
            throw new BadRequestException('Sản phẩm này hiện đang hoạt động, không cần khôi phục.');
        }

        const restored = await this.prisma.$transaction(async (tx) => {
            if (existing.category.deletedAt) {
                await tx.category.update({
                    where: { id: existing.categoryId },
                    data: { deletedAt: null },
                });
            }
            return tx.product.update({
                where: { id },
                data: {
                    deletedAt: null,
                    available: true,
                },
                include: { category: true },
            });
        });

        await this.invalidateProductCaches(id);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_PRODUCT_RESTORED',
            entityType: 'Product',
            entityId: id,
            metadata: {
                name: restored.name,
                quantity: restored.quantity,
                categoryId: restored.categoryId,
            },
            ipAddress,
        });

        return toProductDto(restored);
    }
}

@ApiTags('Products')
@Controller('products')
export class ProductsController {
    constructor(private readonly productsService: ProductsService) {}

    @Public()
    @Get()
    @ApiOperation({
        summary:
            'Paginated product listing with category filter and accent-insensitive Vietnamese search',
    })
    async findAll(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('categoryId') categoryId?: string,
        @Query('cid') cid?: string,
        @Query('keyword') keyword?: string,
        @Query('available') available?: string,
        @Query('sort') sort?: 'newest' | 'price_asc' | 'price_desc' | 'id_asc',
    ) {
        return this.productsService.findAll({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 10,
            categoryId: categoryId ?? cid,
            keyword,
            available: available === 'true' ? true : available === 'false' ? false : undefined,
            sort,
        });
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('admin/list')
    @ApiOperation({
        summary: 'Admin paginated product listing with stock status & soft-deleted filter',
    })
    async findAllForAdmin(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('categoryId') categoryId?: string,
        @Query('keyword') keyword?: string,
        @Query('stockStatus') stockStatus?: 'all' | 'low' | 'out' | 'hidden' | 'deleted',
    ) {
        return this.productsService.findAllForAdmin({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            categoryId,
            keyword,
            stockStatus,
        });
    }

    @Public()
    @Get(':id')
    @ApiOperation({ summary: 'Get product detail and related products' })
    async findOne(@Param('id', ParseIntPipe) id: number) {
        return this.productsService.findById(id);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post()
    @ApiOperation({ summary: 'Create product (Admin & Staff)' })
    async create(
        @Body() dto: CreateProductDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.create(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Put(':id')
    @ApiOperation({ summary: 'Update product via PUT (Admin & Staff)' })
    async put(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateProductDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch(':id')
    @ApiOperation({ summary: 'Update product via PATCH (Admin & Staff)' })
    async patch(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateProductDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Delete(':id')
    @ApiOperation({ summary: 'Soft-delete product while preserving order history (Admin & Staff)' })
    async remove(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.softDelete(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/restore')
    @ApiOperation({ summary: 'Restore a soft-deleted product (ADMIN only)' })
    async restore(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.restore(id, actor, req.ip);
    }
}

@Module({
    controllers: [ProductsController],
    providers: [ProductsService],
    exports: [ProductsService],
})
export class ProductsModule {}
