import { Injectable, NotFoundException } from '@nestjs/common';
import { WishlistDto } from '@webshop/contracts';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { toProductDto } from '../../../products/infrastructure/mappers/product.mapper';

@Injectable()
export class WishlistService {
    constructor(private readonly prisma: PrismaService) {}

    async getWishlist(userId: number): Promise<WishlistDto> {
        const rows = await this.prisma.wishlistItem.findMany({
            where: {
                userId,
                product: { deletedAt: null },
            },
            orderBy: { createdAt: 'desc' },
            include: {
                product: {
                    include: { category: true },
                },
            },
        });

        const items = rows.map((r) => toProductDto(r.product));
        return {
            items,
            productIds: items.map((i) => i.id),
            count: items.length,
        };
    }

    async checkFavorite(
        userId: number | undefined,
        productId: number,
    ): Promise<{ isFavorite: boolean }> {
        if (!userId) {
            return { isFavorite: false };
        }
        const row = await this.prisma.wishlistItem.findUnique({
            where: { userId_productId: { userId, productId } },
        });
        return { isFavorite: Boolean(row) };
    }

    async add(userId: number, productId: number): Promise<{ isFavorite: true; message: string }> {
        const product = await this.prisma.product.findFirst({
            where: { id: productId, deletedAt: null },
        });
        if (!product) {
            throw new NotFoundException('Không tìm thấy sản phẩm.');
        }

        await this.prisma.wishlistItem.upsert({
            where: { userId_productId: { userId, productId } },
            update: {},
            create: { userId, productId },
        });

        return {
            isFavorite: true,
            message: 'Đã thêm vào danh sách yêu thích',
        };
    }

    async remove(
        userId: number,
        productId: number,
    ): Promise<{ isFavorite: false; message: string }> {
        await this.prisma.wishlistItem.deleteMany({
            where: { userId, productId },
        });
        return {
            isFavorite: false,
            message: 'Đã xóa khỏi danh sách yêu thích',
        };
    }

    async toggle(
        userId: number,
        productId: number,
    ): Promise<{ isFavorite: boolean; message: string }> {
        const existing = await this.prisma.wishlistItem.findUnique({
            where: { userId_productId: { userId, productId } },
        });
        if (existing) {
            return this.remove(userId, productId);
        }
        return this.add(userId, productId);
    }
}
