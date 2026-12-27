import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CartDto } from '@webshop/contracts';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { toCartDto } from '../../infrastructure/mappers/cart.mapper';
import { AddCartItemDto } from '../dto/cart.dto';

@Injectable()
export class CartService {
    constructor(private readonly prisma: PrismaService) {}

    async getCart(userId: number): Promise<CartDto> {
        const cart = await this.prisma.cart.findUnique({
            where: { userId },
            include: {
                items: {
                    orderBy: { createdAt: 'asc' },
                    include: {
                        product: true,
                    },
                },
            },
        });

        return toCartDto(cart);
    }

    async addItem(userId: number, dto: AddCartItemDto): Promise<CartDto> {
        const addQty = dto.quantity ?? 1;
        const product = await this.prisma.product.findFirst({
            where: { id: dto.productId, deletedAt: null },
        });

        if (!product) {
            throw new NotFoundException('Sản phẩm không tồn tại.');
        }
        if (!product.available || product.quantity <= 0) {
            throw new BadRequestException('Sản phẩm hiện đang hết hàng hoặc ngừng kinh doanh.');
        }

        const cart = await this.prisma.cart.upsert({
            where: { userId },
            update: {},
            create: { userId },
        });

        const existingItem = await this.prisma.cartItem.findUnique({
            where: { cartId_productId: { cartId: cart.id, productId: product.id } },
        });

        const nextQty = (existingItem?.quantity ?? 0) + addQty;
        if (nextQty > product.quantity) {
            throw new BadRequestException(
                `Số lượng yêu cầu (${nextQty}) vượt quá tồn kho hiện tại (${product.quantity}).`,
            );
        }

        await this.prisma.cartItem.upsert({
            where: { cartId_productId: { cartId: cart.id, productId: product.id } },
            update: {
                quantity: nextQty,
                unitPrice: product.price,
            },
            create: {
                cartId: cart.id,
                productId: product.id,
                quantity: nextQty,
                unitPrice: product.price,
            },
        });

        return this.getCart(userId);
    }

    async updateItemQuantity(
        userId: number,
        productId: number,
        quantity: number,
    ): Promise<CartDto> {
        const cart = await this.prisma.cart.findUnique({ where: { userId } });
        if (!cart) {
            return this.getCart(userId);
        }

        if (quantity <= 0) {
            await this.prisma.cartItem.deleteMany({
                where: { cartId: cart.id, productId },
            });
            return this.getCart(userId);
        }

        const product = await this.prisma.product.findFirst({
            where: { id: productId, deletedAt: null },
        });
        if (!product || !product.available) {
            throw new BadRequestException('Sản phẩm không khả dụng.');
        }
        if (quantity > product.quantity) {
            throw new BadRequestException(`Chỉ còn ${product.quantity} sản phẩm trong kho.`);
        }

        const existing = await this.prisma.cartItem.findUnique({
            where: { cartId_productId: { cartId: cart.id, productId } },
        });
        if (!existing) {
            throw new NotFoundException('Sản phẩm chưa có trong giỏ hàng.');
        }

        await this.prisma.cartItem.update({
            where: { id: existing.id },
            data: {
                quantity,
                unitPrice: product.price,
            },
        });

        return this.getCart(userId);
    }

    async removeItem(userId: number, productId: number): Promise<CartDto> {
        const cart = await this.prisma.cart.findUnique({ where: { userId } });
        if (cart) {
            await this.prisma.cartItem.deleteMany({
                where: { cartId: cart.id, productId },
            });
        }
        return this.getCart(userId);
    }

    async clearCart(userId: number): Promise<CartDto> {
        const cart = await this.prisma.cart.findUnique({ where: { userId } });
        if (cart) {
            await this.prisma.cartItem.deleteMany({
                where: { cartId: cart.id },
            });
        }
        return this.getCart(userId);
    }
}
