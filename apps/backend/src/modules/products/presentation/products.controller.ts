import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    ParseIntPipe,
    ParseUUIDPipe,
    Patch,
    Post,
    Put,
    Query,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import {
    CreateProductDto,
    UpdateProductDto,
    UpsertProductReviewDto,
} from '../application/dto/products.dto';
import { ProductsService } from '../application/services/products.service';

@ApiTags('Products')
@Controller('products')
export class ProductsController {
    constructor(private readonly productsService: ProductsService) {}

    @Public()
    @Get()
    @ApiOperation({
        summary:
            'Paginated product listing with category filter, price range, and accent-insensitive Vietnamese search',
    })
    async findAll(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('categoryId') categoryId?: string,
        @Query('cid') cid?: string,
        @Query('keyword') keyword?: string,
        @Query('available') available?: string,
        @Query('minPrice') minPrice?: string,
        @Query('maxPrice') maxPrice?: string,
        @Query('sort') sort?: 'newest' | 'price_asc' | 'price_desc' | 'id_asc',
    ) {
        const parsedMin =
            minPrice !== undefined && minPrice.trim() !== '' && Number.isFinite(Number(minPrice))
                ? Math.max(0, Number(minPrice))
                : undefined;
        const parsedMax =
            maxPrice !== undefined && maxPrice.trim() !== '' && Number.isFinite(Number(maxPrice))
                ? Math.max(0, Number(maxPrice))
                : undefined;

        return this.productsService.findAll({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 10,
            categoryId: categoryId ?? cid,
            keyword,
            available: available === 'true' ? true : available === 'false' ? false : undefined,
            minPrice: parsedMin,
            maxPrice: parsedMax,
            sort,
        });
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('admin/list')
    @ApiOperation({
        summary: 'Admin paginated product listing with stock status & soft-deleted filter',
    })
    async findAllForAdmin(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('categoryId') categoryId?: string,
        @Query('keyword') keyword?: string,
        @Query('stockStatus') stockStatus?: 'all' | 'low' | 'out' | 'hidden' | 'deleted',
    ) {
        return this.productsService.findAllForAdmin({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            categoryId,
            keyword,
            stockStatus,
        });
    }

    @Public()
    @Get(':id/reviews')
    @ApiOperation({ summary: 'List customer reviews & rating breakdown for a product' })
    async listReviews(@Param('id', ParseIntPipe) id: number) {
        return this.productsService.listReviews(id);
    }

    @Post(':id/reviews')
    @ApiOperation({ summary: 'Submit or update authenticated customer review for a product' })
    async upsertReview(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpsertProductReviewDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.upsertReview(id, dto, actor, req.ip);
    }

    @Delete(':id/reviews/:reviewId')
    @ApiOperation({ summary: 'Delete own product review (or Admin/Staff moderation)' })
    async deleteReview(
        @Param('id', ParseIntPipe) id: number,
        @Param('reviewId', ParseUUIDPipe) reviewId: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.deleteReview(id, reviewId, actor, req.ip);
    }

    @Public()
    @Get(':id')
    @ApiOperation({ summary: 'Get product detail and related products' })
    async findOne(@Param('id', ParseIntPipe) id: number) {
        return this.productsService.findById(id);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post()
    @ApiOperation({ summary: 'Create product (Admin & Staff)' })
    async create(
        @Body() dto: CreateProductDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.create(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Put(':id')
    @ApiOperation({ summary: 'Update product via PUT (Admin & Staff)' })
    async put(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateProductDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch(':id')
    @ApiOperation({ summary: 'Update product via PATCH (Admin & Staff)' })
    async patch(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateProductDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Delete(':id')
    @ApiOperation({ summary: 'Soft-delete product while preserving order history (Admin & Staff)' })
    async remove(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.softDelete(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/restore')
    @ApiOperation({ summary: 'Restore a soft-deleted product (ADMIN only)' })
    async restore(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.productsService.restore(id, actor, req.ip);
    }
}
