import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleCode, type UpdateSiteSettingsPayload } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import { AppSettingsService } from '../application/services/app-settings.service';

@ApiTags('App Settings')
@Controller('settings')
export class AppSettingsController {
    constructor(private readonly settingsService: AppSettingsService) {}

    @Public()
    @Get('public')
    @ApiOperation({
        summary: 'Get live storefront & operational site settings (cached in Redis)',
    })
    async getPublicSettings() {
        return this.settingsService.getSiteSettings();
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('admin')
    @ApiOperation({ summary: 'Get current site settings for Admin Settings UI (Admin & Staff)' })
    async getAdminSettings() {
        return this.settingsService.getSiteSettings();
    }

    @Roles(RoleCode.ADMIN)
    @Patch('admin')
    @ApiOperation({
        summary:
            'Update storefront CMS & live operational settings without code changes (ADMIN only)',
    })
    async updateSettings(
        @Body() body: UpdateSiteSettingsPayload,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.settingsService.updateSiteSettings(body, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post('admin/reset')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Reset site settings back to Julie defaults (ADMIN only)' })
    async resetSettings(
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.settingsService.resetToDefaults(actor, req.ip);
    }
}
