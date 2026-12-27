'use client';

import React, { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthMutations } from './useAuth';

export function LogoutView() {
    const router = useRouter();
    const { logoutMutation } = useAuthMutations();
    const triggeredRef = useRef(false);

    useEffect(() => {
        if (triggeredRef.current) return;
        triggeredRef.current = true;
        void logoutMutation
            .mutateAsync()
            .catch(() => {
                // ignore if already logged out
            })
            .finally(() => {
                router.replace('/auth/login/form');
            });
    }, [logoutMutation, router]);

    return <div className="container py-5 text-center">Đang đăng xuất...</div>;
}
