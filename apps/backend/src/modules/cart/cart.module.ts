import {
    BadRequestException,
    Body,
    Controller,
    Delete,
    Get,
    Injectable,
    Module,
    NotFoundException,
    Param,
    ParseIntPipe,
    Patch,
    Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { Prisma } from '@prisma/client';
import { CartDto, CartItemDto } from '@webshop/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
} from '../../common/decorators/auth.decorators';
import { resolveProductImageUrls } from '../products/product.mapper';

export class AddCartItemDto {
    @Type(() => Number)
    @IsInt()
    @Min(1)
    productId: number;

    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(200)
    quantity?: number;
}

export class UpdateCartItemDto {
    @Type(() => Number)
    @IsInt()
    @Min(0)
    @Max(200)
    quantity: number;
}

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

        if (!cart || cart.items.length === 0) {
            return {
                items: [],
                totalQuantity: 0,
                totalAmount: '0.00',
                totalAmountNumber: 0,
                currency: 'USD',
            };
        }

        let totalQuantity = 0;
        let totalDecimal = new Prisma.Decimal(0);
        const items: CartItemDto[] = [];

        for (const row of cart.items) {
            if (row.product.deletedAt) {
                continue;
            }
            // Reflect latest catalog price in Cart view
            const currentUnitPrice = row.product.price;
            const lineSubtotal = currentUnitPrice.mul(row.quantity);
            totalQuantity += row.quantity;
            totalDecimal = totalDecimal.add(lineSubtotal);

            const { imageUrl, thumbnailUrl } = resolveProductImageUrls(row.product);
            items.push({
                productId: row.productId,
                quantity: row.quantity,
                unitPrice: currentUnitPrice.toFixed(2),
                unitPriceNumber: Number(currentUnitPrice.toFixed(2)),
                subtotal: lineSubtotal.toFixed(2),
                subtotalNumber: Number(lineSubtotal.toFixed(2)),
                addedAt: row.createdAt.toISOString(),
                product: {
                    id: row.product.id,
                    name: row.product.name,
                    imageUrl,
                    thumbnailUrl,
                    price: currentUnitPrice.toFixed(2),
                    priceNumber: Number(currentUnitPrice.toFixed(2)),
                    quantity: row.product.quantity,
                    available: row.product.available,
                },
            });
        }

        const totalStr = totalDecimal.toFixed(2);
        return {
            items,
            totalQuantity,
            totalAmount: totalStr,
            totalAmountNumber: Number(totalStr),
            currency: 'USD',
        };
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

@ApiTags('Cart')
@Controller('cart')
export class CartController {
    constructor(private readonly cartService: CartService) {}

    @Get()
    @ApiOperation({ summary: 'Get authenticated user shopping cart' })
    async getCart(@CurrentUser() user: AuthenticatedSessionUser) {
        return this.cartService.getCart(user.userId);
    }

    @Post('items')
    @ApiOperation({ summary: 'Add product to authenticated user shopping cart' })
    async addItem(@CurrentUser() user: AuthenticatedSessionUser, @Body() dto: AddCartItemDto) {
        return this.cartService.addItem(user.userId, dto);
    }

    @Patch('items/:productId')
    @ApiOperation({ summary: 'Update cart item quantity' })
    async updateQuantity(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Param('productId', ParseIntPipe) productId: number,
        @Body() dto: UpdateCartItemDto,
    ) {
        return this.cartService.updateItemQuantity(user.userId, productId, dto.quantity);
    }

    @Delete('items/:productId')
    @ApiOperation({ summary: 'Remove single product from shopping cart' })
    async removeItem(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Param('productId', ParseIntPipe) productId: number,
    ) {
        return this.cartService.removeItem(user.userId, productId);
    }

    @Delete()
    @ApiOperation({ summary: 'Clear entire shopping cart' })
    async clearCart(@CurrentUser() user: AuthenticatedSessionUser) {
        return this.cartService.clearCart(user.userId);
    }
}

@Module({
    controllers: [CartController],
    providers: [CartService],
    exports: [CartService],
})
export class CartModule {}
