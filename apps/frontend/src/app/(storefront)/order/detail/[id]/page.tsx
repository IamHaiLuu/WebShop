import React, { Suspense } from 'react';
import { OrderDetailView } from '../../../../../features/orders/OrderDetailView';

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return (
        <Suspense fallback={<div className="container py-5 text-center">Đang tải đơn hàng...</div>}>
            <OrderDetailView orderId={id} />
        </Suspense>
    );
}
