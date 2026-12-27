import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { PaymentProviderCode } from '@webshop/contracts';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseTransformInterceptor } from '../src/common/interceptors/response-transform.interceptor';
import { PrismaService } from '../src/infrastructure/prisma/prisma.service';
import { AuditLogsService } from '../src/modules/audit-logs/audit-logs.module';
import {
    NotificationsController,
    NotificationsService,
} from '../src/modules/notifications/notifications.module';
import { AppEnvConfig, validatePublicDeploymentSecurity } from '../src/config/env.config';
import { resolveSeedPlan } from '../prisma/seed';

describe('Contact & Newsletter Persistence + Public Deployment Security Guardrails', () => {
    let app: INestApplication;
    const contactCreateMock = jest.fn();
    const newsletterFindUniqueMock = jest.fn();
    const newsletterUpsertMock = jest.fn();
    const auditRecordMock = jest.fn().mockResolvedValue(undefined);

    beforeEach(async () => {
        process.env.NODE_ENV = 'test';
        contactCreateMock.mockReset();
        newsletterFindUniqueMock.mockReset();
        newsletterUpsertMock.mockReset();
        auditRecordMock.mockClear();

        const moduleRef = await Test.createTestingModule({
            controllers: [NotificationsController],
            providers: [
                NotificationsService,
                {
                    provide: PrismaService,
                    useValue: {
                        contactMessage: {
                            create: contactCreateMock,
                        },
                        newsletterSubscriber: {
                            findUnique: newsletterFindUniqueMock,
                            upsert: newsletterUpsertMock,
                        },
                    },
                },
                {
                    provide: AuditLogsService,
                    useValue: {
                        record: auditRecordMock,
                    },
                },
                {
                    provide: APP_FILTER,
                    useClass: AllExceptionsFilter,
                },
                {
                    provide: APP_INTERCEPTOR,
                    useClass: ResponseTransformInterceptor,
                },
            ],
        }).compile();

        app = moduleRef.createNestApplication();
        app.setGlobalPrefix('api/v1');
        app.useGlobalPipes(
            new ValidationPipe({
                whitelist: true,
                forbidNonWhitelisted: true,
                transform: true,
            }),
        );
        await app.init();
    });

    afterEach(async () => {
        if (app) {
            await app.close();
        }
    });

    it('persists the FULL >120-character contact message without truncation', async () => {
        const longMessage =
            'Xin chào Julie Store! Tôi muốn đặt mua số lượng lớn đồng hồ đeo tay và túi xách du lịch cho sự kiện cuối năm của công ty. ' +
            'Vui lòng gửi báo giá chi tiết, chính sách bảo hành chính hãng 24 tháng, thời gian giao hàng dự kiến tới Quận Hà Đông và xuất hóa đơn VAT đầy đủ. ' +
            'Mã yêu cầu đối chiếu toàn vẹn: FULL-CONTACT-MSG-END-MARKER-998877.';

        expect(longMessage.length).toBeGreaterThan(280);

        contactCreateMock.mockImplementation(async ({ data }) => ({
            id: 'cm-uuid-001',
            ...data,
            createdAt: new Date(),
        }));

        const res = await request(app.getHttpServer())
            .post('/api/v1/notifications/contact')
            .send({
                name: 'Trần Minh Quân',
                email: 'Quan.Tran@Example.com',
                phone: '0912345678',
                message: longMessage,
            })
            .expect(201);

        expect(res.body.success).toBe(true);
        expect(res.body.data.id).toBe('cm-uuid-001');
        expect(contactCreateMock).toHaveBeenCalledTimes(1);

        const savedPayload = contactCreateMock.mock.calls[0][0].data;
        expect(savedPayload.email).toBe('quan.tran@example.com');
        expect(savedPayload.message).toBe(longMessage);
        expect(savedPayload.message.endsWith('FULL-CONTACT-MSG-END-MARKER-998877.')).toBe(true);
    });

    it('returns HTTP 500 and NEVER reports fake success when database write fails on contact submission', async () => {
        contactCreateMock.mockRejectedValue(
            new Error('FATAL: terminating connection due to administrator command'),
        );

        const res = await request(app.getHttpServer())
            .post('/api/v1/notifications/contact')
            .send({
                name: 'Lê Hoàng',
                email: 'hoang@example.com',
                phone: '0987654321',
                message: 'Kiểm tra phản hồi trung thực khi cơ sở dữ liệu gặp sự cố ghi.',
            })
            .expect(500);

        expect(res.body.success).toBe(false);
        expect(res.body.statusCode).toBe(500);
        expect(auditRecordMock).not.toHaveBeenCalled();
    });

    it('persists footer newsletter subscription to database and fails honestly on DB error', async () => {
        newsletterFindUniqueMock.mockResolvedValueOnce(null);
        newsletterUpsertMock.mockResolvedValueOnce({
            id: 'ns-uuid-001',
            email: 'reader@example.com',
            isActive: true,
        });

        const okRes = await request(app.getHttpServer())
            .post('/api/v1/notifications/newsletter')
            .send({ email: 'Reader@Example.com' })
            .expect(201);

        expect(okRes.body.success).toBe(true);
        expect(okRes.body.data.email).toBe('reader@example.com');
        expect(okRes.body.data.alreadySubscribed).toBe(false);
        expect(newsletterUpsertMock).toHaveBeenCalledTimes(1);

        // Simulate DB outage on newsletter write
        newsletterFindUniqueMock.mockResolvedValueOnce(null);
        newsletterUpsertMock.mockRejectedValueOnce(new Error('DB write error'));

        const errRes = await request(app.getHttpServer())
            .post('/api/v1/notifications/newsletter')
            .send({ email: 'fail@example.com' })
            .expect(500);

        expect(errRes.body.success).toBe(false);
    });

    it('enforces public deployment security before opening Cloudflare Tunnel', () => {
        const basePublicCfg = {
            NODE_ENV: 'production',
            APP_PUBLIC_URL: 'https://shop.juliestore.vn',
            COOKIE_SECURE: true,
            PAYMENT_MOCK_ENABLED: false,
            PAYMENT_DEFAULT_PROVIDER: PaymentProviderCode.VNPAY,
            SESSION_SECRET: 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90',
            CSRF_SECRET: 'f0e1d2c3b4a5968778695a4b3c2d1e0ff0e1d2c3b4a5968778695a4b3c2d1e0f',
        } as AppEnvConfig;

        expect(() => validatePublicDeploymentSecurity(basePublicCfg)).not.toThrow();

        // Block NODE_ENV=development on public hostname
        expect(() =>
            validatePublicDeploymentSecurity({
                ...basePublicCfg,
                NODE_ENV: 'development',
            }),
        ).toThrow(/NODE_ENV=production/);

        // Block COOKIE_SECURE=false on public HTTPS
        expect(() =>
            validatePublicDeploymentSecurity({
                ...basePublicCfg,
                COOKIE_SECURE: false,
            }),
        ).toThrow(/COOKIE_SECURE=true/);

        // Block PAYMENT_MOCK_ENABLED=true on public hostname
        expect(() =>
            validatePublicDeploymentSecurity({
                ...basePublicCfg,
                PAYMENT_MOCK_ENABLED: true,
            }),
        ).toThrow(/PAYMENT_MOCK_ENABLED=false/);

        // Block placeholder secrets on public hostname
        expect(() =>
            validatePublicDeploymentSecurity({
                ...basePublicCfg,
                SESSION_SECRET: 'CHANGE_ME_64_CHAR_RANDOM_SESSION_SECRET_PLACEHOLDER_0123456789',
            }),
        ).toThrow(/SESSION_SECRET/);
    });

    it('blocks fixed demo passwords in production seed and requires dedicated admin credentials', () => {
        const prodDefault = resolveSeedPlan({ NODE_ENV: 'production' }, []);
        expect(prodDefault.mode).toBe('production-safe');
        expect(prodDefault.seedDemoCatalogAndUsers).toBe(false);
        expect(prodDefault.customAdmin).toBeNull();

        // Rejects fixed demo password Admin@123456
        expect(() =>
            resolveSeedPlan(
                {
                    NODE_ENV: 'production',
                    SEED_ADMIN_USERNAME: 'julie_owner',
                    SEED_ADMIN_EMAIL: 'owner@juliestore.vn',
                    SEED_ADMIN_PASSWORD: 'Admin@123456',
                },
                [],
            ),
        ).toThrow(/SEED_ADMIN_PASSWORD/);

        // Accepts unique strong >=12-char admin credentials
        const validProd = resolveSeedPlan(
            {
                NODE_ENV: 'production',
                SEED_ADMIN_USERNAME: 'julie_owner',
                SEED_ADMIN_EMAIL: 'owner@juliestore.vn',
                SEED_ADMIN_PASSWORD: 'StrongUnique#Admin2026!',
                SEED_ADMIN_FULLNAME: 'Julie Owner',
            },
            [],
        );
        expect(validProd.mode).toBe('production-safe');
        expect(validProd.seedDemoCatalogAndUsers).toBe(false);
        expect(validProd.customAdmin?.username).toBe('julie_owner');
    });
});
