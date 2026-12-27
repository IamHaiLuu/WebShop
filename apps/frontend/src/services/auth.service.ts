import { AuthSessionDto, UserDto } from '@webshop/contracts';
import { apiFetch, setClientCsrfToken } from '../lib/api-client';

export const authApi = {
    getSession: (cookieHeader?: string) =>
        apiFetch<AuthSessionDto>('/auth/me', {
            cache: 'no-store',
            cookieHeader,
        }),

    login: (payload: { username: string; password: string; rememberMe?: boolean }) =>
        apiFetch<AuthSessionDto>('/auth/login', {
            method: 'POST',
            body: payload,
        }),

    register: (payload: { username: string; password: string; fullname: string; email: string }) =>
        apiFetch<{ message: string; user: UserDto }>('/auth/register', {
            method: 'POST',
            body: payload,
        }),

    logout: async () => {
        const res = await apiFetch<{ message: string }>('/auth/logout', {
            method: 'POST',
        });
        setClientCsrfToken(null);
        return res;
    },

    forgotPassword: (email: string) =>
        apiFetch<{ message: string }>('/auth/forgot-password', {
            method: 'POST',
            body: { email },
        }),

    verifyResetToken: (token: string) =>
        apiFetch<{ valid: boolean }>(
            `/auth/reset-password/verify?token=${encodeURIComponent(token)}`,
            {
                cache: 'no-store',
            },
        ),

    resetPassword: (payload: { token: string; password: string }) =>
        apiFetch<{ message: string }>('/auth/reset-password', {
            method: 'POST',
            body: payload,
        }),

    changePassword: (payload: { currentPassword: string; newPassword: string }) =>
        apiFetch<{ message: string }>('/auth/change-password', {
            method: 'POST',
            body: payload,
        }),
};
