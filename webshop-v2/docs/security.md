# Kiến Trúc Bảo Mật & Khắc Phục Lỗ Hổng Hệ Thống Cũ (Security Hardening)

Tài liệu này tổng hợp toàn bộ các lỗ hổng bảo mật phát hiện trong mã nguồn WebShop 1.0 và cơ chế phòng vệ đa lớp (Defense-in-Depth) đã được triển khai trên **WebShop 2.0**.

---

## 1. Sơ Đồ Tuần Tự Xác Thực, Redis Session & CSRF (Authentication Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    actor User as Trình duyệt (Next.js)
    participant Nginx as Nginx Gateway
    participant Auth as NestJS AuthController / Guards
    participant Redis as Redis (Session & RateLimit)
    participant DB as PostgreSQL (Prisma)

    User->>Nginx: POST /api/v1/auth/login { username, password }
    Nginx->>Auth: Chuyển tiếp kèm X-Real-IP / X-Request-Id
    Auth->>Redis: Kiểm tra giới hạn tần suất (RateLimit theo IP + Username)
    alt Vượt ngưỡng thử sai
        Redis-->>Auth: Chặn tạm thời
        Auth-->>User: 429 Too Many Requests
    else Trong ngưỡng cho phép
        Auth->>DB: Truy vấn user đang hoạt động + roles + permissions
        Auth->>Auth: Kiểm tra requiresPasswordReset & xác thực mật khẩu bằng Argon2id
        Auth->>Redis: Tạo phiên server-side (sess:<sessionId>) kèm csrfToken riêng, TTL 24h/7d
        Auth-->>User: 200 OK + Set-Cookie: webshop.sid=<id>.<hmac> (HttpOnly, SameSite=Lax) + { user, csrfToken }
    end

    Note over User,Auth: Các yêu cầu thay đổi dữ liệu tiếp theo (POST / PUT / PATCH / DELETE)
    User->>Nginx: POST /api/v1/cart/items (Cookie: webshop.sid + Header: X-CSRF-Token)
    Nginx->>Auth: SessionAuthGuard -> CsrfGuard -> RolesGuard
    Auth->>Auth: Xác minh chữ ký HMAC của cookie webshop.sid
    Auth->>Redis: Tải dữ liệu phiên & đối chiếu hằng thời gian (timingSafeEqual) X-CSRF-Token
    Auth-->>User: Xử lý nghiệp vụ với userId trích xuất trực tiếp từ Session
```

---

## 2. Bảng Đối Chiếu Lỗ Hổng Hệ Thống Cũ & Biện Pháp Khắc Phục

| Hạng mục | Lỗ hổng trong WebShop 1.0 (Spring Boot cũ) | Cơ chế khắc phục trong WebShop 2.0 |
| :--- | :--- | :--- |
| **Lưu trữ mật khẩu** | Lưu mật khẩu dạng văn bản thuần (`123`, `password123`) trong `database.sql` và hiển thị cột `Password` ngay trên bảng Admin Customers. | Băm toàn bộ mật khẩu bằng **Argon2id** (`memoryCost: 65536`, `timeCost: 3`). Không import mật khẩu plaintext khi migration (gắn cờ `requires_password_reset = true`). Xóa hoàn toàn dữ liệu mật khẩu khỏi mọi DTO và giao diện Admin. |
| **Lộ thông tin đăng nhập** | Endpoint `GET /rest/auth/authentication` trả chuỗi `Basic Base64(username:password)` về trình duyệt và lưu vào `sessionStorage`. | Thay bằng **Server-side Redis Session** + cookie `HttpOnly` được ký HMAC-SHA256. Không lưu bất kỳ token hay mật khẩu nào trong `localStorage`/`sessionStorage`. |
| **Phân quyền (RBAC)** | `/admin/**` và `/rest/authorities` chỉ kiểm tra `.authenticated()` (khách hàng thường cũng vào được); `/rest/products`, `/rest/orders`, `/rest/cart/**`, `/rest/cache/**` để `permitAll()`. | Triển khai `RolesGuard` mặc định tại Backend cho toàn bộ API quản trị (`ADMIN` / `STAFF` cho Catalog & Dashboard; chỉ `ADMIN` cho Users & Authorities). Kiểm tra cả ở giao diện lẫn API Backend. |
| **Kiểm tra quyền sở hữu (IDOR)** | API giỏ hàng, yêu thích và đơn hàng nhận `username` hoặc `orderId` tùy ý từ URL mà không kiểm tra chủ sở hữu. | Backend luôn lấy `userId` từ phiên Redis đã xác thực; `OrdersService` và `MediaService` kiểm tra nghiêm ngặt quyền sở hữu tài nguyên trước khi trả dữ liệu. |
| **Lỗ hổng tạo đơn & thanh toán** | Giữ đơn hàng trong `sessionStorage`, gửi mã giả `TEMP_<ts>` sang VNPay và cho phép Frontend tự gọi API tạo đơn với `paymentStatus: "PAID"`. | Backend tạo đơn `PENDING` từ giỏ hàng PostgreSQL, giữ tồn kho nguyên tử trước khi chuyển hướng thanh toán; chỉ cập nhật `PAID` khi xác minh thành công chữ ký HMAC-SHA512 từ VNPay hoặc cổng Mock nội bộ trong môi trường dev/test. |
| **Bảo vệ CSRF** | Bị tắt hoàn toàn (`csrf.disable()`). | Bật `CsrfGuard` kiểm tra token gắn theo phiên (`X-CSRF-Token`) bằng `crypto.timingSafeEqual` cho mọi request thay đổi dữ liệu sử dụng cookie. |
| **Đặt lại mật khẩu** | Gửi token thô và không giới hạn sử dụng một lần chặt chẽ. | Sinh token ngẫu nhiên 32-byte CSPRNG, chỉ lưu mã băm **SHA-256** vào bảng `password_reset_tokens` kèm `expires_at` (30 phút) và `used_at` (chỉ dùng đúng 1 lần, sau khi đổi mật khẩu tự động thu hồi mọi phiên cũ). |
| **Tải tệp tin** | Không kiểm tra định dạng nhị phân thực tế hoặc giới hạn độ phân giải ảnh. | Kiểm tra kích thước tệp (`<= 10MB`), xác thực **Magic Bytes** thực tế, giới hạn tổng số pixel (`<= 25 Megapixels`) chống Image Bomb và ghi lại tệp WebP sạch siêu dữ liệu bằng Sharp. |
| **Tiêu đề bảo mật & Mạng** | Mở cổng trực tiếp và thiếu HTTP security headers. | Cấu hình **Helmet** trên NestJS + Security Headers trên Nginx (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`), tách mạng Docker 3 lớp (`edge`, `application`, `data`) và kiểm toán `pnpm audit --prod` đạt **0 lỗ hổng**. |
| **Nhật ký kiểm toán (Audit Log)** | Không ghi nhận lịch sử thao tác nhạy cảm. | Bảng `audit_logs` tự động ghi nhận đăng ký, cấp/thu hồi quyền, thêm/sửa/xóa sản phẩm & danh mục, thay đổi trạng thái đơn hàng mà tuyệt đối không ghi mật khẩu hay secret. |
