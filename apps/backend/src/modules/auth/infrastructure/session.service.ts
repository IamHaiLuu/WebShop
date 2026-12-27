import { Injectable } from '@nestjs/common';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { Response, Request } from 'express';
import { RoleCode } from '@webshop/contracts';
import { RedisService } from '../../../infrastructure/redis/redis.service';
import { loadAppEnv } from '../../../config/env.config';
import { AuthenticatedSessionUser } from '../../../common/decorators/auth.decorators';

export interface StoredSessionPayload extends AuthenticatedSessionUser {
    createdAt: string;
    expiresAt: string;
    rememberMe: boolean;
    ipAddress?: string;
    userAgent?: string;
}

export const GUEST_CSRF_COOKIE = 'webshop.csrf';

@Injectable()
export class SessionService {
    // Fallback ephemeral session map ONLY used when Redis is temporarily unreachable in local mode
    private readonly emergencyMemorySessions = new Map<
        string,
        { data: StoredSessionPayload; expMs: number }
    >();

    constructor(private readonly redis: RedisService) {}

    private signValue(raw: string, secret: string): string {
        const mac = createHmac('sha256', secret).update(raw).digest('hex');
        return `${raw}.${mac}`;
    }

    private verifySignedValue(signed: string | undefined, secret: string): string | null {
        if (!signed || !signed.includes('.')) return null;
        const idx = signed.lastIndexOf('.');
        const raw = signed.slice(0, idx);
        const providedMac = signed.slice(idx + 1);
        const expectedMac = createHmac('sha256', secret).update(raw).digest('hex');
        if (providedMac.length !== expectedMac.length) return null;
        const ok = timingSafeEqual(
            Buffer.from(providedMac, 'utf8'),
            Buffer.from(expectedMac, 'utf8'),
        );
        return ok ? raw : null;
    }

    async createSession(
        res: Response,
        user: {
            userId: number;
            username: string;
            email: string;
            fullname: string;
            roles: RoleCode[];
        },
        options: { rememberMe?: boolean; ipAddress?: string; userAgent?: string } = {},
    ): Promise<StoredSessionPayload> {
        const env = loadAppEnv();
        const sessionId = randomBytes(32).toString('hex');
        const csrfToken = randomBytes(32).toString('hex');
        const ttlSeconds = options.rememberMe
            ? env.SESSION_REMEMBER_TTL_SECONDS
            : env.SESSION_TTL_SECONDS;
        const now = Date.now();

        const payload: StoredSessionPayload = {
            sessionId,
            userId: user.userId,
            username: user.username,
            email: user.email,
            fullname: user.fullname,
            roles: user.roles,
            csrfToken,
            rememberMe: Boolean(options.rememberMe),
            ipAddress: options.ipAddress,
            userAgent: options.userAgent?.slice(0, 200),
            createdAt: new Date(now).toISOString(),
            expiresAt: new Date(now + ttlSeconds * 1000).toISOString(),
        };

        const sessKey = `sess:${sessionId}`;
        const userSetKey = `user_sessions:${user.userId}`;

        if (this.redis.isReady()) {
            await this.redis.setJson(sessKey, payload, ttlSeconds);
            await this.redis.sadd(userSetKey, sessionId, env.SESSION_REMEMBER_TTL_SECONDS);
        } else {
            this.emergencyMemorySessions.set(sessionId, {
                data: payload,
                expMs: now + ttlSeconds * 1000,
            });
        }

        const signedSid = this.signValue(sessionId, env.SESSION_SECRET);
        res.cookie(env.SESSION_COOKIE_NAME, signedSid, {
            httpOnly: true,
            secure: env.COOKIE_SECURE,
            sameSite: 'lax',
            path: '/',
            maxAge: ttlSeconds * 1000,
        });

        return payload;
    }

    async resolveSessionFromRequest(req: Request): Promise<StoredSessionPayload | null> {
        const env = loadAppEnv();
        const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
        const rawCookie = cookies[env.SESSION_COOKIE_NAME];
        const sessionId = this.verifySignedValue(rawCookie, env.SESSION_SECRET);
        if (!sessionId) {
            return null;
        }

        const fromRedis = await this.redis.getJson<StoredSessionPayload>(`sess:${sessionId}`);
        if (fromRedis) {
            return fromRedis;
        }

        const mem = this.emergencyMemorySessions.get(sessionId);
        if (mem) {
            if (mem.expMs > Date.now()) {
                return mem.data;
            }
            this.emergencyMemorySessions.delete(sessionId);
        }
        return null;
    }

    async revokeSession(sessionId: string, userId?: number): Promise<void> {
        await this.redis.del(`sess:${sessionId}`);
        if (userId) {
            await this.redis.srem(`user_sessions:${userId}`, sessionId);
        }
        this.emergencyMemorySessions.delete(sessionId);
    }

    async revokeAllUserSessions(userId: number, exceptSessionId?: string): Promise<void> {
        const sessionIds = await this.redis.smembers(`user_sessions:${userId}`);
        for (const sid of sessionIds) {
            if (exceptSessionId && sid === exceptSessionId) {
                continue;
            }
            await this.redis.del(`sess:${sid}`);
            await this.redis.srem(`user_sessions:${userId}`, sid);
        }
        for (const [sid, entry] of this.emergencyMemorySessions.entries()) {
            if (entry.data.userId === userId && sid !== exceptSessionId) {
                this.emergencyMemorySessions.delete(sid);
            }
        }
    }

    clearSessionCookie(res: Response): void {
        const env = loadAppEnv();
        res.clearCookie(env.SESSION_COOKIE_NAME, {
            httpOnly: true,
            secure: env.COOKIE_SECURE,
            sameSite: 'lax',
            path: '/',
        });
    }

    ensureGuestCsrfToken(req: Request, res: Response): string {
        const env = loadAppEnv();
        const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
        const existing = this.verifySignedValue(cookies[GUEST_CSRF_COOKIE], env.CSRF_SECRET);
        if (existing) {
            return existing;
        }
        const token = randomBytes(32).toString('hex');
        const signed = this.signValue(token, env.CSRF_SECRET);
        res.cookie(GUEST_CSRF_COOKIE, signed, {
            httpOnly: true,
            secure: env.COOKIE_SECURE,
            sameSite: 'lax',
            path: '/',
            maxAge: 24 * 3600 * 1000,
        });
        return token;
    }

    verifyGuestCsrfCookie(req: Request, headerToken: string | undefined): boolean {
        if (!headerToken) return false;
        const env = loadAppEnv();
        const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
        const cookieToken = this.verifySignedValue(cookies[GUEST_CSRF_COOKIE], env.CSRF_SECRET);
        if (!cookieToken || cookieToken.length !== headerToken.length) {
            return false;
        }
        return timingSafeEqual(Buffer.from(cookieToken, 'utf8'), Buffer.from(headerToken, 'utf8'));
    }

    verifySessionCsrf(expectedToken: string, headerToken: string | undefined): boolean {
        if (!headerToken || expectedToken.length !== headerToken.length) {
            return false;
        }
        return timingSafeEqual(
            Buffer.from(expectedToken, 'utf8'),
            Buffer.from(headerToken, 'utf8'),
        );
    }
}
