import { ApiSuccessResponse } from '@webshop/contracts';
import { ApiClientError, parseApiResponse } from './api-error';
import { APP_BASE_PATH } from './base-path';

export { ApiClientError } from './api-error';

let inMemoryCsrfToken: string | null = null;

export function setClientCsrfToken(token: string | null): void {
    inMemoryCsrfToken = token;
}

export function getClientCsrfToken(): string | null {
    return inMemoryCsrfToken;
}

function getBrowserApiBaseUrl(): string {
    return (process.env.NEXT_PUBLIC_API_BASE_URL || `${APP_BASE_PATH}/api/v1`).replace(/\/+$/, '');
}

async function ensureCsrfTokenLoaded(): Promise<string | null> {
    if (inMemoryCsrfToken || typeof window === 'undefined') {
        return inMemoryCsrfToken;
    }
    try {
        const res = await fetch(`${getBrowserApiBaseUrl()}/auth/me`, {
            method: 'GET',
            credentials: 'include',
            cache: 'no-store',
        });
        if (res.ok) {
            const json = (await res.json()) as ApiSuccessResponse<{ csrfToken?: string }>;
            if (json?.data?.csrfToken) {
                inMemoryCsrfToken = json.data.csrfToken;
            }
        }
    } catch {
        // ignore network error; caller surfaces transport failure
    }
    return inMemoryCsrfToken;
}

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
    body?: unknown;
}

/**
 * Browser HTTP client for client components & React Query hooks.
 * Always sends HttpOnly session cookies (`credentials: 'include'`) and attaches `X-CSRF-Token` on mutating calls.
 * For Server Components / SSR requests, use `serverApiFetch` from `./server-api`.
 */
export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(method);

    if (isMutating && typeof window !== 'undefined' && !inMemoryCsrfToken) {
        await ensureCsrfTokenLoaded();
    }

    const headers = new Headers(options.headers);
    const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

    if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    if (isMutating && inMemoryCsrfToken && !headers.has('X-CSRF-Token')) {
        headers.set('X-CSRF-Token', inMemoryCsrfToken);
    }

    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${getBrowserApiBaseUrl()}${normalizedPath}`;

    const response = await fetch(url, {
        ...options,
        method,
        headers,
        credentials: 'include',
        body: isFormData
            ? (options.body as FormData)
            : options.body !== undefined
              ? JSON.stringify(options.body)
              : undefined,
    });

    return parseApiResponse<T>(response, (csrfToken) => {
        inMemoryCsrfToken = csrfToken;
    });
}
