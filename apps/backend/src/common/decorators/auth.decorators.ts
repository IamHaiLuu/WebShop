import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import { RoleCode } from '@webshop/contracts';
import { Request } from 'express';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);

export const SKIP_CSRF_KEY = 'skipCsrf';
export const SkipCsrf = () => SetMetadata(SKIP_CSRF_KEY, true);

export const RAW_RESPONSE_KEY = 'rawResponse';
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);

export interface AuthenticatedSessionUser {
    sessionId: string;
    userId: number;
    username: string;
    email: string;
    fullname: string;
    roles: RoleCode[];
    csrfToken: string;
}

export interface RequestWithAuth extends Request {
    requestId?: string;
    sessionUser?: AuthenticatedSessionUser;
}

export const CurrentUser = createParamDecorator(
    (_data: unknown, ctx: ExecutionContext): AuthenticatedSessionUser | undefined => {
        const request = ctx.switchToHttp().getRequest<RequestWithAuth>();
        return request.sessionUser;
    },
);
