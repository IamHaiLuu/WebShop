# Hướng Dẫn Triển Khai Tự Host & Chuyển Đổi Máy Tính (Deployment Guide)

WebShop 2.0 được đóng gói để vận hành độc lập 100% trên máy tính cá nhân thông qua **Docker Compose** và cổng hợp nhất **Nginx Reverse Proxy (`http://localhost:8080`)**, không phụ thuộc vào bất kỳ dịch vụ đám mây bắt buộc nào.

---

## 1. Sơ Đồ Kiến Trúc Hạ Tầng Docker (Docker Architecture Diagram)

```mermaid
flowchart LR
    Browser["Trình duyệt Máy cá nhân (http://localhost:8080)"]
    CF["webshop-cloudflared (Profile: tunnel - Tùy chọn)"]

    subgraph Edge["edge-network"]
        CF
        Nginx["webshop-nginx (nginx:1.27.4-alpine)"]
    end

    subgraph App["application-network"]
        Nginx
        FE["webshop-frontend (Next.js 15.5 Standalone)"]
        BE["webshop-backend (NestJS 11 + Prisma + Sharp)"]
    end

    subgraph Data["data-network (internal: true - Không mở cổng ra ngoài)"]
        BE
        PG[("webshop-postgres (postgres:16.8-alpine)")]
        RD[("webshop-redis (redis:7.4-alpine)")]
        GR[("webshop-garage (dxflrs/garage:v1.0.1)")]
    end

    Browser -->|"127.0.0.1:8080"| Nginx
    CF -.->|"HTTP nội bộ"| Nginx
    Nginx -->|"/ , /admin"| FE
    Nginx -->|"/api/ , /vnpay/"| BE
    FE -->|"SSR /api/v1"| BE
    BE --> PG
    BE --> RD
    BE --> GR
```

---

## 2. Yêu Cầu Môi Trường

- **Hệ điều hành**: Windows 10/11 (WSL2 + Docker Desktop), Linux (Ubuntu/Debian/Fedora) hoặc macOS.
- **Docker Engine** `>= 24.0` và **Docker Compose v2** (`docker compose version`).
- **Tài nguyên khuyến nghị trên máy cá nhân**: tối thiểu `2 vCPU`, `4 GB RAM` trống và `10 GB` dung lượng ổ đĩa.
- *(Tùy chọn cho phát triển trực tiếp trên host)*: **Node.js `22.x LTS`** và **pnpm `10.x`**.

---

## 3. Quy Trình Khởi Tạo & Vận Hành Hàng Ngày

### Bước 1 — Thiết lập biến môi trường `.env`
Sao chép `.env.example` thành `.env` tại thư mục `webshop-v2/` và thay thế toàn bộ các chuỗi `CHANGE_ME_*` bằng khóa ngẫu nhiên an toàn (64 ký tự hex cho `SESSION_SECRET`, `CSRF_SECRET`, `GARAGE_RPC_SECRET`, `S3_SECRET_KEY`; `GK` + 24 ký tự hex cho `S3_ACCESS_KEY`):

```powershell
Set-Location webshop-v2
Copy-Item .env.example .env
```

### Bước 2 — Build & Khởi động toàn bộ hệ thống
```powershell
docker compose up -d --build
```
Khi `webshop-backend` khởi động:
1. Tự động chạy `bootstrap-garage.mjs` khởi tạo layout Garage Single Node, 4 private buckets (`product-images`, `category-images`, `user-avatars`, `documents`) và gán khóa S3 ứng dụng.
2. Tự động chạy `prisma migrate deploy` áp dụng schema PostgreSQL 18 bảng kèm extension `unaccent` và `pg_trgm`.

### Bước 3 — Khởi tạo dữ liệu mẫu (chỉ chạy lần đầu hoặc trên môi trường demo)
```powershell
docker exec webshop-backend node /app/dist/seed.js
```

### Bước 4 — Các lệnh quản trị vòng đời hệ thống
| Tác vụ | Câu lệnh chuẩn |
| :--- | :--- |
| Kiểm tra trạng thái container & healthcheck | `docker compose ps` |
| Kiểm tra sức khỏe toàn hệ thống qua API | `curl http://localhost:8080/api/v1/health` |
| Xem nhật ký theo thời gian thực | `docker compose logs -f webshop-nginx webshop-backend webshop-frontend` |
| Tạm dừng hệ thống (bảo toàn 100% dữ liệu) | `docker compose stop` |
| Khởi động lại hệ thống | `docker compose start` hoặc `docker compose restart` |
| Cập nhật mã nguồn mới không mất dữ liệu | `git pull` rồi chạy `docker compose up -d --build` |

> [!CAUTION]
> **Tuyệt đối không chạy** `docker compose down -v` hoặc `prisma migrate reset` trong quá trình vận hành thực tế vì cờ `-v` sẽ xóa toàn bộ Docker Persistent Volumes chứa cơ sở dữ liệu PostgreSQL và ảnh sản phẩm trên Garage!

---

## 4. Quy Trình Chuyển Toàn Bộ Hệ Thống Sang Máy Tính Cá Nhân Khác

Khi bạn nâng cấp hoặc đổi máy tính mới, thực hiện 5 bước sau để chuyển nguyên vẹn 100% mã nguồn, database, hình ảnh và cấu hình:

1. **Trên máy tính cũ**:
   - Đảm bảo các container đang chạy bình thường (`docker compose ps`).
   - Chạy script sao lưu ra ổ cứng di động hoặc NAS:
     ```powershell
     .\scripts\backup\backup.ps1 -TargetDir "D:\WebShop-Migration-Backup"
     ```
   - Ghi chép/chuyển riêng tệp `.env` qua kênh bảo mật cá nhân (USB mã hóa BitLocker/VeraCrypt), không gửi `.env` qua email hoặc chat công cộng.
2. **Trên máy tính mới**:
   - Cài đặt Docker Desktop (hoặc Docker Engine + Compose plugin) và sao chép mã nguồn `webshop-v2/` cùng tệp `.env` vào máy mới.
   - Khởi chạy hạ tầng rỗng:
     ```powershell
     docker compose up -d --build
     ```
3. **Kiểm thử bản sao lưu trên máy mới trước khi nạp chính thức**:
   ```powershell
   .\scripts\restore\restore.ps1 -BackupDir "D:\WebShop-Migration-Backup\webshop-backup-<TIMESTAMP>"
   ```
4. **Phục hồi chính thức dữ liệu PostgreSQL & toàn bộ ảnh Garage**:
   ```powershell
   .\scripts\restore\restore.ps1 -BackupDir "D:\WebShop-Migration-Backup\webshop-backup-<TIMESTAMP>" -LiveRestore -ConfirmToken "RESTORE-LIVE"
   ```
5. **Xác nhận sau chuyển máy**:
   - Khởi động lại backend để làm mới Redis cache (`docker compose restart webshop-backend`).
   - Mở `http://localhost:8080` và `http://localhost:8080/admin` kiểm tra danh mục, ảnh sản phẩm WebP, tài khoản và lịch sử đơn hàng.
