'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QUERY_KEYS } from '../../hooks/query-keys';
import { authApi } from '../../services/auth.service';

export function useAuthSession() {
    return useQuery({
        queryKey: QUERY_KEYS.session,
        queryFn: () => authApi.getSession(),
        staleTime: 30_000,
    });
}

export function useAuthMutations() {
    const queryClient = useQueryClient();

    const loginMutation = useMutation({
        mutationFn: (payload: { username: string; password: string; rememberMe?: boolean }) =>
            authApi.login(payload),
        onSuccess: async (authState) => {
            queryClient.setQueryData(QUERY_KEYS.session, authState);
            await Promise.all([
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.cart }),
                queryClient.invalidateQueries({ queryKey: QUERY_KEYS.wishlist }),
            ]);
        },
    });

    const registerMutation = useMutation({
        mutationFn: (payload: {
            username: string;
            password: string;
            fullname: string;
            email: string;
        }) => authApi.register(payload),
    });

    const logoutMutation = useMutation({
        mutationFn: () => authApi.logout(),
        onSettled: async () => {
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.session });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.cart });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.wishlist });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.checkoutQuote });
        },
    });

    const forgotPasswordMutation = useMutation({
        mutationFn: (email: string) => authApi.forgotPassword(email),
    });

    const resetPasswordMutation = useMutation({
        mutationFn: (payload: { token: string; password: string }) =>
            authApi.resetPassword(payload),
    });

    const changePasswordMutation = useMutation({
        mutationFn: (payload: { currentPassword: string; newPassword: string }) =>
            authApi.changePassword(payload),
    });

    return {
        loginMutation,
        registerMutation,
        logoutMutation,
        forgotPasswordMutation,
        resetPasswordMutation,
        changePasswordMutation,
    };
}
