# Julie WebShop — Hệ Thống Thương Mại Điện Tử Tự Host (Self-Hosted)

Phiên bản chính thức của **Julie WebShop** chạy hoàn toàn độc lập trên máy tính cá nhân qua **Docker Compose** (`NestJS 11 + Next.js 15.5 + PostgreSQL 16 + Prisma + Redis 7.4 + Garage Object Storage + Sharp WebP + Nginx`).

---

## 1. Cấu Trúc Mã Nguồn

```text
WebShop/
├── apps/
│   ├── backend/          # NestJS API (/api/v1), Prisma schema/migrations & Sharp WebP
│   └── frontend/         # Next.js 15.5 (Storefront + Admin Dashboard)
├── packages/
│   ├── config/           # Cấu hình TypeScript dùng chung
│   ├── contracts/        # DTO & Zod validation schemas dùng chung
│   └── shared-utils/     # Xử lý tiếng Việt không dấu & quy đổi tiền tệ
├── infrastructure/
│   ├── nginx/            # Cấu hình Reverse Proxy (http://localhost:8080)
│   ├── garage/           # Cấu hình & bootstrap Garage Object Storage (Single Node)
│   └── cloudflare/       # Mẫu cấu hình Cloudflare Tunnel tùy chọn
├── scripts/
│   ├── backup/           # Sao lưu PostgreSQL (pg_dump) + Garage (S3 API)
│   └── restore/          # Kiểm thử & phục hồi dữ liệu an toàn
├── backups/              # Thư mục lưu các bản snapshot backup cục bộ (gitignored)
├── docker-compose.yml    # File triển khai duy nhất toàn bộ 6 container
├── .env.example          # Mẫu biến môi trường (copy thành .env khi cài mới)
└── README.md
```

---

## 2. Chạy Ứng Dụng Trên Máy Hiện Tại

```powershell
cd WebShop

# Khởi chạy / cập nhật toàn bộ 6 container
docker compose up -d --build

# Xem trạng thái container
docker compose ps

# Tạm dừng hệ thống (không mất dữ liệu)
docker compose stop
```

> **Cảnh báo an toàn**: Tuyệt đối **không** dùng `docker compose down -v` trong vận hành thông thường vì cờ `-v` sẽ xóa các Docker Volumes chứa database và ảnh sản phẩm.

- **Trang chủ khách hàng**: http://localhost:8080
- **Trang quản trị Admin**: http://localhost:8080/admin
- **Tài khoản mặc định**:
    - **Admin**: `admin` / `Admin@123456` (hoặc đăng nhập Google bằng email quản trị)
    - **Staff**: `staff` / `Staff@123456`
    - **Customer**: `user` / `User@123456`

---

## 3. Sao Lưu Dữ Liệu (PostgreSQL + Toàn Bộ Ảnh Garage)

Mô hình Garage Single Node lưu trên 1 máy không có dự phòng phần cứng khi hỏng ổ cứng vật lý; hãy định kỳ chạy backup ra ổ cứng rời hoặc NAS:

```powershell
# Sao lưu vào ./backups (mặc định)
.\scripts\backup\backup.ps1

# Hoặc sao lưu thẳng sang ổ đĩa ngoài / NAS
.\scripts\backup\backup.ps1 -TargetDir "D:\Backups\WebShop2"
```

_(Trên Linux/macOS sử dụng `./scripts/backup/backup.sh`)._

---

## 4. Setup Lại Cơ Bản & Chuyển Hệ Thống Sang Máy Tính Khác

### Trường hợp A — Chuyển toàn bộ dữ liệu thật sang máy mới (Khuyến nghị)

1. **Cài đặt trên máy mới**: Chỉ cần cài **Docker Desktop** (Windows/macOS) hoặc **Docker Engine + Docker Compose** (Linux) — không bắt buộc cài Node.js hay PostgreSQL trên máy host.
2. **Chép mã nguồn & cấu hình**: Copy thư mục `WebShop` (kèm tệp `.env` và thư mục snapshot trong `backups/`) sang máy mới.
3. **Khởi tạo container rỗng**:
    ```powershell
    cd WebShop
    docker compose up -d --build
    ```
    _(Backend sẽ tự động khởi tạo layout/buckets trên Garage và áp dụng Prisma Migration)._
4. **Kiểm thử bản sao lưu (không ghi đè)**:
    ```powershell
    .\scripts\restore\restore.ps1 -BackupDir ".\backups\webshop-backup-<TIMESTAMP>"
    ```
5. **Phục hồi chính thức toàn bộ Database & 77+ bộ ảnh WebP**:
    ```powershell
    .\scripts\restore\restore.ps1 -BackupDir ".\backups\webshop-backup-<TIMESTAMP>" -LiveRestore -ConfirmToken "RESTORE-LIVE"
    docker compose restart webshop-backend
    ```

### Trường hợp B — Cài mới hoàn toàn từ đầu với dữ liệu mẫu (không dùng bản backup)

```powershell
cd WebShop
Copy-Item .env.example .env
# Mở .env chỉnh sửa các mật khẩu/secret CHANGE_ME_* (lưu ý S3_ACCESS_KEY có dạng GK + 24 ký tự hex)
docker compose up -d --build
docker exec webshop-backend node /app/dist/seed.js
```

---

## 5. Ghi Chú Cấu Hình Tùy Chọn & Sửa Code Trên IDE

- **Mở code trên IDE để phát triển thêm**: Do thư mục `node_modules` trên máy host đã được lược bỏ để bộ mã nguồn siêu nhẹ (~4 MB), nếu cần mở code sửa trực tiếp trên VS Code với gợi ý kiểu TypeScript, chỉ cần chạy `pnpm install` tại thư mục gốc `WebShop/`.
- **Gmail SMTP**: Đặt `SMTP_ENABLED=true`, cấu hình `SMTP_USER` và `SMTP_PASSWORD` (App Password 16 ký tự của Gmail).
- **Google OAuth2**: Đặt `GOOGLE_OAUTH_ENABLED=true`, điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` và thêm `http://localhost:8080/api/v1/auth/google/callback` vào _Authorized redirect URIs_ trên Google Cloud Console.
- **VNPay Sandbox**: Mặc định dùng cổng giả lập nội bộ (`PAYMENT_DEFAULT_PROVIDER=MOCK`). Khi có khóa VNPay Sandbox, đặt `VNPAY_ENABLED=true`, `PAYMENT_DEFAULT_PROVIDER=VNPAY`, `PAYMENT_MOCK_ENABLED=false`.
- **Cloudflare Tunnel (Tùy chọn mở Internet)**: Điền `CLOUDFLARE_TUNNEL_TOKEN` trong `.env` (chỉ trỏ Public Hostname vào `http://webshop-nginx:80`) và chạy `docker compose --profile tunnel up -d`. Tắt bằng `docker compose --profile tunnel stop webshop-cloudflared`.
