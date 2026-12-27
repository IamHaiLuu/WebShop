import { Module } from '@nestjs/common';
import { WishlistController } from './presentation/wishlist.controller';
import { WishlistService } from './application/services/wishlist.service';

export { WishlistService } from './application/services/wishlist.service';
export { WishlistController } from './presentation/wishlist.controller';

@Module({
    controllers: [WishlistController],
    providers: [WishlistService],
    exports: [WishlistService],
})
export class WishlistModule {}
