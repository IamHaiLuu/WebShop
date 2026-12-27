import {
    BadRequestException,
    ConflictException,
    Injectable,
    Optional,
    UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { Request, Response } from 'express';
import { RoleCodeEnum } from '@prisma/client';
import { AuthSessionDto, RoleCode } from '@webshop/contracts';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { loadAppEnv } from '../../../../config/env.config';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import { AppSettingsService } from '../../../app-settings/app-settings.module';
import { NotificationsService } from '../../../notifications/notifications.module';
import { PasswordHasherService } from '../../infrastructure/password-hasher.service';
import { SessionService } from '../../infrastructure/session.service';
import { RateLimitService } from '../../infrastructure/rate-limit.service';
import {
    ChangePasswordRequestDto,
    ForgotPasswordRequestDto,
    LoginRequestDto,
    RegisterRequestDto,
    ResetPasswordRequestDto,
} from '../dto/auth.dto';
import { extractSortedRoles, toUserDto } from '../../../users/infrastructure/mappers/user.mapper';
import {
    AuthenticatedSessionUser,
    RequestWithAuth,
} from '../../../../common/decorators/auth.decorators';

@Injectable()
export class AuthService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly passwordHasher: PasswordHasherService,
        private readonly sessionService: SessionService,
        private readonly rateLimit: RateLimitService,
        private readonly auditLogs: AuditLogsService,
        private readonly notifications: NotificationsService,
        @Optional() private readonly appSettings?: AppSettingsService,
    ) {}

    private async buildCheckoutConfig() {
        const env = loadAppEnv();
        const cfg = this.appSettings
            ? await this.appSettings.getRuntimeBusinessConfig()
            : {
                  domesticShippingFeeUsd: env.SHIPPING_FEE_VN_USD,
                  internationalShippingFeeUsd: env.SHIPPING_FEE_INTL_USD,
                  exchangeRateUsdToVnd: env.VNPAY_EXCHANGE_RATE_USD_TO_VND,
              };
        return {
            exchangeRateUsdToVnd: cfg.exchangeRateUsdToVnd,
            domesticShippingFeeUsd: cfg.domesticShippingFeeUsd.toFixed(2),
            internationalShippingFeeUsd: cfg.internationalShippingFeeUsd.toFixed(2),
        };
    }

    async getSessionState(req: RequestWithAuth, res: Response): Promise<AuthSessionDto> {
        const env = loadAppEnv();
        let userDto = null;
        let csrfToken: string;

        if (req.sessionUser) {
            const dbUser = await this.prisma.user.findFirst({
                where: { id: req.sessionUser.userId, isActive: true, deletedAt: null },
                include: { userRoles: { include: { role: true } } },
            });
            if (dbUser) {
                userDto = toUserDto(dbUser);
                csrfToken = req.sessionUser.csrfToken;
            } else {
                await this.sessionService.revokeSession(
                    req.sessionUser.sessionId,
                    req.sessionUser.userId,
                );
                this.sessionService.clearSessionCookie(res);
                csrfToken = this.sessionService.ensureGuestCsrfToken(req, res);
            }
        } else {
            csrfToken = this.sessionService.ensureGuestCsrfToken(req, res);
        }

        return {
            authenticated: Boolean(userDto),
            user: userDto,
            csrfToken,
            oauthGoogleEnabled: Boolean(
                env.GOOGLE_OAUTH_ENABLED && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
            ),
            paymentProviders: {
                defaultProvider: env.PAYMENT_DEFAULT_PROVIDER,
                vnpayEnabled: Boolean(
                    env.VNPAY_ENABLED && env.VNPAY_TMN_CODE && env.VNPAY_HASH_SECRET,
                ),
                mockEnabled: env.PAYMENT_MOCK_ENABLED,
            },
            checkoutConfig: await this.buildCheckoutConfig(),
        };
    }

    async register(dto: RegisterRequestDto, ipAddress?: string) {
        await this.rateLimit.consumeOrThrow(`register:${ipAddress ?? 'unknown'}`, 8, 60);

        const normalizedUsername = dto.username.trim();
        const normalizedEmail = dto.email.trim().toLowerCase();

        const existing = await this.prisma.user.findFirst({
            where: {
                OR: [
                    { username: { equals: normalizedUsername, mode: 'insensitive' } },
                    { email: { equals: normalizedEmail, mode: 'insensitive' } },
                ],
            },
        });

        if (existing) {
            if (existing.username.toLowerCase() === normalizedUsername.toLowerCase()) {
                throw new ConflictException('Tên đăng nhập đã tồn tại!');
            }
            throw new ConflictException('Địa chỉ email đã được sử dụng!');
        }

        const passwordHash = await this.passwordHasher.hash(dto.password);
        const customerRole = await this.prisma.role.findUnique({
            where: { code: RoleCodeEnum.CUSTOMER },
        });

        const created = await this.prisma.user.create({
            data: {
                username: normalizedUsername,
                passwordHash,
                fullname: dto.fullname.trim(),
                email: normalizedEmail,
                isActive: true,
                requiresPasswordReset: false,
                ...(customerRole
                    ? {
                          userRoles: {
                              create: [{ roleId: customerRole.id }],
                          },
                      }
                    : {}),
            },
            include: {
                userRoles: { include: { role: true } },
            },
        });

        await this.auditLogs.record({
            actorUserId: created.id,
            action: 'USER_REGISTERED',
            entityType: 'User',
            entityId: created.id,
            metadata: { username: created.username, email: created.email },
            ipAddress,
        });

        return {
            message: 'New account registration successful!',
            user: toUserDto(created),
        };
    }

    async login(
        dto: LoginRequestDto,
        req: RequestWithAuth,
        res: Response,
    ): Promise<AuthSessionDto> {
        const ip = req.ip || 'unknown';
        await this.rateLimit.consumeOrThrow(`login:ip:${ip}`, 15, 60);
        await this.rateLimit.consumeOrThrow(
            `login:user:${dto.username.trim().toLowerCase()}`,
            10,
            60,
        );

        const user = await this.prisma.user.findFirst({
            where: {
                OR: [
                    { username: { equals: dto.username.trim(), mode: 'insensitive' } },
                    { email: { equals: dto.username.trim().toLowerCase(), mode: 'insensitive' } },
                ],
                deletedAt: null,
            },
            include: {
                userRoles: { include: { role: true } },
            },
        });

        if (!user || !user.isActive) {
            throw new UnauthorizedException('Wrong login information!');
        }

        if (user.requiresPasswordReset || !user.passwordHash) {
            throw new UnauthorizedException(
                'Tài khoản cần đặt lại mật khẩu an toàn trước khi đăng nhập. Vui lòng sử dụng chức năng Quên mật khẩu.',
            );
        }

        const valid = await this.passwordHasher.verify(user.passwordHash, dto.password);
        if (!valid) {
            await this.auditLogs.record({
                actorUserId: user.id,
                action: 'AUTH_LOGIN_FAILED',
                entityType: 'User',
                entityId: user.id,
                ipAddress: ip,
            });
            throw new UnauthorizedException('Wrong login information!');
        }

        // Rotate previous session if one was present on this browser
        if (req.sessionUser) {
            await this.sessionService.revokeSession(
                req.sessionUser.sessionId,
                req.sessionUser.userId,
            );
        }

        const roles = extractSortedRoles(user);
        const session = await this.sessionService.createSession(
            res,
            {
                userId: user.id,
                username: user.username,
                email: user.email,
                fullname: user.fullname,
                roles,
            },
            {
                rememberMe: Boolean(dto.rememberMe),
                ipAddress: ip,
                userAgent: req.headers['user-agent'],
            },
        );

        await this.auditLogs.record({
            actorUserId: user.id,
            action: 'AUTH_LOGIN_SUCCESS',
            entityType: 'User',
            entityId: user.id,
            metadata: { rememberMe: Boolean(dto.rememberMe) },
            ipAddress: ip,
        });

        const env = loadAppEnv();
        return {
            authenticated: true,
            user: toUserDto(user),
            csrfToken: session.csrfToken,
            oauthGoogleEnabled: Boolean(
                env.GOOGLE_OAUTH_ENABLED && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET,
            ),
            paymentProviders: {
                defaultProvider: env.PAYMENT_DEFAULT_PROVIDER,
                vnpayEnabled: Boolean(
                    env.VNPAY_ENABLED && env.VNPAY_TMN_CODE && env.VNPAY_HASH_SECRET,
                ),
                mockEnabled: env.PAYMENT_MOCK_ENABLED,
            },
            checkoutConfig: await this.buildCheckoutConfig(),
        };
    }

    async logout(req: RequestWithAuth, res: Response): Promise<{ message: string }> {
        if (req.sessionUser) {
            await this.sessionService.revokeSession(
                req.sessionUser.sessionId,
                req.sessionUser.userId,
            );
            await this.auditLogs.record({
                actorUserId: req.sessionUser.userId,
                action: 'AUTH_LOGOUT',
                entityType: 'User',
                entityId: req.sessionUser.userId,
                ipAddress: req.ip,
            });
        }
        this.sessionService.clearSessionCookie(res);
        this.sessionService.ensureGuestCsrfToken(req, res);
        return { message: 'You are logged out!' };
    }

    async forgotPassword(
        dto: ForgotPasswordRequestDto,
        ipAddress?: string,
    ): Promise<{ message: string }> {
        await this.rateLimit.consumeOrThrow(`forgot:${ipAddress ?? 'unknown'}`, 6, 60);
        const env = loadAppEnv();
        const email = dto.email.trim().toLowerCase();

        const user = await this.prisma.user.findFirst({
            where: { email, isActive: true, deletedAt: null },
        });

        // Always return identical message to prevent email enumeration
        const genericMessage =
            "We have sent a reset password link to your email. If you don't see the email, check your spam folder.";

        if (!user) {
            return { message: genericMessage };
        }

        const rawToken = randomBytes(32).toString('hex');
        const tokenHash = createHash('sha256').update(rawToken).digest('hex');
        const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000);

        await this.prisma.$transaction([
            // Invalidate previous unused tokens for this user
            this.prisma.passwordResetToken.updateMany({
                where: { userId: user.id, usedAt: null },
                data: { usedAt: new Date() },
            }),
            this.prisma.passwordResetToken.create({
                data: {
                    userId: user.id,
                    tokenHash,
                    expiresAt,
                },
            }),
        ]);

        const resetLink = `${env.APP_PUBLIC_URL.replace(/\/$/, '')}/auth/reset-password?token=${rawToken}`;
        await this.notifications.sendPasswordResetEmail(user.email, resetLink);

        await this.auditLogs.record({
            actorUserId: user.id,
            action: 'AUTH_PASSWORD_RESET_REQUESTED',
            entityType: 'User',
            entityId: user.id,
            ipAddress,
        });

        return { message: genericMessage };
    }

    async verifyResetToken(rawToken: string): Promise<{ valid: boolean }> {
        if (!rawToken || rawToken.length < 16) {
            return { valid: false };
        }
        const tokenHash = createHash('sha256').update(rawToken.trim()).digest('hex');
        const row = await this.prisma.passwordResetToken.findFirst({
            where: {
                tokenHash,
                usedAt: null,
                expiresAt: { gt: new Date() },
            },
        });
        return { valid: Boolean(row) };
    }

    async resetPassword(
        dto: ResetPasswordRequestDto,
        ipAddress?: string,
    ): Promise<{ message: string }> {
        await this.rateLimit.consumeOrThrow(`reset:${ipAddress ?? 'unknown'}`, 8, 60);

        const tokenHash = createHash('sha256').update(dto.token.trim()).digest('hex');
        const tokenRow = await this.prisma.passwordResetToken.findFirst({
            where: {
                tokenHash,
                usedAt: null,
                expiresAt: { gt: new Date() },
            },
        });

        if (!tokenRow) {
            throw new BadRequestException('Invalid or expired reset password token!');
        }

        const newHash = await this.passwordHasher.hash(dto.password);

        await this.prisma.$transaction([
            this.prisma.passwordResetToken.update({
                where: { id: tokenRow.id },
                data: { usedAt: new Date() },
            }),
            this.prisma.user.update({
                where: { id: tokenRow.userId },
                data: {
                    passwordHash: newHash,
                    requiresPasswordReset: false,
                },
            }),
        ]);

        // Revoke all active sessions after password reset
        await this.sessionService.revokeAllUserSessions(tokenRow.userId);

        await this.auditLogs.record({
            actorUserId: tokenRow.userId,
            action: 'AUTH_PASSWORD_RESET_COMPLETED',
            entityType: 'User',
            entityId: tokenRow.userId,
            ipAddress,
        });

        return { message: 'You have successfully changed your password!' };
    }

    async changePassword(
        sessionUser: AuthenticatedSessionUser,
        dto: ChangePasswordRequestDto,
        ipAddress?: string,
    ): Promise<{ message: string }> {
        const user = await this.prisma.user.findUnique({
            where: { id: sessionUser.userId },
        });

        if (!user || !user.isActive || user.deletedAt) {
            throw new UnauthorizedException('Tài khoản không hợp lệ.');
        }

        const isCurrentValid = await this.passwordHasher.verify(
            user.passwordHash,
            dto.currentPassword,
        );
        if (!isCurrentValid) {
            throw new BadRequestException('Mật khẩu hiện tại không chính xác!');
        }

        const newHash = await this.passwordHasher.hash(dto.newPassword);
        await this.prisma.user.update({
            where: { id: user.id },
            data: {
                passwordHash: newHash,
                requiresPasswordReset: false,
            },
        });

        // Revoke all OTHER sessions while keeping the current session active
        await this.sessionService.revokeAllUserSessions(user.id, sessionUser.sessionId);

        await this.auditLogs.record({
            actorUserId: user.id,
            action: 'AUTH_PASSWORD_CHANGED',
            entityType: 'User',
            entityId: user.id,
            ipAddress,
        });

        return { message: 'Change password successfully!' };
    }

    buildGoogleOAuthAuthorizationUrl(res: Response): string | null {
        const env = loadAppEnv();
        if (!env.GOOGLE_OAUTH_ENABLED || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
            return null;
        }
        const state = randomBytes(24).toString('hex');
        res.cookie('webshop.oauth_state', state, {
            httpOnly: true,
            secure: env.COOKIE_SECURE,
            sameSite: 'lax',
            path: '/',
            maxAge: 10 * 60 * 1000,
        });

        const params = new URLSearchParams({
            client_id: env.GOOGLE_CLIENT_ID,
            redirect_uri: env.GOOGLE_CALLBACK_URL,
            response_type: 'code',
            scope: 'openid email profile',
            state,
            access_type: 'online',
            prompt: 'select_account',
        });
        return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
    }

    async handleGoogleOAuthCallback(
        code: string | undefined,
        state: string | undefined,
        req: Request,
        res: Response,
    ): Promise<string> {
        const env = loadAppEnv();
        const basePublic = env.APP_PUBLIC_URL.replace(/\/$/, '');
        if (!env.GOOGLE_OAUTH_ENABLED || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
            return `${basePublic}/auth/login/form?error=oauth_disabled`;
        }

        const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
        const expectedState = cookies['webshop.oauth_state'];
        res.clearCookie('webshop.oauth_state', { path: '/' });

        if (!code || !state || !expectedState || state !== expectedState) {
            return `${basePublic}/auth/login/form?error=oauth_invalid_state`;
        }

        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                code,
                client_id: env.GOOGLE_CLIENT_ID,
                client_secret: env.GOOGLE_CLIENT_SECRET,
                redirect_uri: env.GOOGLE_CALLBACK_URL,
                grant_type: 'authorization_code',
            }),
        });

        if (!tokenRes.ok) {
            return `${basePublic}/auth/login/form?error=oauth_exchange_failed`;
        }

        const tokenJson = (await tokenRes.json()) as { access_token?: string };
        if (!tokenJson.access_token) {
            return `${basePublic}/auth/login/form?error=oauth_no_token`;
        }

        const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        if (!profileRes.ok) {
            return `${basePublic}/auth/login/form?error=oauth_profile_failed`;
        }

        const profile = (await profileRes.json()) as {
            sub?: string;
            email?: string;
            name?: string;
            email_verified?: boolean;
        };

        if (!profile.email || !profile.email_verified) {
            return `${basePublic}/auth/login/form?error=oauth_unverified_email`;
        }

        const email = profile.email.trim().toLowerCase();
        let user = await this.prisma.user.findFirst({
            where: { email, deletedAt: null },
            include: { userRoles: { include: { role: true } } },
        });

        if (!user) {
            const customerRole = await this.prisma.role.findUnique({
                where: { code: RoleCodeEnum.CUSTOMER },
            });
            user = await this.prisma.user.create({
                data: {
                    username: email,
                    email,
                    fullname: profile.name || email.split('@')[0],
                    oauthProvider: 'google',
                    oauthSubject: profile.sub ?? null,
                    isActive: true,
                    requiresPasswordReset: false,
                    ...(customerRole
                        ? { userRoles: { create: [{ roleId: customerRole.id }] } }
                        : {}),
                },
                include: { userRoles: { include: { role: true } } },
            });
        } else if (!user.isActive) {
            return `${basePublic}/auth/login/form?error=account_disabled`;
        }

        const roles: RoleCode[] = extractSortedRoles(user);
        await this.sessionService.createSession(
            res,
            {
                userId: user.id,
                username: user.username,
                email: user.email,
                fullname: user.fullname,
                roles,
            },
            { ipAddress: req.ip, userAgent: req.headers['user-agent'] },
        );

        return `${basePublic}/`;
    }
}
