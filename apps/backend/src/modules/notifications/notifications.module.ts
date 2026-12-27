import { Body, Controller, Global, Injectable, Logger, Module, Post } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import * as nodemailer from 'nodemailer';
import { loadAppEnv } from '../../config/env.config';
import { Public } from '../../common/decorators/auth.decorators';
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
    @MaxLength(2000)
    message: string;
}

@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);
    private transporter: nodemailer.Transporter | null = null;

    constructor(private readonly auditLogs: AuditLogsService) {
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
    ): Promise<{ message: string }> {
        await this.auditLogs.record({
            action: 'CONTACT_FORM_SUBMITTED',
            entityType: 'ContactInquiry',
            metadata: {
                name: dto.name,
                email: dto.email,
                phone: dto.phone ?? '',
                messagePreview: dto.message.slice(0, 120),
            },
            ipAddress,
        });
        return {
            message: 'Cảm ơn bạn đã liên hệ! Tin nhắn của bạn đã được ghi nhận thành công.',
        };
    }
}

@ApiTags('Notifications')
@Controller('notifications')
export class NotificationsController {
    constructor(private readonly notificationsService: NotificationsService) {}

    @Public()
    @Post('contact')
    @ApiOperation({ summary: 'Submit storefront contact form' })
    async submitContact(@Body() dto: ContactMessageDto) {
        return this.notificationsService.submitContactInquiry(dto);
    }
}

@Global()
@Module({
    controllers: [NotificationsController],
    providers: [NotificationsService],
    exports: [NotificationsService],
})
export class NotificationsModule {}
