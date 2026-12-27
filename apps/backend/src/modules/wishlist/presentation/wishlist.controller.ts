import { Controller, Delete, Get, Param, ParseIntPipe, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
} from '../../../common/decorators/auth.decorators';
import { WishlistService } from '../application/services/wishlist.service';

@ApiTags('Wishlist')
@Controller('wishlist')
export class WishlistController {
    constructor(private readonly wishlistService: WishlistService) {}

    @Get()
    @ApiOperation({ summary: 'Get authenticated user wishlist products' })
    async getWishlist(@CurrentUser() user: AuthenticatedSessionUser) {
        return this.wishlistService.getWishlist(user.userId);
    }

    @Public()
    @Get(':productId/check')
    @ApiOperation({ summary: 'Check if product is in current user wishlist' })
    async check(
        @Param('productId', ParseIntPipe) productId: number,
        @CurrentUser() user?: AuthenticatedSessionUser,
    ) {
        return this.wishlistService.checkFavorite(user?.userId, productId);
    }

    @Post(':productId')
    @ApiOperation({ summary: 'Add product to wishlist' })
    async add(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Param('productId', ParseIntPipe) productId: number,
    ) {
        return this.wishlistService.add(user.userId, productId);
    }

    @Delete(':productId')
    @ApiOperation({ summary: 'Remove product from wishlist' })
    async remove(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Param('productId', ParseIntPipe) productId: number,
    ) {
        return this.wishlistService.remove(user.userId, productId);
    }

    @Post(':productId/toggle')
    @ApiOperation({ summary: 'Toggle product in wishlist' })
    async toggle(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Param('productId', ParseIntPipe) productId: number,
    ) {
        return this.wishlistService.toggle(user.userId, productId);
    }
}
