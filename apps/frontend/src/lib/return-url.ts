import { stripBasePath } from './base-path';

const BLOCKED_RETURN_PREFIXES = ['/auth/login', '/auth/logout', '/auth/register'];

/**
 * Validates that a returnUrl is a safe relative internal path (prevents open redirects)
 * and strips any configured APP_BASE_PATH so Next.js router.push does not double-prefix.
 */
export function sanitizeReturnUrl(raw?: string | null, fallback = '/'): string {
    if (!raw) return fallback;
    const trimmed = stripBasePath(raw.trim());
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
        return fallback;
    }
    if (BLOCKED_RETURN_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) {
        return fallback;
    }
    return trimmed;
}

/**
 * Builds /auth/login/form?returnUrl=<current or target path without basePath>.
 */
export function buildLoginUrlWithReturn(targetPath?: string): string {
    const raw =
        targetPath ??
        (typeof window !== 'undefined'
            ? `${window.location.pathname}${window.location.search}`
            : '/');
    const safe = sanitizeReturnUrl(raw, '/');
    if (safe === '/') {
        return '/auth/login/form';
    }
    return `/auth/login/form?returnUrl=${encodeURIComponent(safe)}`;
}
