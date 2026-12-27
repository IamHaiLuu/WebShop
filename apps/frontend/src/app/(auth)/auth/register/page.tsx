import React, { Suspense } from 'react';
import { RegisterForm } from '../../../../features/auth/RegisterForm';

export default function RegisterPage() {
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải biểu mẫu...</div>}>
            <RegisterForm />
        </Suspense>
    );
}
