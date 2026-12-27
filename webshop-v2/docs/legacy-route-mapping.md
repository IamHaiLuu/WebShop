# Ánh Xạ Đường Dẫn & API (Legacy Route Mapping)

Tài liệu này quy định chi tiết việc bảo toàn toàn bộ URL giao diện của WebShop 1.0 sang Next.js App Router và ánh xạ toàn bộ REST API cũ (`/rest/**`, `/vnpay/**`, `/auth/**`) sang chuẩn RESTful `/api/v1/**` của NestJS.

---

## 1. Storefront & Customer Pages (Next.js Route Groups)

| URL gốc (WebShop 1.0) | Nguồn xử lý cũ | URL mới (WebShop 2.0 — Next.js) | Cơ chế tương thích URL cũ |
| :--- | :--- | :--- | :--- |
| `/` | `HomeController.home` -> `templates/index.html` | `/` (`app/(shop)/(storefront)/page.tsx`) | Giữ nguyên `/` (hỗ trợ `?page=`, `?size=`, `?cid=`) |
| `/index` | `HomeController.home` -> `templates/index.html` | `/index` -> alias/redirect hoặc render cùng trang `/` (giữ query `?cid=&page=&size=`) | Hỗ trợ trực tiếp `/index?cid=1000` giống hệt menu cũ |
| `/product/detail/:id` | `ProductController.detail` -> `templates/product/detail.html` | `/product/detail/[id]` | Giữ nguyên 100% URL `/product/detail/:id` |
| `/search` | `HomeController.search` -> `templates/search-results.html` | `/search` (`?keyword=...&cid=...`) | Giữ nguyên 100% URL `/search` |
| `/about` | `HomeController.about` -> `templates/about.html` | `/about` | Giữ nguyên 100% URL `/about` |
| `/contact` | `HomeController.contact` -> `templates/contact.html` | `/contact` | Giữ nguyên 100% URL `/contact` |
| `/favorites` | `FavoriteController.favorites` -> `templates/favorite/list.html` | `/favorites` | Giữ nguyên 100% URL `/favorites` |
| `/cart/view` | `OrderController.cart` -> `templates/cart/view.html` | `/cart/view` | Giữ nguyên 100% URL `/cart/view` (và redirect `/cart` -> `/cart/view`) |
| `/cart/checkout` | `OrderController.checkout` -> `templates/cart/checkout.html` | `/cart/checkout` | Giữ nguyên 100% URL `/cart/checkout` |
| `/order/list` | `OrderController.list` -> `templates/order/list.html` | `/order/list` | Giữ nguyên 100% URL `/order/list` |
| `/order/detail/:id` | `OrderController.detail` -> `templates/order/detail.html` | `/order/detail/[id]` | Giữ nguyên 100% URL `/order/detail/:id` |
| `/vnpay/return` (success/failed) | `VNPayController.paymentReturn` -> `payment/success.html`, `payment/failed.html` | `/payment/success` & `/payment/failed` (Backend `/api/v1/payments/vnpay/return` xác thực xong redirect về trang kết quả) | Hỗ trợ alias `/vnpay/return` qua Nginx/Next.js chuyển tiếp an toàn |
| `/shop` (link lỗi trên slider cũ) | 404 Not Found | Redirect sang `/#products` hoặc `/search` | Sửa lỗi dead link 404 trên nút "Mua ngay" |

---

## 2. Authentication Pages

| URL gốc (WebShop 1.0) | Nguồn xử lý cũ | URL mới (WebShop 2.0 — Next.js) | Cơ chế tương thích URL cũ |
| :--- | :--- | :--- | :--- |
| `/auth/login/form` | `AuthController.logInForm` -> `templates/auth/login.html` | `/auth/login/form` (`app/(shop)/(auth)/auth/login/form/page.tsx`) | Giữ nguyên URL `/auth/login/form` và hỗ trợ alias `/auth/login` |
| `/auth/register` | `AuthController.signUpForm` -> `templates/auth/register.html` | `/auth/register` | Giữ nguyên 100% URL `/auth/register` |
| `/auth/forgot-password` | `AuthController.forgotPasswordForm` -> `templates/auth/forgot-password.html` | `/auth/forgot-password` | Giữ nguyên 100% URL `/auth/forgot-password` |
| `/auth/reset-password?token=...` | `AuthController.resetPasswordForm` -> `templates/auth/reset-password.html` | `/auth/reset-password` (`?token=...`) | Giữ nguyên 100% URL `/auth/reset-password` |
| `/auth/change-password` | `AuthController.changePasswordForm` -> `templates/auth/change-password.html` | `/auth/change-password` | Giữ nguyên 100% URL `/auth/change-password` |
| `/auth/logout` | Spring Security logout | `/auth/logout` (gọi `POST /api/v1/auth/logout` và điều hướng về `/auth/login/form`) | Giữ trải nghiệm click link Logout trên Header & Admin Topbar |
| `/auth/unauthoried` | `AuthController.unauthoried` | Redirect về `/auth/login/form?error=unauthorized` | Tương thích thông báo không có quyền truy cập |

---

## 3. Admin Panel Routes (`/admin`)

Hệ thống cũ dùng AngularJS `ngRoute` với hashbang (`#!product`, `#!category`, `#!customer`, `#!authorize`) bên trong `/admin/index.html`.
Trong WebShop 2.0 (Next.js App Router):
- Sử dụng route sạch dưới `/admin` đồng thời hỗ trợ **tự động nhận diện hash `#!...` cũ** ở client để chuyển hướng mượt sang route tương ứng:

| Route cũ (AngularJS Hash) | Route mới (Next.js App Router) | Chức năng |
| :--- | :--- | :--- |
| `/admin`, `/admin/index.html`, `/admin#!/dashboard` | `/admin` | Admin Dashboard (4 thẻ thống kê, New Customer, Total Revenue, This Week's Activity) |
| `/admin#!/product` | `/admin/products` | Quản lý sản phẩm (2 tab `EDITION` & `LISTS`) |
| `/admin#!/category` | `/admin/categories` | Quản lý danh mục (2 tab `EDITION` & `LISTS`) |
| `/admin#!/customer` | `/admin/customers` | Quản lý khách hàng/tài khoản (2 tab `EDITION` & `LISTS`) |
| `/admin#!/authorize` | `/admin/authorities` | Ma trận phân quyền vai trò (`ADMIN`, `STAFF`, `CUSTOMER`) |

---

## 4. REST API Mapping (Legacy Endpoints → NestJS `/api/v1/**`)

| Nhóm | Endpoint cũ | Endpoint mới (`/api/v1/...`) | Quyền truy cập mới |
| :--- | :--- | :--- | :--- |
| **Auth** | `POST /auth/login` | `POST /api/v1/auth/login` | Public (Rate-limited) |
| **Auth** | `POST /auth/register` | `POST /api/v1/auth/register` | Public (Rate-limited) |
| **Auth** | `GET /auth/logout` | `POST /api/v1/auth/logout` | Authenticated (CSRF protected) |
| **Auth** | `GET /rest/auth/authentication` | `GET /api/v1/auth/me` | Public/Authenticated (trả user DTO an toàn + CSRF token, **không trả password/hash**) |
| **Auth** | `POST /auth/forgot-password` | `POST /api/v1/auth/forgot-password` | Public (Rate-limited) |
| **Auth** | `POST /auth/reset-password` | `POST /api/v1/auth/reset-password` | Public (Rate-limited, single-use token) |
| **Auth** | `POST /auth/change-password` | `POST /api/v1/auth/change-password` | Authenticated (yêu cầu `currentPassword`) |
| **Auth** | `GET /oauth2/authorization/google` | `GET /api/v1/auth/google` & `/api/v1/auth/google/callback` | Public (Optional khi bật cấu hình Google OAuth2) |
| **Products** | `GET /rest/products` | `GET /api/v1/products` (`?page=&limit=&categoryId=&keyword=&available=&sort=`) | Public |
| **Products** | `GET /rest/products/{id}` | `GET /api/v1/products/:id` | Public |
| **Products** | `POST /rest/products` | `POST /api/v1/products` | `ADMIN`, `STAFF` |
| **Products** | `PUT /rest/products/{id}` | `PATCH /api/v1/products/:id` & `PUT /api/v1/products/:id` | `ADMIN`, `STAFF` |
| **Products** | `DELETE /rest/products/{id}` | `DELETE /api/v1/products/:id` (Soft delete an toàn) | `ADMIN`, `STAFF` |
| **Categories** | `GET /rest/categories` | `GET /api/v1/categories` | Public |
| **Categories** | `GET /rest/categories/{id}` | `GET /api/v1/categories/:id` | Public |
| **Categories** | `POST /rest/categories` | `POST /api/v1/categories` | `ADMIN`, `STAFF` |
| **Categories** | `PUT /rest/categories/{id}` | `PUT /api/v1/categories/:id` | `ADMIN`, `STAFF` |
| **Categories** | `DELETE /rest/categories/{id}` | `DELETE /api/v1/categories/:id` | `ADMIN`, `STAFF` |
| **Media / Upload** | `POST /rest/upload/{folder}` | `POST /api/v1/media/upload` (`folder`/`purpose`: product, category, avatar) | Authenticated (`ADMIN`/`STAFF` cho product/category; chính chủ cho avatar) |
| **Media / Serve** | Cloudinary URL trực tiếp | `GET /api/v1/media/:id` (`?variant=thumbnail\|detail\|avatar\|original`) | Public cho ảnh sản phẩm/danh mục (có HTTP Cache); kiểm tra quyền cho tài liệu riêng tư |
| **Media / Delete** | `POST /rest/upload/delete`, `DELETE /rest/upload/delete/{id}` | `DELETE /api/v1/media/:id` | `ADMIN`, `STAFF` (kiểm tra tham chiếu trước khi xóa) |
| **Users** | `GET /rest/customers` | `GET /api/v1/users` (`?page=&limit=&search=&adminOnly=`) | `ADMIN`, `STAFF` |
| **Users** | `GET /rest/customers/{id}` | `GET /api/v1/users/:id` | `ADMIN`, `STAFF` hoặc chính chủ |
| **Users** | `POST /rest/customers` | `POST /api/v1/users` | `ADMIN` |
| **Users** | `PUT/PATCH /rest/customers/{id}` | `PATCH /api/v1/users/:id` | `ADMIN` (hoặc chính chủ cập nhật hồ sơ cá nhân) |
| **Users** | `DELETE /rest/customers/{id}` | `DELETE /api/v1/users/:id` (Soft delete / deactivate, giữ lịch sử đơn) | `ADMIN` |
| **Roles & RBAC** | `GET /rest/roles` | `GET /api/v1/roles` & `GET /api/v1/permissions` | `ADMIN`, `STAFF` |
| **Authorities** | `GET /rest/authorities`, `POST`, `DELETE /{id}` | `GET /api/v1/users/authorities`, `POST /api/v1/users/:id/roles`, `DELETE /api/v1/users/:id/roles/:roleCode` | Xem: `ADMIN`, `STAFF`; Gán/Thu hồi: **Chỉ `ADMIN`** |
| **Cart** | `GET /rest/cart/{uid}` | `GET /api/v1/cart` (lấy `userId` từ Session!) | Authenticated |
| **Cart** | `POST /rest/cart/{uid}/add/{pid}` | `POST /api/v1/cart/items` (`{ productId, quantity }`) | Authenticated |
| **Cart** | `PUT /rest/cart/{uid}/update/{pid}?quantity=` | `PATCH /api/v1/cart/items/:productId` (`{ quantity }`) | Authenticated |
| **Cart** | `DELETE /rest/cart/{uid}/remove/{pid}` | `DELETE /api/v1/cart/items/:productId` | Authenticated |
| **Cart** | `DELETE /rest/cart/{uid}/clear` | `DELETE /api/v1/cart` | Authenticated |
| **Wishlist** | `GET /rest/favorites` | `GET /api/v1/wishlist` | Authenticated |
| **Wishlist** | `POST /rest/favorites/add/{pid}` | `POST /api/v1/wishlist/:productId` | Authenticated |
| **Wishlist** | `DELETE /rest/favorites/remove/{pid}` | `DELETE /api/v1/wishlist/:productId` | Authenticated |
| **Wishlist** | `POST /rest/favorites/toggle/{pid}` | `POST /api/v1/wishlist/:productId/toggle` | Authenticated |
| **Wishlist** | `GET /rest/favorites/check/{pid}` | `GET /api/v1/wishlist/:productId/check` | Public/Authenticated |
| **Orders** | `POST /rest/orders`, `POST /rest/orders/create-from-payment` | `POST /api/v1/orders/checkout` (tạo đơn `PENDING` từ DB Cart + giữ kho + khởi tạo thanh toán) | Authenticated |
| **Orders** | `GET /rest/orders/user/{username}` | `GET /api/v1/orders/my` | Authenticated (chính chủ) |
| **Orders** | `GET /rest/orders/{id}` | `GET /api/v1/orders/:id` | Authenticated (chính chủ hoặc `ADMIN`/`STAFF`) |
| **Orders (Admin)** | `GET /rest/orders`, `PUT /rest/orders/{id}/payment-status` | `GET /api/v1/orders`, `PATCH /api/v1/orders/:id/status` | `ADMIN`, `STAFF` |
| **Payments** | `POST /vnpay/create-payment`, `/vnpay/get-payment-url` | `POST /api/v1/payments/:orderId/initiate` | Authenticated (chính chủ đơn hàng) |
| **Payments** | `GET /vnpay/return` | `GET /api/v1/payments/vnpay/return` | Public callback (xác minh chữ ký HMAC-SHA512) |
| **Payments** | `POST /vnpay/ipn` | `GET\|POST /api/v1/payments/vnpay/ipn` | Public webhook VNPay (xác minh HMAC-SHA512 + Idempotency) |
| **Payments (Dev)** | *(Chưa có)* | `POST /api/v1/payments/mock/:paymentId/complete` | Chỉ bật khi `PAYMENT_MOCK_ENABLED=true` trong môi trường dev/test |
| **Dashboard** | Admin gọi rời rạc `/rest/products`, `/rest/categories`, `/rest/customers` | `GET /api/v1/dashboard/summary` | `ADMIN`, `STAFF` |
| **Health** | Spring Actuator / `/rest/cache/test-connection` | `GET /api/v1/health` | Public (liveness) / Chi tiết cho `ADMIN` |
