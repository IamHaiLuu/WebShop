import {
    BadRequestException,
    ForbiddenException,
    Injectable,
    NotFoundException,
    Optional,
} from '@nestjs/common';
import { InventoryTxTypeEnum, OrderStatusEnum, PaymentStatusEnum, Prisma } from '@prisma/client';
import {
    PaginatedData,
    ProductDetailDto,
    ProductDto,
    ProductReviewDto,
    ProductReviewsResponseDto,
    RoleCode,
} from '@webshop/contracts';
import { removeVietnameseAccents } from '@webshop/shared-utils';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { type AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import { AppSettingsService } from '../../../app-settings/app-settings.module';
import { resolveUserAvatarUrl } from '../../../users/infrastructure/mappers/user.mapper';
import { CreateProductDto, UpdateProductDto, UpsertProductReviewDto } from '../dto/products.dto';
import {
    type ProductReviewAggregate,
    toProductDto,
} from '../../infrastructure/mappers/product.mapper';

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

    private async fetchReviewStatsMap(
        productIds: number[],
    ): Promise<Map<number, ProductReviewAggregate>> {
        const map = new Map<number, ProductReviewAggregate>();
        if (productIds.length === 0 || !this.prisma.productReview?.groupBy) {
            return map;
        }
        const grouped = await this.prisma.productReview.groupBy({
            by: ['productId'],
            where: { productId: { in: productIds } },
            _avg: { rating: true },
            _count: { _all: true },
        });
        for (const row of grouped) {
            const count = row._count._all;
            const avg = row._avg.rating ? Number(row._avg.rating.toFixed(1)) : 0;
            map.set(row.productId, { averageRating: avg, reviewCount: count });
        }
        return map;
    }

    async findAll(params: {
        page?: number;
        limit?: number;
        categoryId?: string;
        keyword?: string;
        available?: boolean;
        minPrice?: number;
        maxPrice?: number;
        sort?: 'newest' | 'price_asc' | 'price_desc' | 'id_asc';
    }): Promise<PaginatedData<ProductDto>> {
        const page = Math.max(1, params.page ?? 1);
        const limit = Math.min(200, Math.max(1, params.limit ?? 10));
        const skip = (page - 1) * limit;
        const categoryId = params.categoryId?.trim() || undefined;
        const rawKeyword = params.keyword?.trim() || undefined;
        const normalizedKeyword = rawKeyword ? removeVietnameseAccents(rawKeyword) : undefined;
        const sort = params.sort ?? 'id_asc';
        const minPrice =
            params.minPrice !== undefined && Number.isFinite(params.minPrice)
                ? Math.max(0, params.minPrice)
                : undefined;
        const maxPrice =
            params.maxPrice !== undefined && Number.isFinite(params.maxPrice)
                ? Math.max(0, params.maxPrice)
                : undefined;

        const cachePrefix = rawKeyword ? 'cache:products:search:' : 'cache:products:list:';
        const cacheKey = `${cachePrefix}p=${page}:l=${limit}:c=${categoryId ?? ''}:k=${normalizedKeyword ?? ''}:a=${params.available ?? ''}:min=${minPrice ?? ''}:max=${maxPrice ?? ''}:s=${sort}`;
        const cached = await this.redis.getJson<PaginatedData<ProductDto>>(cacheKey);
        if (cached) {
            return cached;
        }

        const priceFilter: Prisma.DecimalFilter | undefined =
            minPrice !== undefined || maxPrice !== undefined
                ? {
                      ...(minPrice !== undefined
                          ? { gte: new Prisma.Decimal(minPrice.toFixed(2)) }
                          : {}),
                      ...(maxPrice !== undefined
                          ? { lte: new Prisma.Decimal(maxPrice.toFixed(2)) }
                          : {}),
                  }
                : undefined;

        const where: Prisma.ProductWhereInput = {
            deletedAt: null,
            ...(categoryId ? { categoryId } : {}),
            ...(params.available !== undefined ? { available: params.available } : {}),
            ...(priceFilter ? { price: priceFilter } : {}),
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

        const reviewStats = await this.fetchReviewStatsMap(rows.map((r) => r.id));

        const result: PaginatedData<ProductDto> = {
            items: rows.map((row) => toProductDto(row, reviewStats.get(row.id))),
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

        const reviewStats = await this.fetchReviewStatsMap([
            product.id,
            ...relatedRows.map((r) => r.id),
        ]);

        const dto: ProductDetailDto = {
            ...toProductDto(product, reviewStats.get(product.id)),
            relatedProducts: relatedRows.map((r) => toProductDto(r, reviewStats.get(r.id))),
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
            items: rows.map((row) => toProductDto(row)),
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

    async listReviews(productId: number): Promise<ProductReviewsResponseDto> {
        const product = await this.prisma.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true },
        });
        if (!product) {
            throw new NotFoundException('Không tìm thấy sản phẩm.');
        }

        const rows = await this.prisma.productReview.findMany({
            where: { productId },
            orderBy: { createdAt: 'desc' },
            include: {
                user: {
                    select: {
                        id: true,
                        username: true,
                        fullname: true,
                        avatarMediaId: true,
                        legacyPhotoUrl: true,
                    },
                },
            },
            take: 100,
        });

        const breakdown: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
        let sum = 0;
        const items: ProductReviewDto[] = rows.map((r) => {
            const clamped = Math.min(5, Math.max(1, r.rating)) as 1 | 2 | 3 | 4 | 5;
            breakdown[clamped] += 1;
            sum += clamped;
            return {
                id: r.id,
                productId: r.productId,
                userId: r.userId,
                authorName: r.user.fullname,
                authorUsername: r.user.username,
                authorAvatarUrl: resolveUserAvatarUrl(r.user),
                rating: clamped,
                comment: r.comment,
                verifiedPurchase: r.verifiedPurchase,
                createdAt: r.createdAt.toISOString(),
                updatedAt: r.updatedAt.toISOString(),
            };
        });

        const totalReviews = items.length;
        const averageRating = totalReviews > 0 ? Math.round((sum / totalReviews) * 10) / 10 : 0;

        return {
            productId,
            averageRating,
            totalReviews,
            ratingBreakdown: breakdown,
            items,
        };
    }

    async upsertReview(
        productId: number,
        dto: UpsertProductReviewDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<ProductReviewDto> {
        const product = await this.prisma.product.findFirst({
            where: { id: productId, deletedAt: null },
            select: { id: true },
        });
        if (!product) {
            throw new NotFoundException('Không tìm thấy sản phẩm.');
        }

        const purchased = await this.prisma.orderItem.findFirst({
            where: {
                productId,
                order: {
                    userId: actor.userId,
                    paymentStatus: PaymentStatusEnum.PAID,
                    orderStatus: { not: OrderStatusEnum.CANCELLED },
                },
            },
            select: { id: true },
        });

        const saved = await this.prisma.productReview.upsert({
            where: { productId_userId: { productId, userId: actor.userId } },
            update: {
                rating: dto.rating,
                comment: dto.comment.trim(),
                verifiedPurchase: Boolean(purchased),
            },
            create: {
                productId,
                userId: actor.userId,
                rating: dto.rating,
                comment: dto.comment.trim(),
                verifiedPurchase: Boolean(purchased),
            },
            include: {
                user: {
                    select: {
                        id: true,
                        username: true,
                        fullname: true,
                        avatarMediaId: true,
                        legacyPhotoUrl: true,
                    },
                },
            },
        });

        await this.invalidateProductCaches(productId);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'PRODUCT_REVIEW_SUBMITTED',
            entityType: 'ProductReview',
            entityId: saved.id,
            metadata: { productId, rating: saved.rating, verifiedPurchase: saved.verifiedPurchase },
            ipAddress,
        });

        return {
            id: saved.id,
            productId: saved.productId,
            userId: saved.userId,
            authorName: saved.user.fullname,
            authorUsername: saved.user.username,
            authorAvatarUrl: resolveUserAvatarUrl(saved.user),
            rating: saved.rating,
            comment: saved.comment,
            verifiedPurchase: saved.verifiedPurchase,
            createdAt: saved.createdAt.toISOString(),
            updatedAt: saved.updatedAt.toISOString(),
        };
    }

    async deleteReview(
        productId: number,
        reviewId: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: true }> {
        const existing = await this.prisma.productReview.findFirst({
            where: { id: reviewId, productId },
        });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy đánh giá sản phẩm.');
        }

        const isAdminOrStaff =
            actor.roles.includes(RoleCode.ADMIN) || actor.roles.includes(RoleCode.STAFF);
        if (!isAdminOrStaff && existing.userId !== actor.userId) {
            throw new ForbiddenException('Bạn chỉ có thể xóa đánh giá của chính mình.');
        }

        await this.prisma.productReview.delete({ where: { id: reviewId } });
        await this.invalidateProductCaches(productId);
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'PRODUCT_REVIEW_DELETED',
            entityType: 'ProductReview',
            entityId: reviewId,
            metadata: { productId, authorUserId: existing.userId },
            ipAddress,
        });

        return { deleted: true };
    }
}
