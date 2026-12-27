import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ContactTicketStatus, RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import {
    ContactMessageDto,
    NewsletterSubscribeDto,
    UpdateContactTicketDto,
    UpdateSubscriberStatusDto,
} from '../application/dto/notifications.dto';
import { NotificationsService } from '../application/services/notifications.service';

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
    constructor(private readonly notificationsService: NotificationsService) {}

    @Public()
    @Post('contact')
    @ApiOperation({ summary: 'Submit storefront contact form (persists full message)' })
    async submitContact(@Body() dto: ContactMessageDto, @Req() req: RequestWithAuth) {
        return this.notificationsService.submitContactInquiry(dto, req.ip);
    }

    @Public()
    @Post('newsletter')
    @ApiOperation({ summary: 'Subscribe email to storefront newsletter' })
    async subscribeNewsletter(@Body() dto: NewsletterSubscribeDto, @Req() req: RequestWithAuth) {
        return this.notificationsService.subscribeNewsletter(dto, req.ip);
    }

    @Get('my-contacts')
    @ApiOperation({
        summary: 'List authenticated customer own submitted support inquiries & staff replies',
    })
    async listMyContacts(@CurrentUser() actor: AuthenticatedSessionUser) {
        return this.notificationsService.listMyContactMessages(actor.userId, actor.email);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('contacts')
    @ApiOperation({ summary: 'List paginated customer contact inquiries (Admin & Staff)' })
    async listContacts(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('search') search?: string,
        @Query('status') status?: string,
    ) {
        const validStatus =
            status && Object.values(ContactTicketStatus).includes(status as ContactTicketStatus)
                ? (status as ContactTicketStatus)
                : 'all';
        return this.notificationsService.listContactMessages({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 15,
            search,
            status: validStatus,
        });
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch('contacts/:id')
    @ApiOperation({
        summary: 'Update customer contact inquiry status & internal support note (Admin & Staff)',
    })
    async updateContact(
        @Param('id') id: string,
        @Body() dto: UpdateContactTicketDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.notificationsService.updateContactTicket(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Delete('contacts/:id')
    @ApiOperation({ summary: 'Delete contact message (ADMIN only)' })
    async deleteContact(
        @Param('id') id: string,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.notificationsService.deleteContactMessage(id, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get('subscribers')
    @ApiOperation({ summary: 'List paginated newsletter subscribers (Admin & Staff)' })
    async listSubscribers(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('search') search?: string,
        @Query('status') status?: 'all' | 'active' | 'inactive',
    ) {
        return this.notificationsService.listNewsletterSubscribers({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            search,
            status,
        });
    }

    @Roles(RoleCode.ADMIN)
    @Patch('subscribers/:id')
    @ApiOperation({ summary: 'Toggle newsletter subscriber active state (ADMIN only)' })
    async updateSubscriber(
        @Param('id') id: string,
        @Body() dto: UpdateSubscriberStatusDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.notificationsService.updateSubscriberStatus(id, dto.isActive, actor, req.ip);
    }
}
