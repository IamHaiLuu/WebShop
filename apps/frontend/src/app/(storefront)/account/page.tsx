import React, { Suspense } from 'react';
import { AccountCenterView } from '../../../features/account/AccountCenterView';

export default function AccountPage() {
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải...</div>}>
            <AccountCenterView />
        </Suspense>
    );
}
