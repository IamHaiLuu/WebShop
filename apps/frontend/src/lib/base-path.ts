const rawBasePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').trim();

/**
 * Normalized application basePath (e.g. "/julie" in subpath production, "" in root local dev).
 */
export const APP_BASE_PATH =
    rawBasePath && rawBasePath !== '/'
        ? `/${rawBasePath.replace(/^\/+/, '').replace(/\/+$/, '')}`
        : '';

/**
 * Prefixes root-relative paths ("/assets/...", "/api/v1/...") with APP_BASE_PATH
 * while leaving absolute URLs, hash links, data URIs, and already-prefixed paths untouched.
 */
export function withBasePath(path: string): string {
    if (!path) return path;
    const trimmed = path.trim();
    if (
        !APP_BASE_PATH ||
        /^(https?:|mailto:|tel:|data:|blob:|#)/i.test(trimmed) ||
        trimmed === APP_BASE_PATH ||
        trimmed.startsWith(`${APP_BASE_PATH}/`) ||
        trimmed.startsWith(`${APP_BASE_PATH}?`)
    ) {
        return trimmed;
    }
    const normalized = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${APP_BASE_PATH}${normalized}`;
}

/**
 * Removes APP_BASE_PATH prefix from browser paths before handing to Next.js router.push/Link.
 */
export function stripBasePath(path: string): string {
    if (!APP_BASE_PATH || !path) return path;
    if (path === APP_BASE_PATH) return '/';
    if (path.startsWith(`${APP_BASE_PATH}/`)) {
        return path.slice(APP_BASE_PATH.length) || '/';
    }
    if (path.startsWith(`${APP_BASE_PATH}?`)) {
        return `/${path.slice(APP_BASE_PATH.length)}`;
    }
    return path;
}
