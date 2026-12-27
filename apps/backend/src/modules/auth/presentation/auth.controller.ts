import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import {
    type AuthenticatedSessionUser,
    CurrentUser,
    Public,
    RawResponse,
    type RequestWithAuth,
} from '../../../common/decorators/auth.decorators';
import { AuthService } from '../application/services/auth.service';
import {
    ChangePasswordRequestDto,
    ForgotPasswordRequestDto,
    LoginRequestDto,
    RegisterRequestDto,
    ResetPasswordRequestDto,
} from '../application/dto/auth.dto';
import { loadAppEnv } from '../../../config/env.config';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) {}

    @Public()
    @Get('me')
    @ApiOperation({ summary: 'Get current authenticated user session & CSRF token' })
    async getMe(@Req() req: RequestWithAuth, @Res({ passthrough: true }) res: Response) {
        return this.authService.getSessionState(req, res);
    }

    @Public()
    @Post('register')
    @ApiOperation({ summary: 'Register a new customer account' })
    async register(@Body() dto: RegisterRequestDto, @Req() req: RequestWithAuth) {
        return this.authService.register(dto, req.ip);
    }

    @Public()
    @Post('login')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Authenticate with username/email and password' })
    async login(
        @Body() dto: LoginRequestDto,
        @Req() req: RequestWithAuth,
        @Res({ passthrough: true }) res: Response,
    ) {
        return this.authService.login(dto, req, res);
    }

    @Post('logout')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Revoke server-side Redis session and clear cookie' })
    async logout(@Req() req: RequestWithAuth, @Res({ passthrough: true }) res: Response) {
        return this.authService.logout(req, res);
    }

    @Public()
    @Post('forgot-password')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Request single-use password reset token' })
    async forgotPassword(@Body() dto: ForgotPasswordRequestDto, @Req() req: RequestWithAuth) {
        return this.authService.forgotPassword(dto, req.ip);
    }

    @Public()
    @Get('reset-password/verify')
    @ApiOperation({ summary: 'Check if a password reset token is currently valid' })
    async verifyResetToken(@Query('token') token: string) {
        return this.authService.verifyResetToken(token);
    }

    @Public()
    @Post('reset-password')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Complete password reset with single-use token' })
    async resetPassword(@Body() dto: ResetPasswordRequestDto, @Req() req: RequestWithAuth) {
        return this.authService.resetPassword(dto, req.ip);
    }

    @Post('change-password')
    @HttpCode(HttpStatus.OK)
    @ApiOperation({ summary: 'Change password for authenticated user' })
    async changePassword(
        @CurrentUser() user: AuthenticatedSessionUser,
        @Body() dto: ChangePasswordRequestDto,
        @Req() req: RequestWithAuth,
    ) {
        return this.authService.changePassword(user, dto, req.ip);
    }

    @Public()
    @RawResponse()
    @Get('google')
    @ApiOperation({ summary: 'Initiate optional Google OAuth2 login' })
    initiateGoogleLogin(@Res() res: Response): void {
        const authUrl = this.authService.buildGoogleOAuthAuthorizationUrl(res);
        if (!authUrl) {
            const base = loadAppEnv().APP_PUBLIC_URL.replace(/\/$/, '');
            res.redirect(`${base}/auth/login/form?message=Google+OAuth2+chua+duoc+cau+hinh`);
            return;
        }
        res.redirect(authUrl);
    }

    @Public()
    @RawResponse()
    @Get('google/callback')
    @ApiOperation({ summary: 'Handle Google OAuth2 authorization callback' })
    async googleCallback(
        @Query('code') code: string | undefined,
        @Query('state') state: string | undefined,
        @Req() req: RequestWithAuth,
        @Res() res: Response,
    ): Promise<void> {
        const redirectTarget = await this.authService.handleGoogleOAuthCallback(
            code,
            state,
            req,
            res,
        );
        res.redirect(redirectTarget);
    }
}
