# Tài Liệu Tham Chiếu RESTful API (`/api/v1`)

Toàn bộ API của **Julie WebShop 2.0** tuân thủ chuẩn RESTful, được phiên bản hóa dưới tiền tố `/api/v1/`, sử dụng DTO kiểm tra dữ liệu đầu vào nghiêm ngặt (`class-validator` + `ValidationPipe` với `whitelist: true, forbidNonWhitelisted: true`), gắn mã định danh truy vết `X-Request-Id` và không bao giờ trả trực tiếp Prisma Model chứa dữ liệu nhạy cảm (`passwordHash`, `tokenHash`, secret nội bộ).

Trong môi trường phát triển (`NODE_ENV !== 'production'`), tài liệu tương tác **Swagger / OpenAPI** được cung cấp tự động tại `/api/docs`.

---

## 1. Quy Chuẩn Phản Hồi Chung (Response Envelope)

### Phản hồi thành công (`200 OK` / `201 Created`)
```json
{
  "success": true,
  "data": { ... },
  "requestId": "6f8a0c2c-91b7-4e92-8c1a-3b5c4d2e1f90"
}
```
> *Lưu ý*: Các endpoint truyền tải luồng nhị phân hoặc điều hướng HTTP như `GET /api/v1/media/:id` và `GET /api/v1/payments/vnpay/return` sử dụng `@RawResponse()` để trả trực tiếp byte stream (`image/webp`) kèm `ETag`/`Cache-Control` hoặc `302 Found`.

### Phản hồi lỗi chuẩn hóa (`AllExceptionsFilter`)
```json
{
  "success": false,
  "statusCode": 403,
  "error": "Forbidden",
  "message": "Bạn không có quyền truy cập tài nguyên này.",
  "requestId": "6f8a0c2c-91b7-4e92-8c1a-3b5c4d2e1f90",
  "timestamp": "2026-12-27T06:00:00.000Z",
  "path": "/api/v1/dashboard/summary"
}
```

### Xác thực & Bảo vệ CSRF
- Phiên đăng nhập lưu trên **Redis** và gắn qua cookie `HttpOnly` (`webshop.sid`, `SameSite=Lax`, được ký HMAC-SHA256).
- Mọi request thay đổi trạng thái (`POST`, `PUT`, `PATCH`, `DELETE`) khi người dùng đang có phiên cookie **bắt buộc** đính kèm header `X-CSRF-Token` (nhận từ `GET /api/v1/auth/me` hoặc phản hồi đăng nhập).

---

## 2. Danh Mục Endpoint Theo Phân Hệ

### 2.1. Health (`/api/v1/health`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/health` | Public | Kiểm tra trạng thái sống của Backend, PostgreSQL, Redis và Garage Object Storage. |

### 2.2. Authentication (`/api/v1/auth`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/auth/me` | Public | Trả về trạng thái phiên hiện tại (`authenticated`, `user`, `csrfToken`, cờ cấu hình OAuth). |
| `POST` | `/api/v1/auth/register` | Public | Đăng ký tài khoản khách hàng mới (băm mật khẩu bằng **Argon2id**, gán quyền `CUSTOMER`). |
| `POST` | `/api/v1/auth/login` | Public | Đăng nhập, chống brute-force qua Redis Rate Limiter, khởi tạo session Redis & cookie `HttpOnly`. |
| `POST` | `/api/v1/auth/logout` | Auth | Thu hồi session hiện tại khỏi Redis và xóa cookie. |
| `POST` | `/api/v1/auth/logout-all` | Auth | Thu hồi toàn bộ các phiên đăng nhập đang hoạt động của tài khoản. |
| `POST` | `/api/v1/auth/forgot-password` | Public | Sinh token đặt lại mật khẩu dùng một lần (lưu băm SHA-256 có thời hạn) và gửi qua SMTP / `ConsoleMailAdapter`. |
| `POST` | `/api/v1/auth/reset-password` | Public | Xác minh token một lần, cập nhật mật khẩu Argon2id mới và thu hồi các phiên cũ. |
| `POST` | `/api/v1/auth/change-password` | Auth | Đổi mật khẩu khi đã đăng nhập (kiểm tra mật khẩu hiện tại). |
| `GET` | `/api/v1/auth/google` | Public | Khởi tạo luồng Google OAuth2 (chỉ hoạt động khi `GOOGLE_OAUTH_ENABLED=true`). |
| `GET` | `/api/v1/auth/google/callback` | Public | Callback xác thực Google OAuth2 và tạo phiên Redis. |

### 2.3. Users, Roles & Permissions (`/api/v1/users`, `/api/v1/roles`, `/api/v1/permissions`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/users/profile` | Auth | Xem hồ sơ cá nhân của chính tài khoản đang đăng nhập. |
| `PATCH` | `/api/v1/users/profile` | Auth | Cập nhật họ tên, email hoặc ảnh đại diện của chính mình. |
| `GET` | `/api/v1/users` | `ADMIN`, `STAFF` | Danh sách khách hàng & nhân sự (có phân trang, tìm kiếm; `?staffOnly=true` cho ma trận phân quyền). Tuyệt đối không trả cột mật khẩu. |
| `POST` | `/api/v1/users` | `ADMIN` | Tạo người dùng mới từ trang quản trị. |
| `PUT` / `PATCH` | `/api/v1/users/:id` | `ADMIN` | Cập nhật thông tin tài khoản người dùng. |
| `DELETE` | `/api/v1/users/:id` | `ADMIN` | Soft-delete hoặc xóa an toàn tài khoản (không làm mất lịch sử đơn hàng, chặn tự xóa chính mình). |
| `GET` | `/api/v1/roles` | `ADMIN`, `STAFF` | Danh sách vai trò (`ADMIN`/`DIRE`, `STAFF`/`STAF`, `CUSTOMER`/`CUST`). |
| `GET` | `/api/v1/roles/authorities` | `ADMIN` | Lấy ma trận gán quyền người dùng – vai trò cho màn hình Admin Authorities. |
| `POST` | `/api/v1/roles/authorities` | `ADMIN` | Cấp vai trò cho người dùng và ghi Audit Log. |
| `DELETE` | `/api/v1/roles/authorities/:userRoleId` | `ADMIN` | Thu hồi vai trò (chặn tự thu hồi quyền `ADMIN` cuối cùng của chính mình). |
| `GET` | `/api/v1/permissions` | `ADMIN` | Danh sách toàn bộ quyền chi tiết (RBAC permissions). |

### 2.4. Categories & Products (`/api/v1/categories`, `/api/v1/products`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/categories` | Public | Danh sách danh mục kèm số lượng sản phẩm (sử dụng Redis Cache-Aside). |
| `GET` | `/api/v1/categories/:id` | Public | Chi tiết một danh mục theo mã (`1000`..`1007`). |
| `POST` | `/api/v1/categories` | `ADMIN`, `STAFF` | Tạo mới danh mục và xóa cache liên quan. |
| `PUT` / `PATCH` | `/api/v1/categories/:id` | `ADMIN`, `STAFF` | Cập nhật danh mục và xóa cache. |
| `DELETE` | `/api/v1/categories/:id` | `ADMIN`, `STAFF` | Xóa an toàn danh mục (chặn xóa khi còn sản phẩm đang hoạt động). |
| `GET` | `/api/v1/products` | Public | Danh sách sản phẩm hỗ trợ `page`, `limit`, `categoryId`, `keyword` (tìm kiếm tiếng Việt không dấu qua `normalized_name` + `pg_trgm`), `available`, `sort`. |
| `GET` | `/api/v1/products/:id` | Public | Chi tiết sản phẩm kèm biến thể ảnh và danh sách sản phẩm cùng danh mục (`relatedProducts`). |
| `POST` | `/api/v1/products` | `ADMIN`, `STAFF` | Thêm sản phẩm mới, ghi nhận giao dịch nhập kho ban đầu và xóa cache. |
| `PUT` / `PATCH` | `/api/v1/products/:id` | `ADMIN`, `STAFF` | Cập nhật sản phẩm, điều chỉnh tồn kho an toàn và xóa cache. |
| `DELETE` | `/api/v1/products/:id` | `ADMIN`, `STAFF` | Xóa mềm (`deleted_at`) nếu sản phẩm đã từng phát sinh đơn hàng để bảo toàn lịch sử giao dịch. |

### 2.5. Media & Garage Object Storage (`/api/v1/media`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/v1/media/upload?purpose=PRODUCT\|CATEGORY\|AVATAR` | Auth (`ADMIN`/`STAFF` cho catalog) | Kiểm tra magic bytes, giới hạn pixel, xoay EXIF, tối ưu sang WebP bằng **Sharp**, khử trùng lặp SHA-256 và lưu vào **Garage**. |
| `GET` | `/api/v1/media/:id?variant=detail\|thumbnail\|avatar` | Public (Catalog) / Owner+Admin (Avatar/Doc) | Stream ảnh từ Garage kèm `ETag` (`304 Not Modified`). Ảnh sản phẩm cho phép cache công khai; ảnh tài khoản & tài liệu riêng tư kiểm tra quyền sở hữu và cấm cache công cộng. |
| `DELETE` | `/api/v1/media/:id` | `ADMIN`, `STAFF` | Xóa ảnh khỏi Garage (chỉ cho phép khi không còn sản phẩm/danh mục/tài khoản nào tham chiếu). |

### 2.6. Cart & Wishlist (`/api/v1/cart`, `/api/v1/wishlist`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `GET` | `/api/v1/cart` | Auth | Lấy giỏ hàng từ PostgreSQL của chính người dùng trong session (kèm tổng số lượng & tổng tiền tính bằng Decimal). |
| `POST` | `/api/v1/cart/items` | Auth | Thêm sản phẩm vào giỏ hàng (kiểm tra trạng thái kinh doanh và tồn kho thực tế). |
| `PATCH` | `/api/v1/cart/items/:productId` | Auth | Cập nhật số lượng (`quantity = 0` tự động xóa dòng sản phẩm). |
| `DELETE` | `/api/v1/cart/items/:productId` | Auth | Xóa một sản phẩm khỏi giỏ hàng. |
| `DELETE` | `/api/v1/cart` | Auth | Xóa toàn bộ giỏ hàng của người dùng hiện tại. |
| `GET` | `/api/v1/wishlist` | Auth | Lấy danh sách sản phẩm yêu thích từ PostgreSQL. |
| `POST` | `/api/v1/wishlist/:productId/toggle` | Auth | Thêm hoặc bỏ yêu thích sản phẩm (toggle idempotent). |
| `DELETE` | `/api/v1/wishlist/:productId` | Auth | Xóa sản phẩm khỏi danh sách yêu thích. |

### 2.7. Orders, Payments & Dashboard (`/api/v1/orders`, `/api/v1/payments`, `/api/v1/dashboard`)
| Method | Endpoint | Quyền | Mô tả |
| :--- | :--- | :---: | :--- |
| `POST` | `/api/v1/orders/checkout` | Auth | Đọc giỏ hàng từ DB, kiểm tra biến động giá & tồn kho nguyên tử, giữ tồn kho có thời hạn, tạo đơn `PENDING`, lưu snapshot giá/tên sản phẩm và sinh URL thanh toán. |
| `GET` | `/api/v1/orders/my` | Auth | Lịch sử đơn hàng của chính khách hàng đang đăng nhập. |
| `GET` | `/api/v1/orders/:id` | Owner / `ADMIN` / `STAFF` | Chi tiết đơn hàng (bắt buộc kiểm tra quyền sở hữu tài nguyên chống IDOR). |
| `GET` | `/api/v1/orders` | `ADMIN`, `STAFF` | Danh sách quản lý đơn hàng toàn hệ thống có phân trang. |
| `PATCH` | `/api/v1/orders/:id/status` | `ADMIN`, `STAFF` | Cập nhật trạng thái vận hành đơn hàng và ghi Audit Log. |
| `GET` | `/api/v1/payments/vnpay/return` | Public (Signed) | Xác thực chữ ký HMAC-SHA512 VNPay Return URL, đối chiếu số tiền/mã tham chiếu idempotent và chuyển hướng về `/payment/success` hoặc `/payment/failed`. |
| `GET` | `/api/v1/payments/vnpay/ipn` | Public (Signed) | Webhook IPN chuẩn VNPay với khóa dòng `SELECT ... FOR UPDATE` chống xử lý trùng lặp. |
| `GET` | `/api/v1/payments/mock/:txnRef` | Owner | Lấy thông tin giao dịch trên cổng Mock Payment (chỉ bật trong môi trường local dev/test). |
| `POST` | `/api/v1/payments/mock/:txnRef/complete` | Owner | Hoàn tất thanh toán giả lập (`SUCCESS` hoặc `FAILED`) phục vụ kiểm thử end-to-end không phát sinh giao dịch thật. |
| `GET` | `/api/v1/dashboard/summary` | `ADMIN`, `STAFF` | Thống kê tổng quan Admin Dashboard (doanh thu thực tính từ các đơn hàng `PAID` hợp lệ, không tính giá trị hàng tồn kho) và gửi kèm chuỗi thời gian biểu đồ 7 ngày. |
| `POST` | `/api/v1/notifications/contact` | Public | Ghi nhận biểu mẫu liên hệ từ trang `/contact`. |

---

## 3. Ánh Xạ Endpoint Cũ (Spring Boot) Sang Endpoint Mới (NestJS)

| Endpoint cũ (WebShop 1.0) | Endpoint mới (WebShop 2.0) | Cải tiến kiến trúc & bảo mật |
| :--- | :--- | :--- |
| `GET /rest/auth/authentication` | `GET /api/v1/auth/me` | Loại bỏ hoàn toàn việc trả chuỗi `Basic Base64(username:password)` về trình duyệt. |
| `GET /rest/products` | `GET /api/v1/products` | Phân trang & tìm kiếm không dấu tại Backend thay vì tải toàn bộ bảng về client. |
| `POST/PUT/DELETE /rest/products/**` | `POST/PUT/PATCH/DELETE /api/v1/products/**` | Bắt buộc RBAC (`ADMIN`/`STAFF`) + CSRF + Audit Log (bản cũ để `permitAll()`). |
| `GET/POST/PUT/DELETE /rest/categories/**` | `GET/POST/PUT/PATCH/DELETE /api/v1/categories/**` | Tích hợp Redis Cache-Aside + bảo vệ quyền ghi `ADMIN`/`STAFF`. |
| `GET/POST/PUT/DELETE /rest/customers/**` | `GET/POST/PUT/PATCH/DELETE /api/v1/users/**` | Ẩn hoàn toàn password hash, băm Argon2id, kiểm tra RBAC. |
| `GET/POST/DELETE /rest/authorities/**` | `GET/POST/DELETE /api/v1/roles/authorities/**` | Chỉ cho phép `ADMIN` thay vì mọi user đã đăng nhập như bản cũ. |
| `POST /rest/upload/images` | `POST /api/v1/media/upload` | Thay Cloudinary bằng Sharp WebP + Garage tự host + kiểm tra magic bytes. |
| `GET/POST/PUT/DELETE /rest/cart/**` | `GET/POST/PATCH/DELETE /api/v1/cart/**` | Lấy `userId` từ Redis Session thay vì tin tưởng `username` truyền trên URL. |
| `GET/POST /api/favorites/**` | `GET/POST/DELETE /api/v1/wishlist/**` | Lấy `userId` từ Session đã xác thực, lưu bền vững trong PostgreSQL. |
| `POST /vnpay/create-payment` + `POST /rest/orders/create-from-payment` | `POST /api/v1/orders/checkout` + `/api/v1/payments/**` | Loại bỏ lỗ hổng tạo đơn từ `sessionStorage` sau thanh toán; tạo đơn `PENDING` và giữ tồn kho nguyên tử tại Backend trước khi thanh toán. |
| `GET /rest/dashboard/recent-activity` | `GET /api/v1/dashboard/summary` | Khắc phục lỗi tính doanh thu từ tồn kho (`price * quantity`), truy vấn doanh thu đơn `PAID` thật. |
