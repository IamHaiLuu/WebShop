import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import { CategoriesService } from '../application/services/categories.service';
import { CreateCategoryDto, UpdateCategoryDto } from '../application/dto/categories.dto';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
    constructor(private readonly categoriesService: CategoriesService) {}

    @Public()
    @Get()
    @ApiOperation({ summary: 'List all active categories (cached via Redis)' })
    async findAll() {
        return this.categoriesService.findAll();
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('admin/deleted')
    @ApiOperation({ summary: 'List soft-deleted categories (Admin & Staff)' })
    async findDeleted() {
        return this.categoriesService.findDeleted();
    }

    @Public()
    @Get(':id')
    @ApiOperation({ summary: 'Get category by ID' })
    async findOne(@Param('id') id: string) {
        return this.categoriesService.findById(id);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post()
    @ApiOperation({ summary: 'Create category (Admin & Staff)' })
    async create(
        @Body() dto: CreateCategoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.create(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Put(':id')
    @ApiOperation({ summary: 'Update category via PUT (Admin & Staff)' })
    async put(
        @Param('id') id: string,
        @Body() dto: UpdateCategoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch(':id')
    @ApiOperation({ summary: 'Update category via PATCH (Admin & Staff)' })
    async patch(
        @Param('id') id: string,
        @Body() dto: UpdateCategoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Delete(':id')
    @ApiOperation({ summary: 'Delete category safely (Admin & Staff)' })
    async remove(
        @Param('id') id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.remove(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/restore')
    @ApiOperation({ summary: 'Restore a soft-deleted category (ADMIN only)' })
    async restore(
        @Param('id') id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.categoriesService.restore(id, actor, req.ip);
    }
}
