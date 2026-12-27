# Julie WebShop 2.0 — Hệ Thống Thương Mại Điện Tử Tự Host (Self-Hosted E-Commerce)

**Julie WebShop 2.0** là phiên bản tái cấu trúc toàn diện (Migration & Re-Architecture) từ dự án gốc Spring Boot + Thymeleaf + AngularJS + jQuery + MySQL + Cloudinary sang nền tảng hiện đại **NestJS 11 + Next.js 15.5 + PostgreSQL 16 + Prisma + Redis 7.4 + Garage Object Storage + Sharp + Nginx + Docker Compose**, giữ nguyên **100% nhận diện thương hiệu, bảng màu, bố cục và trải nghiệm người dùng** của WebShop gốc.

Toàn bộ dữ liệu cơ sở dữ liệu, phiên đăng nhập và hình ảnh sản phẩm được lưu trữ cục bộ trên máy tính cá nhân của bạn với quyền kiểm soát tuyệt đối.

---

## Mục Lục Hướng Dẫn Nhanh (17 Bước Vận Hành Toàn Diện)

### 1. Cài đặt Docker và các công cụ cần thiết
- **Bắt buộc** (để chạy toàn bộ hệ thống bằng container):
  - [Docker Desktop](https://www.docker.com/products/docker-desktop/) (Windows/macOS) hoặc Docker Engine + Docker Compose v2 (Linux).
  - Git.
- **Tùy chọn** (nếu muốn chạy phát triển trực tiếp trên máy host hoặc chạy Playwright E2E trên host):
  - Node.js `>= 22.0.0 LTS`
  - `pnpm >= 10.0.0` (`npm install -g pnpm`)

### 2. Cấu hình Environment (`.env`)
Di chuyển vào thư mục `webshop-v2` và tạo tệp `.env` từ mẫu `.env.example`:
```powershell
cd webshop-v2
Copy-Item .env.example .env
```
Mở `.env` và thay các giá trị `CHANGE_ME_*` bằng mật khẩu/khóa ngẫu nhiên của riêng bạn:
- `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `GARAGE_ADMIN_TOKEN`: chuỗi mật khẩu mạnh.
- `SESSION_SECRET`, `CSRF_SECRET`, `GARAGE_RPC_SECRET`, `S3_SECRET_KEY`: chuỗi hex ngẫu nhiên 64 ký tự.
- `S3_ACCESS_KEY`: bắt đầu bằng tiền tố `GK` theo sau bởi 24 ký tự hex (`^GK[0-9a-f]{24}$`).
- *Tuyệt đối không commit tệp `.env` lên Git.*

### 3. Build ứng dụng
```powershell
docker compose build
```

### 4. Khởi tạo PostgreSQL
Khởi chạy dịch vụ cơ sở dữ liệu PostgreSQL 16 trong mạng cô lập `data-network` (lưu trữ bền vững tại volume `webshop_postgres_data`):
```powershell
docker compose up -d webshop-postgres webshop-redis
```

### 5. Khởi tạo Garage Object Storage
Khởi chạy Garage v1.0.1 Single Node và kích hoạt toàn bộ stack:
```powershell
docker compose up -d
```
Ngay khi `webshop-backend` khởi động, script `bootstrap-garage.mjs` sẽ tự động kết nối nội bộ để cấu hình layout Single Node, tạo 4 private buckets (`product-images`, `category-images`, `user-avatars`, `documents`) và gán quyền đọc/ghi cho khóa S3 ứng dụng. Bạn cũng có thể chạy lại thủ công bất cứ lúc nào (idempotent):
```powershell
docker exec webshop-backend node /app/bootstrap-garage.mjs
```

### 6. Chạy Prisma Migration
Migration phiên bản hóa (`20261227000000_init`) được tự động áp dụng khi `webshop-backend` khởi động (`PRISMA_AUTO_MIGRATE=true`). Để chạy thủ công:
```powershell
docker exec webshop-backend node /app/node_modules/prisma/build/index.js migrate deploy --schema=/app/prisma/schema.prisma
```

### 7. Seed dữ liệu Demo (36 sản phẩm, 8 danh mục, ảnh WebP thật trên Garage)
```powershell
docker exec webshop-backend node /app/dist/seed.js
```
Các tài khoản demo (mật khẩu đã băm bằng **Argon2id**):
- **Quản trị viên (`ADMIN` / `DIRE`)**: `admin` / `Admin@123456`
- **Nhân viên (`STAFF` / `STAF`)**: `staff` / `Staff@123456`
- **Khách hàng (`CUSTOMER` / `CUST`)**: `user` / `User@123456`

*(Nếu muốn chuyển đổi dữ liệu từ tệp dump MySQL cũ, chạy thử chế độ an toàn `--dry-run` qua `pnpm migrate:legacy:dry-run -- --sql-file ../database.sql`).*

### 8. Truy cập Website Khách Hàng (Storefront)
- Địa chỉ: **http://localhost:8080**
- Hỗ trợ đầy đủ các đường dẫn quen thuộc: `/`, `/index?cid=1000`, `/search?keyword=dong ho`, `/product/detail/1001`, `/favorites`, `/cart/view`, `/cart/checkout`, `/order/list`, `/about`, `/contact`, `/auth/login/form`, `/auth/register`, `/auth/forgot-password`, `/auth/change-password`.

### 9. Truy cập Trang Quản Trị (Admin Panel)
- Địa chỉ: **http://localhost:8080/admin** *(tương thích cả URL cũ `/admin/index.html#!/product`)*
- Đăng nhập trước bằng tài khoản `admin` (`Admin@123456`) hoặc `staff` (`Staff@123456`).
- Bao gồm 5 phân hệ giữ nguyên giao diện gốc: **Dashboard** (đã sửa công thức doanh thu đơn hàng `PAID` thực tế + biểu đồ Recharts), **Products** (kèm quản lý tồn kho & upload ảnh Sharp WebP lên Garage), **Categories**, **Customers** và **Authorities**.

### 10. Kiểm thử chức năng (Unit, Integration, E2E & Visual Regression)
```powershell
# Kiểm tra sức khỏe toàn stack (PostgreSQL + Redis + Garage)
Invoke-RestMethod http://localhost:8080/api/v1/health

# Chạy Typecheck, Lint & Unit Tests (trên máy host có cài Node 22 + pnpm)
pnpm typecheck
pnpm lint
pnpm test

# Chạy Playwright E2E & Visual Regression chống lệch giao diện trên http://127.0.0.1:8080
pnpm test:e2e
```

### 11. Cấu hình Thanh toán VNPay (Tùy chọn)
- Mặc định khi chưa có tài khoản Merchant VNPay, hệ thống sử dụng **`MockPaymentProvider`** (`PAYMENT_DEFAULT_PROVIDER=MOCK`, `PAYMENT_MOCK_ENABLED=true`) có băng cảnh báo rõ ràng để bạn kiểm thử trọn vẹn luồng Đặt hàng -> Giữ tồn kho -> Thanh toán Thành công / Thất bại -> Lịch sử đơn hàng mà không phát sinh giao dịch thật.
- Khi có tài khoản **VNPay Sandbox**, cập nhật trong `.env`:
  ```dotenv
  PAYMENT_DEFAULT_PROVIDER=VNPAY
  PAYMENT_MOCK_ENABLED=false
  VNPAY_ENABLED=true
  VNPAY_TMN_CODE=<MA_TMN_SANDBOX>
  VNPAY_HASH_SECRET=<CHUOI_HASH_SECRET_SANDBOX>
  VNPAY_RETURN_URL=http://localhost:8080/api/v1/payments/vnpay/return
  VNPAY_IPN_URL=http://localhost:8080/api/v1/payments/vnpay/ipn
  VNPAY_EXCHANGE_RATE_USD_TO_VND=25000
  ```
  Sau đó chạy `docker compose up -d webshop-backend`.

### 12. Cấu hình Google OAuth2 & SMTP Email (Tùy chọn)
- **Google OAuth2**: Đặt `GOOGLE_OAUTH_ENABLED=true`, điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` và khai báo Authorized Redirect URI là `http://localhost:8080/api/v1/auth/google/callback`.
- **SMTP Email**: Mặc định `SMTP_ENABLED=false` sử dụng `ConsoleMailAdapter` (ghi nhận sự kiện an toàn mà không gửi email ra ngoài). Để bật gửi email đặt lại mật khẩu thật qua Gmail App Password, đặt `SMTP_ENABLED=true` và cấu hình `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`.

### 13. Cấu hình Cloudflare Tunnel (Tùy chọn mở truy cập Internet)
Hệ thống không cần Cloudflare Tunnel khi dùng local. Khi cần mở truy cập qua domain riêng:
1. Điền `CLOUDFLARE_TUNNEL_TOKEN` vào `.env`, cấu hình Public Hostname trên Cloudflare trỏ **duy nhất** vào `http://webshop-nginx:80` và bật Cloudflare Access bảo vệ `/admin*` (xem chi tiết tại `docs/cloudflare-tunnel.md`).
2. Bật tunnel: `docker compose --profile tunnel up -d`
3. Tắt tunnel khi không dùng: `docker compose --profile tunnel stop webshop-cloudflared`

### 14. Sao lưu dữ liệu (Backup PostgreSQL + Garage)
```powershell
# Sao lưu ra thư mục mặc định ./backups hoặc ổ cứng rời / NAS
.\scripts\backup\backup.ps1 -TargetDir "D:\Backups\WebShop2"
```

### 15. Phục hồi dữ liệu (Restore an toàn)
```powershell
# Bước 1: Kiểm thử phục hồi cô lập vào DB tạm (MẶC ĐỊNH - không ghi đè dữ liệu đang chạy)
.\scripts\restore\restore.ps1 -BackupDir "D:\Backups\WebShop2\webshop-backup-<TIMESTAMP>"

# Bước 2: Phục hồi chính thức khi đã xác nhận tường minh
.\scripts\restore\restore.ps1 -BackupDir "D:\Backups\WebShop2\webshop-backup-<TIMESTAMP>" -LiveRestore -ConfirmToken "RESTORE-LIVE"
```

### 16. Cập nhật hệ thống
```powershell
git pull
docker compose up -d --build
```
Toàn bộ dữ liệu trong `webshop_postgres_data`, `webshop_redis_data`, `webshop_garage_meta` và `webshop_garage_data` được giữ nguyên 100% qua các lần cập nhật và build lại image.

### 17. Xử lý lỗi thường gặp (Troubleshooting)
- **Lỗi xung đột cổng `8080` khi khởi động `webshop-nginx`**: Đổi `GATEWAY_PORT=8088` và `APP_PUBLIC_URL=http://localhost:8088` trong `.env`, sau đó chạy `docker compose up -d`.
- **Lỗi `S3_ACCESS_KEY` không hợp lệ khi khởi tạo Garage**: Khóa truy cập của Garage bắt buộc có định dạng `GK` + 24 ký tự hex viết thường (ví dụ `GK0123456789abcdef01234567`), và `GARAGE_RPC_SECRET` phải đúng 64 ký tự hex (`0-9a-f`).
- **Lỗi `403 CSRF token không hợp lệ` khi gọi API bằng Postman/curl**: Gọi `GET /api/v1/auth/me` (lưu cookie `webshop.sid`), lấy trường `data.csrfToken` và truyền vào header `X-CSRF-Token` cho các lệnh `POST/PUT/PATCH/DELETE`.
- **Ảnh sản phẩm không hiển thị sau khi xóa volume thủ công**: Chạy lại `docker exec webshop-backend node /app/bootstrap-garage.mjs` và phục hồi từ bản backup gần nhất (hoặc chạy `seed.js` nếu là môi trường demo).

---

## Danh Mục Tài Liệu Kỹ Thuật Chi Tiết (`docs/`)

- `docs/legacy-analysis.md` — Phân tích chuyên sâu mã nguồn, nghiệp vụ và lỗ hổng của WebShop 1.0
- `docs/feature-mapping.md` — Ma trận ánh xạ 1-1 toàn bộ chức năng cũ sang kiến trúc mới
- `docs/ui-preservation.md` — Đặc tả bảo toàn giao diện & báo cáo đối chiếu Visual Regression 3 viewport
- `docs/legacy-route-mapping.md` — Bảng ánh xạ URL & API giữa Spring Boot/AngularJS và Next.js/NestJS
- `docs/architecture.md` — Kiến trúc Modular Monolith, Clean Architecture & sơ đồ Mermaid
- `docs/database-design.md` — Thiết kế 18 bảng PostgreSQL, ERD & quy tắc bảo toàn lịch sử giao dịch
- `docs/api-reference.md` — Đặc tả RESTful API `/api/v1/`
- `docs/storage.md` — Kiến trúc Garage Object Storage Single Node & `StorageProvider`
- `docs/image-optimization.md` — Pipeline xử lý, kiểm định bảo mật & nén ảnh WebP với Sharp
- `docs/security.md` — Cơ chế phòng thủ bảo mật đa lớp (Argon2id, Redis Session, CSRF, RBAC, IDOR)
- `docs/deployment.md` — Hướng dẫn triển khai Docker Compose & chuyển hệ thống sang máy tính khác
- `docs/cloudflare-tunnel.md` — Cấu hình Cloudflare Tunnel & Cloudflare Access tùy chọn
- `docs/backup-restore.md` — Quy trình sao lưu, kiểm định SHA-256 & phục hồi thảm họa
- `docs/migration-plan.md` — Lộ trình 10 giai đoạn & bảng theo dõi trạng thái thực thi
- `docs/testing.md` — Chiến lược & kết quả kiểm thử Unit, Integration, E2E và Visual Regression
