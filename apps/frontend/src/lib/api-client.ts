import { ApiErrorResponse, ApiSuccessResponse } from '@webshop/contracts';

export class ApiClientError extends Error {
    readonly statusCode: number;
    readonly errorCode: string;

    constructor(message: string, statusCode: number, errorCode = 'ApiError') {
        super(message);
        this.name = 'ApiClientError';
        this.statusCode = statusCode;
        this.errorCode = errorCode;
    }
}

let inMemoryCsrfToken: string | null = null;

export function setClientCsrfToken(token: string | null): void {
    inMemoryCsrfToken = token;
}

export function getClientCsrfToken(): string | null {
    return inMemoryCsrfToken;
}

function getBaseApiUrl(): string {
    if (typeof window === 'undefined') {
        return (
            process.env.INTERNAL_API_URL ||
            `http://127.0.0.1:${process.env.BACKEND_PORT || '4000'}/api/v1`
        );
    }
    return process.env.NEXT_PUBLIC_API_BASE_URL || '/api/v1';
}

async function ensureCsrfTokenLoaded(): Promise<string | null> {
    if (inMemoryCsrfToken || typeof window === 'undefined') {
        return inMemoryCsrfToken;
    }
    try {
        const res = await fetch(`${getBaseApiUrl()}/auth/me`, {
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
        // ignore network error; caller will surface it
    }
    return inMemoryCsrfToken;
}

export interface ApiFetchOptions extends Omit<RequestInit, 'body'> {
    body?: unknown;
    cookieHeader?: string;
}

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

    if (options.cookieHeader && typeof window === 'undefined') {
        headers.set('Cookie', options.cookieHeader);
    }

    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${getBaseApiUrl()}${normalizedPath}`;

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

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
        try {
            parsed = JSON.parse(text);
        } catch {
            parsed = null;
        }
    }

    if (!response.ok) {
        const errPayload = parsed as Partial<ApiErrorResponse> | null;
        const rawMsg = errPayload?.message;
        const msg = Array.isArray(rawMsg)
            ? rawMsg.join(', ')
            : typeof rawMsg === 'string'
              ? rawMsg
              : `Yêu cầu thất bại (HTTP ${response.status})`;
        throw new ApiClientError(msg, response.status, errPayload?.error || 'HttpError');
    }

    if (parsed && typeof parsed === 'object' && 'success' in (parsed as Record<string, unknown>)) {
        const wrapped = parsed as ApiSuccessResponse<T>;
        const maybeAuth = wrapped.data as unknown as { csrfToken?: string } | null;
        if (maybeAuth && typeof maybeAuth === 'object' && typeof maybeAuth.csrfToken === 'string') {
            inMemoryCsrfToken = maybeAuth.csrfToken;
        }
        return wrapped.data;
    }

    return parsed as T;
}
