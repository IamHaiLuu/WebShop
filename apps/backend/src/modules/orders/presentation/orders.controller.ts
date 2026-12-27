import {
    BadRequestException,
    Body,
    Controller,
    Get,
    Headers,
    HttpCode,
    HttpStatus,
    Param,
    ParseIntPipe,
    Patch,
    Post,
    Query,
    Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrderStatus, PaymentStatus, RoleCode } from '@webshop/contracts';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    type RequestWithAuth,
    Roles,
} from '../../../common/decorators/auth.decorators';
import {
    AdminOverrideOrderDto,
    ConfirmOrderRefundDto,
    CreateCheckoutDto,
    UpdateOrderStatusDto,
    UpdateOrderSupportNoteDto,
} from '../application/dto/orders.dto';
import { OrdersService } from '../application/services/orders.service';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
    constructor(private readonly ordersService: OrdersService) {}

    @Public()
    @Get('track')
    @ApiOperation({
        summary: 'Public order status & tracking lookup by exact orderCode + customer email',
    })
    async trackOrder(@Query('orderCode') orderCode?: string, @Query('email') email?: string) {
        if (!orderCode?.trim() || !email?.trim()) {
            throw new BadRequestException('Vui lòng nhập đầy đủ mã đơn hàng và email đặt hàng.');
        }
        return this.ordersService.trackOrderPublic(orderCode, email);
    }

    @Get('quote')
    @ApiOperation({
        summary:
            'Authoritative backend checkout quote (live cart subtotal, coupon discount, shipping fee, FX rate, VND totals)',
    })
    async getCheckoutQuote(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Query('country') country?: string,
        @Query('couponCode') couponCode?: string,
    ) {
        return this.ordersService.getCheckoutQuote(user.userId, country, couponCode);
    }

    @Post('checkout')
    @ApiOperation({
        summary:
            'Atomically create PENDING order from locked server cart, re-verify prices, reserve stock, and initiate payment',
    })
    async checkout(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Body() dto: CreateCheckoutDto,
        @Req() req: RequestWithAuth,
        @Headers('idempotency-key') idempotencyHeader?: string,
        @Headers('x-idempotency-key') legacyIdempotencyHeader?: string,
    ) {
        const rawKey = (idempotencyHeader ?? legacyIdempotencyHeader ?? dto.idempotencyKey)?.trim();
        if (rawKey && (rawKey.length < 8 || rawKey.length > 100)) {
            throw new BadRequestException('Idempotency-Key phải có độ dài từ 8 đến 100 ký tự.');
        }
        return this.ordersService.checkout(user, dto, req.ip || '127.0.0.1', rawKey || undefined);
    }

    @Get('my')
    @ApiOperation({ summary: 'List authenticated customer order history' })
    async getMyOrders(@CurrentUser() user: AuthenticatedSessionUser) {
        return this.ordersService.getMyOrders(user.userId);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Get()
    @ApiOperation({ summary: 'List all orders with filtering and search (Admin & Staff only)' })
    async listAll(
        @Query('page') page?: string,
        @Query('limit') limit?: string,
        @Query('paymentStatus') paymentStatus?: string,
        @Query('orderStatus') orderStatus?: string,
        @Query('search') search?: string,
        @Query('q') q?: string,
        @Query('keyword') keyword?: string,
    ) {
        const validOrderStatus =
            orderStatus && Object.values(OrderStatus).includes(orderStatus as OrderStatus)
                ? (orderStatus as OrderStatus)
                : undefined;
        const validPaymentStatus =
            paymentStatus && Object.values(PaymentStatus).includes(paymentStatus as PaymentStatus)
                ? (paymentStatus as PaymentStatus)
                : undefined;
        const effectiveSearch = (search ?? q ?? keyword)?.trim() || undefined;

        return this.ordersService.listAllOrders({
            page: page ? Number(page) : 1,
            limit: limit ? Number(limit) : 20,
            paymentStatus: validPaymentStatus,
            orderStatus: validOrderStatus,
            search: effectiveSearch,
        });
    }

    @Get(':id')
    @ApiOperation({ summary: 'Get order detail by ID (enforces resource ownership check)' })
    async getOne(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() user: AuthenticatedSessionUser,
    ) {
        return this.ordersService.getOrderById(id, user);
    }

    @Post(':id/pay')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Continue payment for an active PENDING order before its reservation expires',
    })
    async continuePayment(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() user: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.ordersService.continuePayment(id, user, req.ip || '127.0.0.1');
    }

    @Post(':id/cancel')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: 'Customer self-cancel an unpaid PENDING order and release reserved stock',
    })
    async cancelByCustomer(
        @Param('id', ParseIntPipe) id: number,
        @CurrentUser() user: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.ordersService.cancelPendingOrderByCustomer(id, user, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch(':id/status')
    @ApiOperation({ summary: 'Update order workflow status (Admin & Staff only)' })
    async updateStatus(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateOrderStatusDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.ordersService.updateStatusByStaff(id, dto.orderStatus, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Post(':id/refund')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary:
            'Execute gateway refund or record verified VNPay refund transaction code to move REFUND_PENDING -> REFUNDED',
    })
    async confirmRefund(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: ConfirmOrderRefundDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.ordersService.confirmOrderRefund(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN, RoleCode.STAFF)
    @Patch(':id/support-note')
    @ApiOperation({
        summary: 'Update shipping tracking code & internal customer support note (Admin & Staff)',
    })
    async updateSupportNote(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: UpdateOrderSupportNoteDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.ordersService.updateSupportNote(id, dto, actor, req.ip);
    }

    @Roles(RoleCode.ADMIN)
    @Patch(':id/admin-override')
    @ApiOperation({
        summary:
            'Direct exception override on order address, statuses, payment sync, amounts, and inventory (ADMIN only)',
    })
    async adminOverride(
        @Param('id', ParseIntPipe) id: number,
        @Body() dto: AdminOverrideOrderDto,
        @CurrentUser() actor: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.ordersService.adminOverrideOrder(id, dto, actor, req.ip);
    }
}
