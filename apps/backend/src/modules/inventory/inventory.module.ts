import { Module } from '@nestjs/common';
import { ProductsModule } from '../products/products.module';
import { InventoryController } from './presentation/inventory.controller';
import { InventoryService } from './application/services/inventory.service';

export { AdminAdjustInventoryDto } from './application/dto/inventory.dto';
export {
    InventoryService,
    type ReservedProductRow,
} from './application/services/inventory.service';
export { InventoryController } from './presentation/inventory.controller';

@Module({
    imports: [ProductsModule],
    controllers: [InventoryController],
    providers: [InventoryService],
    exports: [InventoryService],
})
export class InventoryModule {}
