const MONTH_SHORT = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
];

export function formatActivityDateLabel(date: Date): string {
    return `${date.getDate()}/ ${MONTH_SHORT[date.getMonth()]}`;
}

export function summarizeAuditAction(
    action: string,
    entityType: string,
    entityId: string | null,
    actorName: string | null,
): string {
    const who = actorName ? `${actorName}` : 'System';
    const ref = entityId ? ` #${entityId}` : '';
    switch (action) {
        case 'ORDER_PAID':
        case 'PAYMENT_CONFIRMED':
            return `${who} hoàn tất thanh toán đơn hàng${ref}.`;
        case 'ORDER_CHECKOUT_CREATED':
            return `${who} khởi tạo đơn đặt hàng mới${ref}.`;
        case 'ORDER_STATUS_UPDATED':
            return `${who} cập nhật trạng thái đơn hàng${ref}.`;
        case 'ADMIN_ORDER_OVERRIDE':
            return `${who} can thiệp ngoại lệ trực tiếp trên đơn hàng${ref}.`;
        case 'ORDER_REFUND_CONFIRMED':
            return `${who} xác nhận hoàn tiền đơn hàng${ref}.`;
        case 'PRODUCT_CREATED':
            return `${who} đã thêm sản phẩm mới${ref}.`;
        case 'PRODUCT_UPDATED':
            return `${who} đã cập nhật thông tin sản phẩm${ref}.`;
        case 'PRODUCT_DELETED':
            return `${who} đã ngừng kinh doanh sản phẩm${ref}.`;
        case 'ADMIN_PRODUCT_RESTORED':
            return `${who} đã khôi phục sản phẩm${ref}.`;
        case 'ADMIN_INVENTORY_ADJUSTED':
            return `${who} đã điều chỉnh tồn kho sản phẩm${ref}.`;
        case 'ADMIN_EXPIRED_RESERVATIONS_RELEASED':
            return `${who} đã giải phóng tồn kho đơn quá hạn.`;
        case 'CATEGORY_CREATED':
        case 'CATEGORY_UPDATED':
            return `${who} đã cập nhật danh mục${ref}.`;
        case 'ADMIN_CATEGORY_RESTORED':
            return `${who} đã khôi phục danh mục${ref}.`;
        case 'USER_REGISTERED':
            return `Tài khoản khách hàng mới đăng ký${ref}.`;
        case 'ADMIN_USER_RESTORED':
            return `${who} đã khôi phục tài khoản${ref}.`;
        case 'ADMIN_USER_SESSIONS_REVOKED':
            return `${who} đã thu hồi toàn bộ phiên đăng nhập của tài khoản${ref}.`;
        case 'ADMIN_CACHE_CLEARED':
            return `${who} đã xóa làm mới bộ nhớ đệm hệ thống.`;
        case 'ADMIN_SITE_SETTINGS_UPDATED':
            return `${who} đã cập nhật cấu hình cửa hàng & giao diện không cần code.`;
        case 'ADMIN_SITE_SETTINGS_RESET':
            return `${who} đã khôi phục cấu hình ứng dụng về mặc định.`;
        case 'ORDER_SUPPORT_NOTE_UPDATED':
            return `${who} cập nhật ghi chú vận hành / mã vận đơn cho đơn hàng${ref}.`;
        case 'CONTACT_TICKET_UPDATED':
            return `${who} cập nhật trạng thái xử lý yêu cầu liên hệ${ref}.`;
        case 'STAFF_PASSWORD_RESET_ISSUED':
            return `${who} đã cấp liên kết đặt lại mật khẩu hỗ trợ khách hàng${ref}.`;
        case 'ROLE_GRANTED':
        case 'ROLE_REVOKED':
            return `${who} đã thay đổi phân quyền hệ thống (${ref.trim()}).`;
        default:
            return `${who} thực hiện ${action.toLowerCase().replace(/_/g, ' ')} trên ${entityType}${ref}.`;
    }
}

export function normalizePeriodDays(raw?: number): 7 | 30 | 90 {
    if (raw === 30) return 30;
    if (raw === 90) return 90;
    return 7;
}
