import React, { Suspense } from 'react';
import { ResetPasswordForm } from '../../../../features/auth/ResetPasswordForm';

export default function ResetPasswordPage() {
    return (
        <Suspense fallback={<div className="py-5 text-center">Đang tải...</div>}>
            <ResetPasswordForm />
        </Suspense>
    );
}
