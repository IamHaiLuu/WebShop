import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
} from '../../../common/decorators/auth.decorators';
import { CartService } from '../application/services/cart.service';
import { AddCartItemDto, UpdateCartItemDto } from '../application/dto/cart.dto';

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
