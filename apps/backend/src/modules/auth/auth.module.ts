import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PasswordHasherService } from './infrastructure/password-hasher.service';
import { SessionService } from './infrastructure/session.service';
import { RateLimitService } from './infrastructure/rate-limit.service';
import { CsrfGuard, RolesGuard, SessionAuthGuard } from './infrastructure/security.guards';
import { AuthService } from './application/services/auth.service';
import { AuthController } from './presentation/auth.controller';

@Global()
@Module({
    controllers: [AuthController],
    providers: [
        PasswordHasherService,
        SessionService,
        RateLimitService,
        AuthService,
        {
            provide: APP_GUARD,
            useClass: SessionAuthGuard,
        },
        {
            provide: APP_GUARD,
            useClass: RolesGuard,
        },
        {
            provide: APP_GUARD,
            useClass: CsrfGuard,
        },
    ],
    exports: [PasswordHasherService, SessionService, RateLimitService, AuthService],
})
export class AuthModule {}
