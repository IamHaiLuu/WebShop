import React, { Suspense } from 'react';
import { AdminOrdersView } from '../../../../features/admin-orders/AdminOrdersView';

export default function AdminOrdersPage() {
    return (
        <Suspense fallback={<div className="p-5 text-center text-muted">Đang tải đơn hàng...</div>}>
            <AdminOrdersView />
        </Suspense>
    );
}
