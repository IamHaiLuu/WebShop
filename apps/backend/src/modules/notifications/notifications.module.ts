import { Body, Controller, Global, Injectable, Logger, Module, Post, Req } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import * as nodemailer from 'nodemailer';
import { loadAppEnv } from '../../config/env.config';
import { Public, type RequestWithAuth } from '../../common/decorators/auth.decorators';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.module';

export class ContactMessageDto {
    @IsString()
    @MinLength(1)
    @MaxLength(100)
    name: string;

    @IsEmail()
    @MaxLength(150)
    email: string;

    @IsOptional()
    @IsString()
    @MaxLength(30)
    phone?: string;

    @IsString()
    @MinLength(3)
    @MaxLength(5000)
    message: string;
}

export class NewsletterSubscribeDto {
    @IsEmail({}, { message: 'Vui lòng nhập địa chỉ email hợp lệ.' })
    @MaxLength(150)
    email: string;
}

@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);
    private transporter: nodemailer.Transporter | null = null;

    constructor(
        private readonly prisma: PrismaService,
        private readonly auditLogs: AuditLogsService,
    ) {
        const env = loadAppEnv();
        if (env.SMTP_ENABLED && env.SMTP_USER && env.SMTP_PASSWORD) {
            this.transporter = nodemailer.createTransport({
                host: env.SMTP_HOST,
                port: env.SMTP_PORT,
                secure: env.SMTP_SECURE,
                auth: {
                    user: env.SMTP_USER,
                    pass: env.SMTP_PASSWORD,
                },
            });
        }
    }

    async sendPasswordResetEmail(
        email: string,
        resetLink: string,
    ): Promise<{ deliveryMode: 'smtp' | 'console' }> {
        const env = loadAppEnv();
        const subject = 'Request to reset your password - Julie Store';
        const html = `
      <div style="font-family:Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;text-align:center">
        <div style="font-size:28px;padding:16px"><b>Password reset</b></div>
        <div style="background-color:#f0f8ff;font-size:16px;padding:24px 36px;border-radius:6px">
          <p><b>Someone requested that the password be reset for the following account.</b></p>
          <p>To reset your password, visit the following address (valid for ${env.PASSWORD_RESET_TTL_MINUTES} minutes):</p>
          <p style="margin:24px 0">
            <a href="${resetLink}" style="background-color:#f76b6a;color:#fff;padding:12px 20px;text-decoration:none;border-radius:3px;font-weight:bold">
              Reset your password
            </a>
          </p>
          <p>Account email: ${email}</p>
          <p>If this was a mistake, just ignore this email and nothing will happen.</p>
        </div>
        <div style="font-size:13px;padding:20px;color:#666">Copyright © 2025 <b>Julie</b>. All Rights Reserved.</div>
      </div>
    `;

        if (this.transporter) {
            await this.transporter.sendMail({
                from: env.SMTP_FROM,
                to: email,
                subject,
                html,
            });
            this.logger.log(`Sent password reset email via SMTP to ${email}`);
            return { deliveryMode: 'smtp' };
        }

        // ConsoleMailAdapter for local self-hosted mode without SMTP credentials
        this.logger.log(
            `[ConsoleMailAdapter] Password reset requested for ${email} (SMTP_ENABLED=false).`,
        );
        if (env.NODE_ENV !== 'production') {
            this.logger.debug(`[Dev-Only Reset URL] ${resetLink}`);
        }
        return { deliveryMode: 'console' };
    }

    async submitContactInquiry(
        dto: ContactMessageDto,
        ipAddress?: string,
    ): Promise<{ id: string; message: string }> {
        // Persist the COMPLETE contact message directly to PostgreSQL FIRST.
        // Never catch/swallow database errors here: if persistence fails, the API must fail honestly.
        const saved = await this.prisma.contactMessage.create({
            data: {
                name: dto.name.trim(),
                email: dto.email.trim().toLowerCase(),
                phone: dto.phone?.trim() ?? '',
                message: dto.message.trim(),
                ipAddress: ipAddress ?? null,
            },
        });

        await this.auditLogs.record({
            action: 'CONTACT_FORM_SUBMITTED',
            entityType: 'ContactMessage',
            entityId: saved.id,
            metadata: {
                name: saved.name,
                email: saved.email,
                phone: saved.phone ?? '',
                messageLength: saved.message.length,
            },
            ipAddress,
        });

        return {
            id: saved.id,
            message: 'Cảm ơn bạn đã liên hệ! Tin nhắn của bạn đã được ghi nhận thành công.',
        };
    }

    async subscribeNewsletter(
        dto: NewsletterSubscribeDto,
        ipAddress?: string,
    ): Promise<{ id: string; email: string; alreadySubscribed: boolean; message: string }> {
        const normalizedEmail = dto.email.trim().toLowerCase();
        const existing = await this.prisma.newsletterSubscriber.findUnique({
            where: { email: normalizedEmail },
        });

        const saved = await this.prisma.newsletterSubscriber.upsert({
            where: { email: normalizedEmail },
            update: {
                isActive: true,
                ...(ipAddress ? { ipAddress } : {}),
            },
            create: {
                email: normalizedEmail,
                isActive: true,
                ipAddress: ipAddress ?? null,
            },
        });

        await this.auditLogs.record({
            action: 'NEWSLETTER_SUBSCRIBED',
            entityType: 'NewsletterSubscriber',
            entityId: saved.id,
            metadata: {
                email: saved.email,
                alreadySubscribed: Boolean(existing?.isActive),
            },
            ipAddress,
        });

        return {
            id: saved.id,
            email: saved.email,
            alreadySubscribed: Boolean(existing?.isActive),
            message: existing?.isActive
                ? 'Email này đã được đăng ký nhận bản tin trước đó.'
                : 'Đăng ký nhận bản tin thành công!',
        };
    }
}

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
}

@Global()
@Module({
    controllers: [NotificationsController],
    providers: [NotificationsService],
    exports: [NotificationsService],
})
export class NotificationsModule {}
