import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { Prisma } from '@prisma/client';
import {
    AdminContactMessageDto,
    AdminNewsletterSubscriberDto,
    ContactTicketStatus,
    PaginatedData,
} from '@webshop/contracts';
import { loadAppEnv } from '../../../../config/env.config';
import { type AuthenticatedSessionUser } from '../../../../common/decorators/auth.decorators';
import { PrismaService } from '../../../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../../../infrastructure/redis/redis.service';
import { AuditLogsService } from '../../../audit-logs/audit-logs.module';
import {
    ContactMessageDto,
    NewsletterSubscribeDto,
    UpdateContactTicketDto,
} from '../dto/notifications.dto';

@Injectable()
export class NotificationsService {
    private readonly logger = new Logger(NotificationsService.name);
    private transporter: nodemailer.Transporter | null = null;

    constructor(
        private readonly prisma: PrismaService,
        private readonly auditLogs: AuditLogsService,
        @Optional() private readonly redis?: RedisService,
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
        const saved = await this.prisma.contactMessage.create({
            data: {
                name: dto.name.trim(),
                email: dto.email.trim().toLowerCase(),
                phone: dto.phone?.trim() ?? '',
                message: dto.message.trim(),
                ipAddress: ipAddress ?? null,
            },
        });

        await this.redis?.invalidateByPrefix('cache:dashboard:');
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

        await this.redis?.invalidateByPrefix('cache:dashboard:');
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

    async listContactMessages(params: {
        page?: number;
        limit?: number;
        search?: string;
        status?: 'all' | ContactTicketStatus;
    }): Promise<PaginatedData<AdminContactMessageDto>> {
        const page = Math.max(1, Number.isFinite(params.page) ? Number(params.page) : 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.isFinite(params.limit) ? Number(params.limit) : 15),
        );
        const skip = (page - 1) * limit;
        const rawSearch = params.search?.trim() || undefined;
        const status = params.status ?? 'all';

        const where: Prisma.ContactMessageWhereInput = {
            ...(status !== 'all' ? { status } : {}),
            ...(rawSearch
                ? {
                      OR: [
                          { name: { contains: rawSearch, mode: 'insensitive' } },
                          { email: { contains: rawSearch, mode: 'insensitive' } },
                          { phone: { contains: rawSearch, mode: 'insensitive' } },
                          { message: { contains: rawSearch, mode: 'insensitive' } },
                          { staffNote: { contains: rawSearch, mode: 'insensitive' } },
                      ],
                  }
                : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.contactMessage.count({ where }),
            this.prisma.contactMessage.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
            }),
        ]);

        return {
            items: rows.map((r) => ({
                id: r.id,
                name: r.name,
                email: r.email,
                phone: r.phone,
                message: r.message,
                status: (r.status as ContactTicketStatus) ?? ContactTicketStatus.NEW,
                staffNote: r.staffNote ?? null,
                handledByUserId: r.handledByUserId ?? null,
                handledAt: r.handledAt ? r.handledAt.toISOString() : null,
                ipAddress: r.ipAddress,
                createdAt: r.createdAt.toISOString(),
            })),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }

    async updateContactTicket(
        id: string,
        dto: UpdateContactTicketDto,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<AdminContactMessageDto> {
        const existing = await this.prisma.contactMessage.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy yêu cầu liên hệ.');
        }

        const updated = await this.prisma.contactMessage.update({
            where: { id },
            data: {
                status: dto.status,
                ...(dto.staffNote !== undefined
                    ? { staffNote: dto.staffNote?.trim() || null }
                    : {}),
                handledByUserId: actor.userId,
                handledAt: new Date(),
            },
        });

        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'CONTACT_TICKET_UPDATED',
            entityType: 'ContactMessage',
            entityId: id,
            metadata: {
                email: updated.email,
                beforeStatus: existing.status,
                afterStatus: updated.status,
                hasStaffNote: Boolean(updated.staffNote),
            },
            ipAddress,
        });

        return {
            id: updated.id,
            name: updated.name,
            email: updated.email,
            phone: updated.phone,
            message: updated.message,
            status: updated.status as ContactTicketStatus,
            staffNote: updated.staffNote ?? null,
            handledByUserId: updated.handledByUserId ?? null,
            handledAt: updated.handledAt ? updated.handledAt.toISOString() : null,
            ipAddress: updated.ipAddress,
            createdAt: updated.createdAt.toISOString(),
        };
    }

    async deleteContactMessage(
        id: string,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<{ deleted: true }> {
        const existing = await this.prisma.contactMessage.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy tin nhắn liên hệ.');
        }

        await this.prisma.contactMessage.delete({ where: { id } });
        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_CONTACT_DELETED',
            entityType: 'ContactMessage',
            entityId: id,
            metadata: { email: existing.email, name: existing.name },
            ipAddress,
        });

        return { deleted: true };
    }

    async listNewsletterSubscribers(params: {
        page?: number;
        limit?: number;
        search?: string;
        status?: 'all' | 'active' | 'inactive';
    }): Promise<PaginatedData<AdminNewsletterSubscriberDto>> {
        const page = Math.max(1, Number.isFinite(params.page) ? Number(params.page) : 1);
        const limit = Math.min(
            100,
            Math.max(1, Number.isFinite(params.limit) ? Number(params.limit) : 20),
        );
        const skip = (page - 1) * limit;
        const rawSearch = params.search?.trim() || undefined;
        const status = params.status ?? 'all';

        const where: Prisma.NewsletterSubscriberWhereInput = {
            ...(status === 'active' ? { isActive: true } : {}),
            ...(status === 'inactive' ? { isActive: false } : {}),
            ...(rawSearch ? { email: { contains: rawSearch, mode: 'insensitive' } } : {}),
        };

        const [totalItems, rows] = await Promise.all([
            this.prisma.newsletterSubscriber.count({ where }),
            this.prisma.newsletterSubscriber.findMany({
                where,
                skip,
                take: limit,
                orderBy: { createdAt: 'desc' },
            }),
        ]);

        return {
            items: rows.map((r) => ({
                id: r.id,
                email: r.email,
                isActive: r.isActive,
                ipAddress: r.ipAddress,
                createdAt: r.createdAt.toISOString(),
                updatedAt: r.updatedAt.toISOString(),
            })),
            page,
            limit,
            totalItems,
            totalPages: Math.max(1, Math.ceil(totalItems / limit)),
        };
    }

    async updateSubscriberStatus(
        id: string,
        isActive: boolean,
        actor: AuthenticatedSessionUser,
        ipAddress?: string,
    ): Promise<AdminNewsletterSubscriberDto> {
        const existing = await this.prisma.newsletterSubscriber.findUnique({ where: { id } });
        if (!existing) {
            throw new NotFoundException('Không tìm thấy email đăng ký bản tin.');
        }

        const updated = await this.prisma.newsletterSubscriber.update({
            where: { id },
            data: { isActive },
        });
        await this.redis?.invalidateByPrefix('cache:dashboard:');
        await this.auditLogs.record({
            actorUserId: actor.userId,
            action: 'ADMIN_SUBSCRIBER_UPDATED',
            entityType: 'NewsletterSubscriber',
            entityId: id,
            metadata: { email: updated.email, before: existing.isActive, after: updated.isActive },
            ipAddress,
        });

        return {
            id: updated.id,
            email: updated.email,
            isActive: updated.isActive,
            ipAddress: updated.ipAddress,
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
        };
    }

    async listMyContactMessages(
        userId: number,
        fallbackEmail: string,
    ): Promise<AdminContactMessageDto[]> {
        const user = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { email: true },
        });
        const normalized = (user?.email || fallbackEmail || '').trim().toLowerCase();
        if (!normalized) {
            return [];
        }
        const rows = await this.prisma.contactMessage.findMany({
            where: { email: { equals: normalized, mode: 'insensitive' } },
            orderBy: { createdAt: 'desc' },
            take: 25,
        });
        return rows.map((r) => ({
            id: r.id,
            name: r.name,
            email: r.email,
            phone: r.phone,
            message: r.message,
            status: (r.status as ContactTicketStatus) ?? ContactTicketStatus.NEW,
            staffNote: r.staffNote ?? null,
            handledByUserId: r.handledByUserId ?? null,
            handledAt: r.handledAt ? r.handledAt.toISOString() : null,
            ipAddress: null,
            createdAt: r.createdAt.toISOString(),
        }));
    }
}
