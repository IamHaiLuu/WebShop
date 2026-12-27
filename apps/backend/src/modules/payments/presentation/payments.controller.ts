import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Post,
    Query,
    Req,
    Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    RawResponse,
    type RequestWithAuth,
    SkipCsrf,
} from '../../../common/decorators/auth.decorators';
import { loadAppEnv } from '../../../config/env.config';
import { CompleteMockPaymentDto } from '../application/dto/payments.dto';
import { PaymentsService } from '../application/services/payments.service';

@ApiTags('Payments')
@Controller('payments')
export class PaymentsController {
    constructor(private readonly paymentsService: PaymentsService) {}

    @Public()
    @RawResponse()
    @Get('vnpay/return')
    @ApiOperation({
        summary: 'VNPay browser return callback (verifies HMAC-SHA512 & redirects to UI)',
    })
    async vnpayReturn(
        @Query() query: Record<string, string>,
        @Req() req: RequestWithAuth,
        @Res() res: Response,
    ): Promise<void> {
        const base = loadAppEnv().APP_PUBLIC_URL.replace(/\/$/, '');
        const result = await this.paymentsService.handleVnpayCallback(query, req.ip);

        if (result.status === 'PAID') {
            const qs = new URLSearchParams({
                orderId: String(result.orderId ?? ''),
                orderCode: result.orderCode ?? '',
                amountVnd: result.amountVnd ?? '',
                txnId: result.transactionId ?? '',
                responseCode: result.responseCode,
            });
            res.redirect(`${base}/payment/success?${qs.toString()}`);
            return;
        }

        const qs = new URLSearchParams({
            orderId: String(result.orderId ?? ''),
            orderCode: result.orderCode ?? '',
            amountVnd: result.amountVnd ?? '',
            responseCode: result.responseCode,
            message: result.message,
        });
        res.redirect(`${base}/payment/failed?${qs.toString()}`);
    }

    @Public()
    @SkipCsrf()
    @RawResponse()
    @Get('vnpay/ipn')
    @ApiOperation({ summary: 'VNPay server-to-server IPN GET webhook' })
    async vnpayIpnGet(@Query() query: Record<string, string>, @Req() req: RequestWithAuth) {
        const result = await this.paymentsService.handleVnpayCallback(query, req.ip);
        return { RspCode: result.rspCode, Message: result.message };
    }

    @Public()
    @SkipCsrf()
    @RawResponse()
    @Post('vnpay/ipn')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'VNPay server-to-server IPN POST webhook' })
    async vnpayIpnPost(
        @Query() query: Record<string, string>,
        @Body() body: Record<string, string>,
        @Req() req: RequestWithAuth,
    ) {
        const merged = { ...(body ?? {}), ...(query ?? {}) };
        const result = await this.paymentsService.handleVnpayCallback(merged, req.ip);
        return { RspCode: result.rspCode, Message: result.message };
    }

    @Get('mock/:transactionRef')
    @ApiOperation({ summary: 'Inspect Mock Payment context in local dev/test mode' })
    async getMockContext(
        @Param('transactionRef') transactionRef: string,
        @CurrentUser() user: AuthenticatedSessionUser,
    ) {
        return this.paymentsService.getMockPaymentContext(transactionRef, user);
    }

    @Post('mock/:transactionRef/complete')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Complete or fail Mock Payment transaction in dev/test mode' })
    async completeMock(
        @Param('transactionRef') transactionRef: string,
        @Body() dto: CompleteMockPaymentDto,
        @CurrentUser() user: AuthenticatedSessionUser,
        @Req() req: RequestWithAuth,
    ) {
        return this.paymentsService.completeMockPayment(transactionRef, dto, user, req.ip);
    }
}
