import { Module } from '@nestjs/common';
import { ProductsController } from './presentation/products.controller';
import { ProductsService } from './application/services/products.service';

export {
    CreateProductDto,
    UpdateProductDto,
    UpsertProductReviewDto,
} from './application/dto/products.dto';
export { ProductsService } from './application/services/products.service';
export { ProductsController } from './presentation/products.controller';
export {
    resolveProductImageUrls,
    toProductDto,
    type ProductWithCategory,
} from './infrastructure/mappers/product.mapper';

@Module({
    controllers: [ProductsController],
    providers: [ProductsService],
    exports: [ProductsService],
})
export class ProductsModule {}
