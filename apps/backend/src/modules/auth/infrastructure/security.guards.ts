import {
    CanActivate,
    ExecutionContext,
    ForbiddenException,
    Injectable,
    UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleCode } from '@webshop/contracts';
import {
    IS_PUBLIC_KEY,
    ROLES_KEY,
    SKIP_CSRF_KEY,
    RequestWithAuth,
} from '../../../common/decorators/auth.decorators';
import { SessionService } from './session.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class SessionAuthGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly sessionService: SessionService,
    ) {}

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const req = context.switchToHttp().getRequest<RequestWithAuth>();
        const session = await this.sessionService.resolveSessionFromRequest(req);
        if (session) {
            req.sessionUser = session;
        }

        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);

        if (isPublic) {
            return true;
        }

        if (!req.sessionUser) {
            throw new UnauthorizedException('Bạn cần đăng nhập để thực hiện thao tác này.');
        }

        return true;
    }
}

@Injectable()
export class RolesGuard implements CanActivate {
    constructor(private readonly reflector: Reflector) {}

    canActivate(context: ExecutionContext): boolean {
        const requiredRoles = this.reflector.getAllAndOverride<RoleCode[]>(ROLES_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (!requiredRoles || requiredRoles.length === 0) {
            return true;
        }

        const req = context.switchToHttp().getRequest<RequestWithAuth>();
        if (!req.sessionUser) {
            throw new UnauthorizedException('Bạn cần đăng nhập để truy cập tài nguyên này.');
        }

        const hasRole = requiredRoles.some((role) => req.sessionUser?.roles.includes(role));
        if (!hasRole) {
            throw new ForbiddenException('Bạn không có quyền thực hiện thao tác quản trị này.');
        }

        return true;
    }
}

@Injectable()
export class CsrfGuard implements CanActivate {
    constructor(
        private readonly reflector: Reflector,
        private readonly sessionService: SessionService,
    ) {}

    canActivate(context: ExecutionContext): boolean {
        const req = context.switchToHttp().getRequest<RequestWithAuth>();
        if (SAFE_METHODS.has(req.method.toUpperCase())) {
            return true;
        }

        const skipCsrf = this.reflector.getAllAndOverride<boolean>(SKIP_CSRF_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (skipCsrf) {
            return true;
        }

        const rawHeader = req.headers['x-csrf-token'];
        const headerToken = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

        if (req.sessionUser) {
            const valid = this.sessionService.verifySessionCsrf(
                req.sessionUser.csrfToken,
                headerToken,
            );
            if (!valid) {
                throw new ForbiddenException('CSRF token không hợp lệ hoặc đã hết hạn.');
            }
            return true;
        }

        const validGuest = this.sessionService.verifyGuestCsrfCookie(req, headerToken);
        if (!validGuest) {
            throw new ForbiddenException('CSRF token phiên khách không hợp lệ hoặc bị thiếu.');
        }
        return true;
    }
}
