import { Controller, Get, HttpCode, HttpStatus, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import { DashboardService } from '../application/services/dashboard.service';

@ApiTags('Dashboard')
@Controller('dashboard')
export class DashboardController {
    constructor(private readonly dashboardService: DashboardService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('summary')
    @ApiOperation({
        summary: 'Get Admin Dashboard statistics, charts, and operational exception alerts',
    })
    async getSummary(@Query('days') days?: string) {
        return this.dashboardService.getSummary(days ? Number(days) : undefined);
    }

    @Roles(RoleCode.ADMIN)
    @Post('clear-cache')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Clear Redis storefront & dashboard caches immediately (ADMIN only)',
    })
    async clearCache(@CurrentUser() actor: AuthenticatedSessionUser, @Req() req: RequestWithAuth) {
        return this.dashboardService.clearSystemCaches(actor, req.ip);
    }
}
