import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { ProductsModule } from '../products/products.module';
import { PaymentsController } from './presentation/payments.controller';
import { PaymentsService } from './application/services/payments.service';

export { CompleteMockPaymentDto } from './application/dto/payments.dto';
export { generateRefundRequestId, PaymentsService } from './application/services/payments.service';
export { PaymentsController } from './presentation/payments.controller';

@Module({
    imports: [InventoryModule, ProductsModule],
    controllers: [PaymentsController],
    providers: [PaymentsService],
    exports: [PaymentsService],
})
export class PaymentsModule {}
