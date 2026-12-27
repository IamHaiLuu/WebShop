import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { CouponsService } from './application/services/coupons.service';
import { CouponsController } from './presentation/coupons.controller';

@Module({
    imports: [CartModule],
    controllers: [CouponsController],
    providers: [CouponsService],
    exports: [CouponsService],
})
export class CouponsModule {}

export {
    CouponsService,
    evaluateCouponEntity,
    normalizeCouponCode,
} from './application/services/coupons.service';
