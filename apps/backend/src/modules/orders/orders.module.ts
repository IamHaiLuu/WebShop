import { Module } from '@nestjs/common';
import { CartModule } from '../cart/cart.module';
import { CouponsModule } from '../coupons/coupons.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PaymentsModule } from '../payments/payments.module';
import { ProductsModule } from '../products/products.module';
import { ORDERS_REPOSITORY } from './domain/repositories/orders.repository';
import { PrismaOrdersRepository } from './infrastructure/repositories/prisma-orders.repository';
import { OrdersService } from './application/services/orders.service';
import { OrdersController } from './presentation/orders.controller';

@Module({
    imports: [CartModule, CouponsModule, InventoryModule, PaymentsModule, ProductsModule],
    controllers: [OrdersController],
    providers: [
        PrismaOrdersRepository,
        {
            provide: ORDERS_REPOSITORY,
            useExisting: PrismaOrdersRepository,
        },
        OrdersService,
    ],
    exports: [OrdersService],
})
export class OrdersModule {}
