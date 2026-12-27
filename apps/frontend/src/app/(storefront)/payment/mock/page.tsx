import React, { Suspense } from 'react';
import { MockPaymentView } from '../../../../features/checkout/MockPaymentView';

export default function MockPaymentPage() {
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải...</div>}>
            <MockPaymentView />
        </Suspense>
    );
}
