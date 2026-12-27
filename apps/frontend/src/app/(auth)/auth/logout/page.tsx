'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../../../../services/auth.service';
import { QUERY_KEYS } from '../../../../hooks/use-shop-queries';

export default function LogoutPage() {
    const router = useRouter();
    const queryClient = useQueryClient();

    useEffect(() => {
        void (async () => {
            try {
                await authApi.logout();
            } catch {
                // ignore if already logged out
            }
            await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.session });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.cart });
            queryClient.removeQueries({ queryKey: QUERY_KEYS.wishlist });
            router.replace('/auth/login/form');
        })();
    }, [queryClient, router]);

    return <div className="container py-5 text-center">Đang đăng xuất...</div>;
}
