import { parseApiResponse } from './api-error';

export { ApiClientError } from './api-error';

function getInternalServerApiBaseUrl(): string {
    return (
        process.env.INTERNAL_API_URL ||
        `http://127.0.0.1:${process.env.BACKEND_PORT || '4000'}/api/v1`
    );
}

export interface ServerApiFetchOptions extends Omit<RequestInit, 'body'> {
    body?: unknown;
    cookieHeader?: string;
}

/**
 * Server-side HTTP client strictly for Next.js Server Components / Route Handlers.
 * Resolves the internal Docker/localhost backend address and forwards explicit `Cookie` headers when needed.
 */
export async function serverApiFetch<T>(
    path: string,
    options: ServerApiFetchOptions = {},
): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers);

    if (options.body !== undefined && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
    }

    if (options.cookieHeader) {
        headers.set('Cookie', options.cookieHeader);
    }

    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${getInternalServerApiBaseUrl()}${normalizedPath}`;

    const response = await fetch(url, {
        cache: 'no-store',
        ...options,
        method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    return parseApiResponse<T>(response);
}
