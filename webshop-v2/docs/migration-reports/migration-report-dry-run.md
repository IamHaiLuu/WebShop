# Báo Cáo Chuyển Đổi Dữ Liệu (MySQL → PostgreSQL)

- **Chế độ chạy**: `DRY-RUN (Không ghi DB)`
- **Nguồn dữ liệu**: `database.sql`
- **Bắt đầu**: `2026-12-27T05:49:43.223Z`
- **Hoàn thành**: `2026-12-27T05:49:43.242Z`

## 1. Thống Kê Số Lượng Bản Ghi Theo Bảng

| Bảng đích | Số bản ghi nguồn | Đã chuyển đổi | Bỏ qua (Trùng lặp) | Lỗi |
| :--- | :-: | :-: | :-: | :-: |
| `roles` | 3 | 3 | 0 | 0 |
| `categories` | 8 | 8 | 0 | 0 |
| `users` | 23 | 23 | 0 | 0 |
| `user_roles` | 24 | 24 | 0 | 0 |
| `products` | 77 | 77 | 0 | 0 |
| `orders` | 0 | 0 | 0 | 0 |
| `order_items` | 0 | 0 | 0 | 0 |
| `cart_items` | 0 | 0 | 0 | 0 |
| `wishlist_items` | 0 | 0 | 0 | 0 |

## 2. Danh Sách Lỗi (0)

- Không phát hiện lỗi khóa ngoại hoặc dữ liệu hỏng.

## 3. Dữ Liệu Cần Kiểm Tra Thủ Công

- **Tài khoản legacy không có mật khẩu hash an toàn (đã chặn import plaintext & bật `requires_password_reset = true`)**: 23 tài khoản (admin, staff, user, anatr, anton, arout, bergs, blaus, blonp, bottm, bsbev, cactu, centc, chops, commi, consh, dracd, dumon, eastc, ernsh, famia, fissa, folig).
- **Tài khoản thiếu bản ghi phân quyền gốc (đã gán mặc định `CUSTOMER`)**: famia, fissa, folig.
- **Ảnh bên ngoài chưa có file nguồn được cấp quyền local để chuyển vào Garage**: 77 bản ghi (đã ghi nhận chi tiết trong file JSON báo cáo, không tự ý tải hay xóa ảnh trên Cloudinary).
