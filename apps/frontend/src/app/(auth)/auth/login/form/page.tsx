import React, { Suspense } from 'react';
import { LoginForm } from '../../../../../features/auth/LoginForm';

export default function LoginPage() {
    return (
        <Suspense fallback={<div className="py-5 text-center">Đang tải...</div>}>
            <LoginForm />
        </Suspense>
    );
}
