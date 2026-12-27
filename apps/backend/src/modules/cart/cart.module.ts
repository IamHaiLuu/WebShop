import { Module } from '@nestjs/common';
import { CartController } from './presentation/cart.controller';
import { CartService } from './application/services/cart.service';

export { AddCartItemDto, UpdateCartItemDto } from './application/dto/cart.dto';
export { toCartDto, toEmptyCartDto } from './infrastructure/mappers/cart.mapper';
export { CartService } from './application/services/cart.service';
export { CartController } from './presentation/cart.controller';

@Module({
    controllers: [CartController],
    providers: [CartService],
    exports: [CartService],
})
export class CartModule {}
