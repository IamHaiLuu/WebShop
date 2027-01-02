import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { loadAppEnv } from './config/env.config';

async function bootstrap(): Promise<void> {
    const logger = new Logger('Bootstrap');
    const app = await NestFactory.create<NestExpressApplication>(AppModule);
    const env = loadAppEnv();

    // Trust single reverse proxy hop (Nginx on internal Docker network) for accurate req.ip
    app.set('trust proxy', 1);

    app.use(
        helmet({
            // Allow cross-origin image rendering within same-site dev ports when needed
            crossOriginResourcePolicy: { policy: 'same-site' },
        }),
    );
    app.use(cookieParser());

    let publicOrigin: string | null = null;
    try {
        publicOrigin = new URL(env.APP_PUBLIC_URL).origin;
    } catch {
        publicOrigin = null;
    }

    const allowedOrigins = Array.from(
        new Set(
            [
                publicOrigin,
                env.APP_PUBLIC_URL.replace(/\/$/, ''),
                'http://localhost:8080',
                'http://127.0.0.1:8080',
                ...(env.NODE_ENV !== 'production'
                    ? ['http://localhost:3000', 'http://127.0.0.1:3000']
                    : []),
            ].filter((v): v is string => Boolean(v)),
        ),
    );

    app.enableCors({
        origin: allowedOrigins,
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: [
            'Content-Type',
            'Authorization',
            'X-CSRF-Token',
            'X-Request-Id',
            'Idempotency-Key',
            'X-Idempotency-Key',
        ],
    });

    app.setGlobalPrefix('api/v1');

    app.useGlobalPipes(
        new ValidationPipe({
            whitelist: true,
            forbidNonWhitelisted: true,
            transform: true,
            transformOptions: { enableImplicitConversion: false },
        }),
    );

    if (env.NODE_ENV !== 'production') {
        const swaggerConfig = new DocumentBuilder()
            .setTitle('Julie WebShop 2.0 API')
            .setDescription('Self-hosted E-commerce RESTful API (/api/v1)')
            .setVersion('2.0.0')
            .addCookieAuth(env.SESSION_COOKIE_NAME)
            .build();
        const document = SwaggerModule.createDocument(app, swaggerConfig);
        SwaggerModule.setup('api/docs', app, document);
    }

    await app.listen(env.BACKEND_PORT, '0.0.0.0');
    logger.log(`WebShop 2.0 Backend listening on port ${env.BACKEND_PORT} (/api/v1)`);
}

void bootstrap();
