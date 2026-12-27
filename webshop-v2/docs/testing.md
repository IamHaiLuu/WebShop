# Chiến Lược & Kết Quả Kiểm Thử Toàn Diện (Testing Strategy & Verification Report)

Tài liệu này mô tả kiến trúc kiểm thử 4 tầng của **Julie WebShop 2.0** (Unit, Integration & Edge Cases, Full-Stack E2E, Visual Regression) cùng kết quả thực thi thực tế.

---

## 1. Tổng Hợp Kết Quả Thực Thi Kiểm Thử

| Cấp độ kiểm thử | Công cụ | Lệnh thực thi | Phạm vi kiểm chứng | Kết quả thực tế |
| :--- | :--- | :--- | :--- | :---: |
| **Static Typecheck & Lint** | TypeScript 5.8 (`strict: true`) | `pnpm typecheck` / `pnpm lint` | Toàn bộ 5 packages (`config`, `shared-utils`, `contracts`, `backend`, `frontend`) | **5/5 PASS (0 lỗi)** |
| **Dependency Security Audit** | `pnpm audit` | `pnpm audit --prod` | Quét lỗ hổng bảo mật toàn bộ production dependencies | **0 lỗ hổng** |
| **Unit Tests** | Node Test Runner + Jest 29 | `pnpm test` | `shared-utils`, `AuthService`, `ProductsService`, `CartService`, `WishlistService`, `OrdersService`, `PaymentsService`, `MediaService` + `ImageProcessingService` + `GarageStorageProvider` | **8/8 suites — 19/19 PASS** |
| **Live Integration & Edge Cases** | Jest + Supertest + Docker | `pnpm test:integration` | PostgreSQL 16 + Prisma + Redis 7.4 + Garage S3 + REST `/api/v1` + Concurrency / Security Edge Cases | **4/4 kịch bản lớn PASS** |
| **Full-Stack E2E** | Playwright (Chromium) | `pnpm test:e2e` | Toàn bộ luồng Khách hàng + Thanh toán Mock + Phân quyền RBAC/IDOR + Admin CRUD & Upload WebP qua Nginx `127.0.0.1:8080` | **3/3 hành trình PASS** |
| **Visual Regression** | Playwright (3 viewports) | `pnpm --filter @webshop/frontend exec playwright test e2e/visual-regression.spec.ts` | Chụp 60 màn hình (`1440px`, `768px`, `390px`) & đối chiếu Computed CSS Design Tokens với baseline WebShop 1.0 | **60/60 ảnh — 100% Token Parity PASS** |

---

## 2. Chi Tiết Các Tầng Kiểm Thử

### 2.1. Unit Tests (`packages/shared-utils` & `apps/backend/src/**/*.spec.ts`)
- **`shared-utils` (`3 tests`)**: Chuẩn hóa tiếng Việt bỏ dấu (kể cả `đ/Đ`), định dạng tiền tệ USD tương thích UI cũ, quy đổi USD sang VND & đơn vị nhỏ nhất của VNPay (`× 100`) không sai số dấu phẩy động.
- **`AuthService` (`auth.service.spec.ts`)**: Băm và xác thực mật khẩu Argon2id, chặn đăng nhập tài khoản yêu cầu đặt lại mật khẩu (`requiresPasswordReset`), thu hồi session trên Redis, luồng token đặt lại mật khẩu dùng đúng một lần (SHA-256).
- **`ProductsService` (`products.service.spec.ts`)**: Tìm kiếm tiếng Việt không dấu, phân trang phía server, cơ chế Redis Cache-Aside và xóa cache tự động khi CRUD.
- **`CartService` & `WishlistService`**: Thêm/tăng/giảm/xóa giỏ hàng lưu PostgreSQL, kiểm tra giới hạn tồn kho thực tế, toggle danh sách yêu thích idempotent.
- **`OrdersService` (`orders.service.spec.ts`)**: Tạo đơn `PENDING` nguyên tử, phát hiện thay đổi giá sản phẩm trước khi thanh toán (`409 Conflict`), chặn vượt tồn kho và chặn truy cập đơn hàng của người dùng khác (IDOR).
- **`PaymentsService` (`payments.service.spec.ts`)**: Ký và xác thực chữ ký HMAC-SHA512 chuẩn VNPay, từ chối chữ ký giả mạo/sai số tiền, đảm bảo tính **idempotent** khi nhận callback/IPN trùng lặp, tự động hoàn tồn kho khi thanh toán thất bại.
- **`MediaService` & `ImageProcessingService` (`media.service.spec.ts`)**: Phát hiện tệp giả mạo qua magic bytes, nén biến thể WebP (`detail` + `thumbnail`) không làm méo tỷ lệ, khử trùng lặp bằng SHA-256 và **tự động rollback xóa object trên Garage** khi giao dịch ghi PostgreSQL gặp sự cố.

### 2.2. Integration & Edge-Case Tests (`apps/backend/test/app.e2e-spec.ts`)
Thực thi trực tiếp trên PostgreSQL, Redis và Garage thật (sử dụng dữ liệu kiểm thử cô lập, không phá hủy dữ liệu gốc):
1. **Kiểm tra sức khỏe liên dịch vụ**: Xác nhận kết nối sống tới PostgreSQL, Redis và Garage S3 qua `/api/v1/health`.
2. **Bảo mật CSRF & RBAC**: Từ chối request thay đổi dữ liệu thiếu `X-CSRF-Token` (`403`), chặn tài khoản `CUSTOMER` gọi API quản trị sản phẩm/dashboard (`403`).
3. **Edge Cases Media & Tìm kiếm**: Từ chối tệp `.exe`/text đổi đuôi `.png`, xác nhận hai lần upload cùng một bức ảnh tái sử dụng chung `Media ID` nhờ SHA-256 deduplication, tìm kiếm từ khóa không dấu trả đúng sản phẩm tiếng Việt có dấu.
4. **Edge Cases Giao dịch đồng thời & Toàn vẹn đơn hàng**:
   - **Hai khách hàng mua sản phẩm cuối cùng cùng lúc (`Promise.all`)**: Nhờ câu lệnh trừ kho nguyên tử (`UPDATE ... WHERE quantity >= requested`), đúng 1 người đặt thành công và người còn lại nhận `400 Bad Request` (tuyệt đối không âm kho / overselling).
   - **Giá sản phẩm thay đổi ngay trước thời điểm Checkout**: Backend phát hiện chênh lệch với giá lúc bỏ vào giỏ và yêu cầu xác nhận giá mới (`409 Conflict`).
   - **Kiểm tra IDOR**: Khách hàng A truy cập đơn hàng của Khách hàng B bị chặn với `403 Forbidden`.
   - **Tính đúng doanh thu Dashboard**: Xác nhận `DashboardService` chỉ cộng doanh thu khi đơn hàng chuyển sang trạng thái `PAID`.

### 2.3. Playwright Full-Stack E2E (`apps/frontend/e2e/webshop-e2e.spec.ts`)
Chạy trình duyệt thật đi qua cổng hợp nhất **Nginx (`http://127.0.0.1:8080`)**:
- **Hành trình 1**: Đăng ký tài khoản mới -> Đăng nhập -> Tìm kiếm không dấu (`dong ho`) -> Xem chi tiết sản phẩm -> Toggle Wishlist -> Kiểm tra trang `/favorites`.
- **Hành trình 2**: Thêm nhiều sản phẩm vào giỏ -> Tăng số lượng -> Xóa từng mặt hàng -> Checkout -> Giả lập **Thanh toán Thất bại (`24`)** (hoàn kho) -> Đặt lại & **Thanh toán Thành công (`00`)** trên cổng Mock -> Kiểm tra Lịch sử đơn hàng (`/order/list`) & Chi tiết đơn hàng (`/order/detail/:id`) -> Xác nhận chặn quyền `/admin` và API của người khác (`403`).
- **Hành trình 3**: Đăng nhập `admin` -> Kiểm tra số liệu doanh thu thực trên Admin Dashboard -> Tạo & xóa Danh mục -> Tạo Sản phẩm kèm **upload ảnh PNG được Sharp chuyển sang `image/webp` lưu vào Garage** và xác thực stream ảnh trả về `200 OK` (`Content-Type: image/webp`).

### 2.4. Playwright Visual Regression (`apps/frontend/e2e/visual-regression.spec.ts`)
- Chụp tự động **60 ảnh giao diện WebShop 2.0** (20 màn hình × 3 viewport: Desktop `1440×900`, Tablet `768×1024`, Mobile `390×844`) và xuất báo cáo `docs/visual-baseline/v2-comparison-report.json`.
- Kiểm tra tự động bằng assertions toàn bộ Computed CSS Tokens của Storefront (`Poppins`, `#8a8a8a`, `#ffffff`, `#f6f7f8`, `#f76b6a`) và Admin (`Be Vietnam Pro`, `#f5f5f5`, sidebar `240px`, topbar `70px`) khớp 100% với `docs/visual-baseline/legacy-baseline-manifest.json`.
