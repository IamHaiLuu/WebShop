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
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import {
    AssignRoleDto,
    CreateUserAddressDto,
    CreateUserDto,
    UpdateMyProfileDto,
    UpdateUserAddressDto,
    UpdateUserDto,
} from '../application/dto/users.dto';
import { UsersService } from '../application/services/users.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get()
    @ApiOperation({ summary: 'List users (Admin & Staff)' })
    async findAll(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('search') search?: string,
        @Query('adminOnly') adminOnly?: string,
        @Query('status') status?: 'all' | 'active' | 'locked' | 'deleted',
    ) {
        return this.usersService.findAll({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 100,
            search,
            adminOnly: adminOnly === 'true',
            status,
        });
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('authorities')
    @ApiOperation({ summary: 'List user-role assignments for Admin Authorities matrix' })
    async listAuthorities(@Query('adminOnly') adminOnly?: string) {
        return this.usersService.listAuthorities(adminOnly === 'true');
    }

    @Get('me/profile')
    @ApiOperation({ summary: 'Get authenticated customer own profile' })
    async getMyProfile(@CurrentUser() actor: AuthenticatedSessionUser) {
        return this.usersService.findById(actor.userId, actor);
    }

    @Patch('me/profile')
    @ApiOperation({ summary: 'Update authenticated customer own profile (name, email, avatar)' })
    async updateMyProfile(
        @Body() dto: UpdateMyProfileDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.updateMyProfile(actor, dto, req.ip);
    }

    @Get('me/addresses')
    @ApiOperation({ summary: 'List authenticated customer saved shipping addresses' })
    async listMyAddresses(@CurrentUser() actor: AuthenticatedSessionUser) {
        return this.usersService.listMyAddresses(actor.userId);
    }

    @Post('me/addresses')
    @ApiOperation({ summary: 'Create a new saved shipping address for authenticated customer' })
    async createMyAddress(
        @Body() dto: CreateUserAddressDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
    ) {
        return this.usersService.createMyAddress(actor.userId, dto);
    }

    @Patch('me/addresses/:addressId')
    @ApiOperation({
        summary: 'Update a saved shipping address belonging to authenticated customer',
    })
    async updateMyAddress(
        @Param('addressId', ParseUUIDPipe) addressId: string,
        @Body() dto: UpdateUserAddressDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
    ) {
        return this.usersService.updateMyAddress(actor.userId, addressId, dto);
    }

    @Delete('me/addresses/:addressId')
    @ApiOperation({
        summary: 'Delete a saved shipping address belonging to authenticated customer',
    })
    async deleteMyAddress(
        @Param('addressId', ParseUUIDPipe) addressId: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
    ) {
        return this.usersService.deleteMyAddress(actor.userId, addressId);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get(':id/support-summary')
    @ApiOperation({
        summary:
            'Get Customer 360° support summary (orders, cart, wishlist, contacts — Admin & Staff)',
    })
    async getSupportSummary(@Param('id', ParseIntPipe) id: number) {
        return this.usersService.getCustomerSupportSummary(id);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post(':id/send-password-reset')
    @ApiOperation({
        summary: 'Generate single-use password reset link to assist a customer (Admin & Staff)',
    })
    async sendPasswordReset(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.issuePasswordResetForCustomer(id, actor, req.ip);
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get user profile by ID (Admin/Staff or resource owner)' })
    async findOne(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
    ) {
        return this.usersService.findById(id, actor);
    }

    @Roles(RoleCode.ADMIN)
    @Post()
    @ApiOperation({ summary: 'Create user account (Admin only)' })
    async create(
        @Body() dto: CreateUserDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.create(dto, actor, req.ip);
    }

    @Patch(':id')
    @ApiOperation({ summary: 'Update user account (Admin or self)' })
    async patch(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateUserDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.update(id, dto, actor, req.ip);
    }

    @Put(':id')
    @ApiOperation({ summary: 'Update user account via PUT (Admin or self)' })
    async put(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateUserDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.update(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Delete(':id')
    @ApiOperation({
        summary: 'Soft-delete user account while preserving order history (Admin only)',
    })
    async remove(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.softDelete(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/restore')
    @ApiOperation({ summary: 'Restore a soft-deleted user account (Admin only)' })
    async restore(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.restoreUser(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/revoke-sessions')
    @ApiOperation({ summary: 'Force-revoke all active Redis sessions of a user (Admin only)' })
    async revokeSessions(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.forceRevokeUserSessions(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Post(':id/roles')
    @ApiOperation({ summary: 'Grant role to user (Admin only)' })
    async grantRole(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: AssignRoleDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.grantRole(id, dto.roleCode, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Delete(':id/roles/:roleCode')
    @ApiOperation({ summary: 'Revoke role from user (Admin only)' })
    async revokeRole(
        @Param('id', ParseIntPipe) id: number,
        @Param('roleCode') roleCode: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.usersService.revokeRole(id, roleCode, actor, req.ip);
    }
}
