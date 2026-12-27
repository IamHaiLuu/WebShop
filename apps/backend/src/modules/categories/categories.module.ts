import { Module } from '@nestjs/common';
import { CategoriesController } from './presentation/categories.controller';
import { CategoriesService } from './application/services/categories.service';

export { CreateCategoryDto, UpdateCategoryDto } from './application/dto/categories.dto';
export { toCategoryDto } from './infrastructure/mappers/category.mapper';
export { CategoriesService } from './application/services/categories.service';
export { CategoriesController } from './presentation/categories.controller';

@Module({
    controllers: [CategoriesController],
    providers: [CategoriesService],
    exports: [CategoriesService],
})
export class CategoriesModule {}
