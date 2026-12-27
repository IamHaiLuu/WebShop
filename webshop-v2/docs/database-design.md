# Thiết Kế Cơ Sở Dữ Liệu PostgreSQL (Database Design)

## 1. Nguyên Tắc Thiết Kế & Khắc Phục Điểm Yếu Của MySQL Cũ

1. **Chính xác tuyệt đối cho tiền tệ (No Floating-Point Money)**:
   - Thay thế toàn bộ `FLOAT` và `DOUBLE` ở bản cũ bằng `DECIMAL(12, 2)` cho đơn vị gốc `USD` (bảo toàn 100% dữ liệu gốc của WebShop 1.0) và `DECIMAL(15, 0)` cho số tiền `VND` khi quy đổi thanh toán qua VNPay, lưu kèm `currency` và `exchange_rate_usd_to_vnd` trong bảng `payments`.
2. **Bảo toàn lịch sử giao dịch (Zero Destructive Cascade trên Đơn hàng)**:
   - `orders.user_id` dùng `ON DELETE RESTRICT` (kết hợp soft-delete `users.deleted_at` và `is_active = false`).
   - `order_items.product_id` dùng `ON DELETE SET NULL` (kết hợp soft-delete `products.deleted_at`) và lưu cứng `product_name_snapshot`, `product_image_snapshot`, `unit_price`, `line_total` tại thời điểm đặt hàng. Khi Admin sửa giá hoặc xóa sản phẩm, lịch sử đơn hàng cũ không bao giờ bị biến đổi hay xóa mất.
   - `products.category_id` dùng `ON DELETE RESTRICT` (ngăn xóa cứng danh mục đang chứa sản phẩm).
3. **Ràng buộc toàn vẹn mức CSDL (Check Constraints & Unique Constraints)**:
   - `CHECK (price >= 0)`, `CHECK (quantity >= 0)` trên `products`.
   - `CHECK (quantity > 0)` trên `cart_items` và `order_items`.
   - `CHECK (total_amount >= 0)` trên `orders`, `CHECK (amount_usd >= 0)` trên `payments`.
   - `UNIQUE (user_id, role_id)` trên `user_roles`, `UNIQUE (cart_id, product_id)` trên `cart_items`, `UNIQUE (user_id, product_id)` trên `wishlist_items`, `UNIQUE (bucket, object_key)` trên `media`.
4. **Hỗ trợ tìm kiếm tiếng Việt không dấu tốc độ cao**:
   - Kích hoạt extension `unaccent` và `pg_trgm`, lưu thêm cột `normalized_name` đã bỏ dấu tiếng Việt kèm chỉ mục GIN/B-Tree để tìm kiếm `"đồng hồ"` hay `"dong ho"` đều cho kết quả tức thì và chính xác.

---

## 2. Sơ Đồ Quan Hệ Thực Thể (ERD)

```mermaid
erDiagram
    users ||--o{ user_roles : "has"
    roles ||--o{ user_roles : "assigned_to"
    roles ||--o{ role_permissions : "grants"
    permissions ||--o{ role_permissions : "belongs_to"
    users ||--o| carts : "owns"
    carts ||--o{ cart_items : "contains"
    products ||--o{ cart_items : "referenced_in"
    users ||--o{ wishlist_items : "saves"
    products ||--o{ wishlist_items : "favorited_in"
    categories ||--o{ products : "classifies"
    media ||--o{ media : "variants"
    products ||--o{ product_images : "has_gallery"
    media ||--o{ product_images : "stored_as"
    users ||--o{ orders : "places"
    orders ||--o{ order_items : "includes"
    products |o--o{ order_items : "snapshot_from"
    orders ||--o{ payments : "paid_via"
    products ||--o{ inventory_transactions : "tracks_stock"
    orders |o--o{ inventory_transactions : "reserves"
    users ||--o{ password_reset_tokens : "requests"
    users |o--o{ audit_logs : "performs"
```

---

## 3. Ánh Xạ 9 Bảng Gốc Sang 18 Bảng WebShop 2.0

| Bảng gốc (MySQL) | Bảng mới (PostgreSQL) | Thay đổi & Lý do kỹ thuật |
| :--- | :--- | :--- |
| `Customers` | `users`, `password_reset_tokens` | Tách token đặt lại mật khẩu sang bảng riêng có SHA-256 hash & `expires_at`; bỏ lưu plaintext password; bổ sung `requires_password_reset`, `is_active`, `deleted_at`, `avatar_media_id`. |
| `Roles` | `roles` | Chuẩn hóa mã vai trò `DIRE` → `ADMIN`, `STAF` → `STAFF`, `CUST` → `CUSTOMER` (vẫn giữ cột `legacy_code` để tương thích dữ liệu cũ). |
| `Authorities` | `user_roles`, `permissions`, `role_permissions` | Mở rộng RBAC có bảng quyền chi tiết (`permissions`) và ràng buộc `UNIQUE(user_id, role_id)`. |
| `Categories` | `categories` | Giữ nguyên khóa chính mã 4 ký tự (`'1000'..'1007'`), bổ sung `media_id` tùy chọn và `deleted_at`. |
| `Products` | `products`, `media`, `product_images` | Đổi `price FLOAT` → `DECIMAL(12,2)`, lưu `currency = 'USD'`, bổ sung `normalized_name` phục vụ tìm kiếm tiếng Việt không dấu, tách metadata ảnh sang `media` & `product_images` trên Garage. |
| `CartItems` | `carts`, `cart_items` | Chuẩn hóa `carts` theo `user_id` + `cart_items` với `UNIQUE(cart_id, product_id)` và `DECIMAL(12,2)`. |
| `Favorites` | `wishlist_items` | Giữ quan hệ `UNIQUE(user_id, product_id)` kèm index truy vấn nhanh. |
| `Orders` | `orders`, `payments`, `inventory_transactions` | Tách riêng `order_status` và `payment_status`; lưu lịch sử giao dịch thanh toán & tỷ giá VNPay ở `payments`; theo dõi giữ/trừ/hoàn kho ở `inventory_transactions`. |
| `OrderDetails` | `order_items` | Đổi `FLOAT` → `DECIMAL(12,2)`, lưu snapshot tên & ảnh sản phẩm, dùng `ON DELETE SET NULL` thay vì `CASCADE`. |
| *(Mới)* | `audit_logs` | Lưu nhật ký các thao tác quản trị nhạy cảm (tạo/sửa/xóa sản phẩm, người dùng, cấp/thu hồi quyền, cập nhật đơn hàng) không chứa dữ liệu bí mật. |
