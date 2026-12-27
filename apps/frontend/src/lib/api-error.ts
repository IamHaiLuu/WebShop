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

export async function parseApiResponse<T>(
    response: Response,
    onCsrfToken?: (csrfToken: string) => void,
): Promise<T> {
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
        if (
            onCsrfToken &&
            maybeAuth &&
            typeof maybeAuth === 'object' &&
            typeof maybeAuth.csrfToken === 'string'
        ) {
            onCsrfToken(maybeAuth.csrfToken);
        }
        return wrapped.data;
    }

    return parsed as T;
}
