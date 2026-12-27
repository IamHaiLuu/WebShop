import { OrderStatus, PaymentStatus } from '@webshop/contracts';

export const ORDER_STATUS_META: Record<
    OrderStatus,
    { label: string; badgeClass: string; btnClass: string }
> = {
    [OrderStatus.PENDING]: {
        label: 'PENDING',
        badgeClass: 'badge badge-warning',
        btnClass: 'btn-outline-warning',
    },
    [OrderStatus.CONFIRMED]: {
        label: 'CONFIRMED',
        badgeClass: 'badge badge-info',
        btnClass: 'btn-info',
    },
    [OrderStatus.PROCESSING]: {
        label: 'PROCESSING',
        badgeClass: 'badge badge-primary',
        btnClass: 'btn-primary',
    },
    [OrderStatus.COMPLETED]: {
        label: 'COMPLETED',
        badgeClass: 'badge badge-success',
        btnClass: 'btn-success',
    },
    [OrderStatus.CANCELLED]: {
        label: 'CANCELLED',
        badgeClass: 'badge badge-danger',
        btnClass: 'btn-danger',
    },
};

export const PAYMENT_STATUS_BADGE: Record<PaymentStatus, string> = {
    [PaymentStatus.PENDING]: 'badge badge-warning',
    [PaymentStatus.PAID]: 'badge badge-success',
    [PaymentStatus.REFUND_PENDING]: 'badge badge-warning',
    [PaymentStatus.REFUNDED]: 'badge badge-secondary',
    [PaymentStatus.FAILED]: 'badge badge-danger',
    [PaymentStatus.CANCELLED]: 'badge badge-dark',
};

export const ACTION_BUTTON_LABELS: Record<OrderStatus, string> = {
    [OrderStatus.PENDING]: 'Pending',
    [OrderStatus.CONFIRMED]: 'Confirm',
    [OrderStatus.PROCESSING]: 'Process',
    [OrderStatus.COMPLETED]: 'Complete',
    [OrderStatus.CANCELLED]: 'Cancel',
};

export function formatOrderDateTimeVi(isoStr: string): string {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}
