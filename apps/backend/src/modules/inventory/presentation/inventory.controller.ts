import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InventoryTxType, RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import { AdminAdjustInventoryDto } from '../application/dto/inventory.dto';
import { InventoryService } from '../application/services/inventory.service';

@ApiTags('Inventory')
@Controller('inventory')
export class InventoryController {
    constructor(private readonly inventoryService: InventoryService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('summary')
    @ApiOperation({ summary: 'Get inventory operational summary metrics (Admin & Staff)' })
    async getSummary() {
        return this.inventoryService.getSummary();
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('transactions')
    @ApiOperation({ summary: 'Paginated inventory transaction ledger (Admin & Staff)' })
    async listTransactions(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('productId') productId?: string,
        @Query('orderId') orderId?: string,
        @Query('type') type?: string,
        @Query('search') search?: string,
    ) {
        const validType =
            type && Object.values(InventoryTxType).includes(type as InventoryTxType)
                ? (type as InventoryTxType)
                : undefined;
        return this.inventoryService.listTransactions({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            productId: productId && /^\d+$/.test(productId) ? Number(productId) : undefined,
            orderId: orderId && /^\d+$/.test(orderId) ? Number(orderId) : undefined,
            type: validType,
            search,
        });
    }

    @Roles(RoleCode.ADMIN)
    @Post('adjust')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Direct ADMIN stock adjustment (DELTA or absolute SET) with mandatory audit note',
    })
    async adjustStock(
        @Body() dto: AdminAdjustInventoryDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.inventoryService.adjustStockByAdmin(dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post('release-expired')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Manually release expired unpaid order stock reservations' })
    async releaseExpired(
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.inventoryService.triggerReleaseExpiredReservations(actor, req.ip);
    }
}
