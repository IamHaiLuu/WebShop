# Kế Hoạch Triển Khai & Trạng Thái Chuyển Đổi (Migration Plan & Checkpoint Tracker)

Tài liệu này đóng vai trò vừa là **Implementation Roadmap 10 giai đoạn**, vừa là **Persistent Checkpoint File** được cập nhật sau mỗi phase để theo dõi tiến độ xuyên suốt dự án.

---

## 1. Bảng Theo Dõi Trạng Thái Các Phase (Checkpoint Status)

| Phase | Tên giai đoạn | Trạng thái | Ghi chú tiến độ |
| :-: | :--- | :---: | :--- |
| **1** | Legacy Analysis & UI Baseline | `DONE` | Đã đọc 100% mã nguồn gốc, hoàn thành `legacy-analysis.md`, `feature-mapping.md`, `legacy-route-mapping.md`, `ui-preservation.md`, `architecture.md` và chụp 60 ảnh baseline thực tế ở 3 viewport (`1440px`, `768px`, `390px`). |
| **2** | Project Foundation (Monorepo) | `DONE` | Đã khởi tạo `pnpm-workspace.yaml`, build & test `@webshop/shared-utils`, `@webshop/contracts`, cấu hình NestJS 11 + Next.js 15.5 + Prisma 6.5 và chạy Docker PostgreSQL 16, Redis 7, Garage 1.0.1. |
| **3** | Database Design & Migration Scripts | `DONE` | Đã khởi tạo Garage 4 buckets + non-admin key, chạy `prisma migrate deploy` (`20261227000000_init`), seed dữ liệu demo kèm ảnh WebP vào Garage và kiểm thử `migrate-mysql-to-postgres.ts --dry-run` trên `database.sql` (0 lỗi). |
| **4** | Authentication, RBAC & Redis Session | `DONE` | Đã hoàn thành & pass unit tests cho Argon2id, Redis Session, HttpOnly Cookie, CSRF Guard, Rate Limiter, RBAC Guards, Ownership check, Password Reset single-use token, Optional Google OAuth2. |
| **5** | Garage Object Storage, Sharp & Catalog | `DONE` | Đã hoàn thành `GarageStorageProvider`, `ImageProcessingService` (Sharp WebP + magic bytes + SHA-256 dedup), `MediaModule`, `CategoriesModule` và `ProductsModule` (tìm kiếm không dấu + Redis Cache-Aside). |
| **6** | Cart, Wishlist, Orders & Payments | `DONE` | Đã hoàn thành toàn bộ 17 module Backend, pass 16/16 Unit Tests và 4/4 Live Integration & Edge-case Tests (PostgreSQL + Redis + Garage). |
| **7** | Frontend Migration (Storefront & Admin) | `DONE` | Đã hoàn thành 26 route Storefront/Auth/Admin trên Next.js 15.5 + React 19 (Multiple Root Layouts cô lập CSS gốc), loại bỏ 100% AngularJS/jQuery runtime, pass `typecheck`, `lint`, `next build`. |
| **8** | Performance & Security Hardening | `DONE` | Đã siết chặt quyền truy cập Avatar/Document riêng tư, kiểm chứng Redis Cache-Aside + invalidation, Security Headers, Ownership/RBAC và đạt `0` lỗ hổng trên `pnpm audit --prod`. |
| **9** | Production Infrastructure & Backup | `DONE` | Đã build & khởi chạy `healthy` 6 container qua Nginx `127.0.0.1:8080` (3 mạng cô lập), kiểm chứng `force-recreate` bảo toàn 100% dữ liệu và pass kiểm thử `backup.ps1` + `restore.ps1` (PostgreSQL + 72 objects Garage). |
| **10** | Final Verification, Visual Regression & Docs | `DONE` | Đã pass 100% `typecheck`, `lint`, `build`, `pnpm audit --prod` (`0` lỗ hổng), `19/19` Unit Tests, `4/4` Live Integration Tests, `3/3` Playwright Full-Stack E2E Tests, đối chiếu `60/60` ảnh Visual Regression (100% Token Parity) và hoàn thiện đầy đủ 16 tài liệu kỹ thuật. |

---

## 2. Nguyên Tắc Thực Thi & Kiểm Soát Chất Lượng Qua Từng Phase

1. **An toàn dữ liệu & mã nguồn gốc**:
   - Toàn bộ làm việc trên nhánh Git `webshop-v2` và đặt mã nguồn mới trong thư mục `webshop-v2/`.
   - Tuyệt đối không xóa/sửa mã nguồn Spring Boot gốc, không đụng chạm tới các Docker container/volume của các dự án khác đang có trên máy.
2. **Kiểm tra sau mỗi giai đoạn**:
   - Chạy `typecheck`, `lint`, `build` và `test` liên quan ngay khi kết thúc mỗi giai đoạn trước khi chuyển sang giai đoạn kế tiếp.
3. **Không dùng dữ liệu giả trên UI**:
   - Mọi trang trên Next.js Frontend đều kết nối trực tiếp tới NestJS Backend `/api/v1` và PostgreSQL/Redis/Garage thật trong Docker.
