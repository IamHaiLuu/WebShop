# Bảng Ánh Xạ Chức Năng (Feature Mapping — WebShop 1.0 → WebShop 2.0)

Mỗi chức năng được phân loại theo đúng 6 nhóm chuẩn:
- **Existing Feature**: Tính năng đang có trong mã nguồn gốc (tham chiếu đối chứng).
- **Migrated Feature**: Chuyển đổi sang công nghệ mới, giữ nguyên hành vi và giao diện.
- **Refactored Feature**: Giữ nguyên mục đích nghiệp vụ & UI nhưng tái cấu trúc luồng kỹ thuật bên dưới để đảm bảo kiến trúc, hiệu năng hoặc khả năng tự host.
- **Fixed Legacy Issue**: Khắc phục lỗi nghiệp vụ hoặc lỗ hổng bảo mật của hệ thống cũ.
- **Optional Enhancement**: Cải tiến nhỏ hợp lệ (responsive, loading/empty/error states, validation, adapter tùy chọn) không làm thay đổi thiết kế gốc.
- **Not Implemented**: Tính năng ngoài phạm vi hoặc được mô tả sai trong README cũ và không tự ý thêm vào để tránh phình hệ thống.

---

## 1. Phân Hệ Khách Hàng (Storefront & Customer Account)

| STT | Chức năng gốc (WebShop 1.0) | Phân loại | Module mới (WebShop 2.0) | Chi tiết chuyển đổi & Cải tiến |
| :-: | :--- | :--- | :--- | :--- |
| 1 | Trang chủ: Hero Slider 2 slide, Lưới "Sản phẩm mới" phân trang (10 sp/trang), 3 ô tiện ích, Brand Logo Slider | **Migrated Feature** | Frontend `(storefront)/page.tsx` + Backend `ProductsModule`, `CategoriesModule` | Chuyển Swiper/HTML sang React Components, giữ nguyên layout, CSS, ảnh banner, font `Poppins`, màu `#f76b6a`; sửa nút `"Mua ngay"` trên slider cuộn/điều hướng hợp lệ tới danh sách sản phẩm thay vì `/shop` (404). |
| 2 | Header: Logo Julie, Menu (`Home`, `Category` dropdown, `About`, `Contact`), Search popover, Favorites icon, Mini-cart dropdown, Account menu, Sticky Headroom, Mobile Off-canvas menu | **Migrated Feature** | Frontend `components/layout/StorefrontHeader.tsx` | Thay jQuery Headroom + SlickNav + AngularJS `cart` bằng React hooks + TanStack Query, giữ 100% cấu trúc DOM & class CSS. |
| 3 | Lọc sản phẩm theo Danh mục (`/?cid=...` & `/index?cid=...`) | **Migrated Feature** | Frontend `(storefront)` + Backend `GET /api/v1/products?categoryId=...` | Phân trang tại Backend, cache danh mục trên Redis. |
| 4 | Tìm kiếm sản phẩm theo từ khóa & danh mục (`/search?keyword=...&cid=...`) | **Fixed Legacy Issue** | Frontend `(storefront)/search` + Backend `ProductsModule` | Khắc phục lỗi SQL cũ không tìm được tên sản phẩm tiếng Việt có dấu bằng PostgreSQL `unaccent` + `ILIKE` / `pg_trgm`. |
| 5 | Chi tiết sản phẩm (`/product/detail/:id`): Ảnh zoom/lightbox, thông tin giá/danh mục, sao đánh giá tĩnh, nút Add to wishlist, nút Add to cart, tab Description/Reviews giao diện gốc, slider Related Products | **Migrated Feature** | Frontend `(storefront)/product/detail/[id]` + Backend `GET /api/v1/products/:id` | Giữ nguyên giao diện, giới hạn truy vấn Related Products hợp lý tại Backend, hiển thị rõ trạng thái tồn kho. |
| 6 | Trang Giới thiệu (`/about`) & Liên hệ (`/contact`) | **Migrated Feature** | Frontend `(storefront)/about`, `(storefront)/contact` + Backend `NotificationsModule` | Bảo toàn 100% nội dung và bố cục; form Liên hệ có xử lý gửi phản hồi hợp lệ tại Backend thay vì submit lỗi như bản cũ. |
| 7 | Đăng ký tài khoản (`/auth/register`) | **Fixed Legacy Issue** | Frontend `(auth)/auth/register` + Backend `AuthModule`, `UsersModule` | Hash mật khẩu bằng **Argon2id**, tự động gán role `CUSTOMER` trong bảng `user_roles` (bản cũ quên tạo bản ghi `Authorities`), validate bằng Zod + `class-validator`. |
| 8 | Đăng nhập & Đăng xuất (`/auth/login/form`, `/auth/logout`) + Ghi nhớ đăng nhập | **Refactored Feature** | Frontend `(auth)/auth/login/form` + Backend `AuthModule` (Redis Session) | Chuyển sang Server-side Session lưu trên Redis + Cookie `HttpOnly`, `SameSite=Lax`, `Secure` (khi HTTPS); bỏ cơ chế lộ `Basic Base64` token. |
| 9 | Đăng nhập Google OAuth2 (`/oauth2/authorization/google`) | **Refactored Feature** | Backend `AuthModule` (Optional Google OAuth2 Adapter) | Cấu hình tùy chọn qua biến môi trường. Khi chưa cấu hình credentials, ứng dụng vẫn chạy bình thường và thông báo rõ chế độ chưa bật OAuth2. |
| 10 | Quên mật khẩu & Đặt lại mật khẩu (`/auth/forgot-password`, `/auth/reset-password`) | **Fixed Legacy Issue** | Frontend `(auth)` + Backend `AuthModule`, `NotificationsModule` | Dùng bảng `password_reset_tokens` có hash SHA-256, thời hạn 30 phút, chỉ dùng 1 lần. Hỗ trợ SMTP thật khi có cấu hình hoặc `ConsoleMailAdapter` ghi log an toàn khi chạy local offline. |
| 11 | Đổi mật khẩu (`/auth/change-password`) | **Fixed Legacy Issue** | Frontend `(auth)/auth/change-password` + Backend `POST /api/v1/auth/change-password` | Bắt buộc đăng nhập, xác minh mật khẩu hiện tại (`currentPassword`) trước khi cập nhật mật khẩu mới và thu hồi các phiên khác. |
| 12 | Giỏ hàng (`/cart/view` & Mini-cart): Xem, Thêm, Tăng/Giảm số lượng, Xóa 1 món, Xóa toàn bộ, Tính tổng | **Fixed Legacy Issue** | Frontend `features/cart` + Backend `CartModule` | Lưu PostgreSQL (`carts`, `cart_items`), xác định user từ Session (chặn IDOR `/rest/cart/{customerId}`), kiểm tra `available` và tồn kho `quantity` tại Backend. |
| 13 | Danh sách yêu thích (`/favorites`): Xem, Thêm, Xóa, Toggle trái tim trên Product Card & Product Detail | **Migrated Feature** | Frontend `features/wishlist` + Backend `WishlistModule` | Lưu PostgreSQL (`wishlist_items`) với `UNIQUE(user_id, product_id)`, đồng bộ tức thời trạng thái icon trái tim qua TanStack Query. |
| 14 | Thanh toán Checkout (`/cart/checkout`) | **Fixed Legacy Issue** | Frontend `features/checkout` + Backend `OrdersModule`, `PaymentsModule`, `InventoryModule` | **Loại bỏ hoàn toàn luồng `sessionStorage` + `TEMP_` nguy hiểm**. Backend tạo đơn `PENDING` trong transaction, giữ tồn kho nguyên tử (atomic stock reservation), snapshot giá & tên sản phẩm, tạo bản ghi `payments` rồi mới sinh URL thanh toán. |
| 15 | Cổng thanh toán VNPay & Kết quả thanh toán (`/payment/success`, `/payment/failed`) | **Refactored Feature** | Backend `PaymentsModule` (`VNPayPaymentProvider` + `MockPaymentProvider`) + Frontend `payment/*` | Áp dụng Strategy/Adapter Pattern: hỗ trợ VNPay Sandbox (xác minh HMAC-SHA512, số tiền, mã tham chiếu, idempotency chống callback trùng) và `MockPaymentProvider` cho môi trường local không cần credentials VNPay. Lưu rõ tỷ giá quy đổi USD -> VND khi thanh toán VNPay. |
| 16 | Lịch sử đơn hàng (`/order/list`) & Chi tiết đơn hàng (`/order/detail/:id`) | **Fixed Legacy Issue** | Frontend `features/orders` + Backend `OrdersModule` | Giữ nguyên giao diện bảng xanh lá `bg-success` đặc trưng; bổ sung kiểm tra quyền sở hữu (Customer chỉ xem được đơn của chính mình). |

---

## 2. Phân Hệ Quản Trị (Admin Panel — `/admin`)

| STT | Chức năng gốc (WebShop 1.0) | Phân loại | Module mới (WebShop 2.0) | Chi tiết chuyển đổi & Cải tiến |
| :-: | :--- | :--- | :--- | :--- |
| 17 | Layout Admin: Sidebar cố định bên trái (`Dashboard`, `Products`, `Categories`, `Customers`, `Authorities`), Topbar tím `#605daf`, Avatar menu Logout, Footer | **Migrated Feature** | Frontend `(admin)/admin/layout.tsx` | Tách Root Layout riêng cho Admin để cô lập hoàn toàn CSS (`Be Vietnam Pro`, `/assetss/css/style.css`), chặn truy cập ngay từ Server/Middleware và Backend Guard cho role `ADMIN`, `STAFF`. |
| 18 | Admin Dashboard: 4 thẻ thống kê (`Products`, `Categories`, `Customer`, `Revenue`), khối `New Customer`, `Total Revenue`, `This Week's Activity` | **Fixed Legacy Issue** | Frontend `features/dashboard` + Backend `DashboardModule` | **Sửa lỗi tính doanh thu**: Tính `Revenue` từ tổng tiền các đơn hàng đã thanh toán hợp lệ (`paymentStatus = PAID`), không tính theo `price * quantity` tồn kho. Hiển thị hoạt động thực từ `AuditLogs` / đơn hàng gần đây trong khung `This Week's Activity` theo đúng layout gốc. |
| 19 | Quản lý Sản phẩm (Tab `EDITION` & `LISTS`): Thêm, Sửa, Xóa, Upload ảnh, Phân trang, Tìm kiếm không dấu | **Fixed Legacy Issue** | Frontend `(admin)/admin/products` + Backend `ProductsModule`, `MediaModule` | Giữ nguyên bố cục 2 tab `EDITION`/`LISTS`; **bổ sung ô nhập `Quantity` (Số lượng tồn kho)** bị thiếu trên form cũ theo đúng style `.form-group.row`; dùng soft-delete / bảo vệ khóa ngoại để xóa sản phẩm không làm mất lịch sử đơn hàng cũ. |
| 20 | Quản lý Danh mục (Tab `EDITION` & `LISTS`): Thêm, Sửa, Xóa, Tìm kiếm, Phân trang | **Migrated Feature** | Frontend `(admin)/admin/categories` + Backend `CategoriesModule` | Bảo toàn mã danh mục 4 ký tự (`1000`..`1007`) và khả năng tự sinh mã tiếp theo; ngăn xóa cứng danh mục đang có sản phẩm/đơn hàng. |
| 21 | Quản lý Khách hàng (Tab `EDITION` & `LISTS`): Xem, Thêm, Sửa, Xóa, Upload avatar | **Fixed Legacy Issue** | Frontend `(admin)/admin/customers` + Backend `UsersModule` | Giữ nguyên bố cục bảng và form; **loại bỏ việc hiển thị mật khẩu plaintext** trong bảng (hiển thị `••••••••` an toàn), hash mật khẩu mới bằng Argon2id, ghi `AuditLog`. |
| 22 | Quản lý Phân quyền (`Authorities`): Ma trận checkbox gán/thu hồi vai trò cho từng user | **Fixed Legacy Issue** | Frontend `(admin)/admin/authorities` + Backend `RolesModule`, `PermissionsModule` | Chỉ `ADMIN` (`DIRE` cũ) mới có quyền thay đổi vai trò quản trị; ngăn Admin tự xóa quyền `ADMIN` cuối cùng của hệ thống; ghi `AuditLog` mọi thao tác cấp/thu hồi quyền. |
| 23 | Upload & Quản lý Hình ảnh (thay thế Cloudinary) | **Refactored Feature** | Backend `StorageModule` (`GarageStorageProvider`) + `MediaModule` (`Sharp`) | Thay thế hoàn toàn Cloudinary bằng **Garage Object Storage** (S3-compatible self-hosted) + **Sharp** tự động kiểm tra định dạng, xoay EXIF, chống trùng SHA-256, tạo ảnh WebP (`thumbnail` 400px, `detail` 1600px, `avatar` 512px). |
| 24 | Các API Quản lý Đơn hàng (`/rest/orders/**` -> `/api/v1/orders/**`) | **Fixed Legacy Issue** | Backend `OrdersModule` | Bảo toàn và bảo mật toàn bộ API xem danh sách đơn, lọc theo trạng thái, xem chi tiết, cập nhật trạng thái đơn cho `ADMIN`/`STAFF` (không tự ý thêm menu lạ vào Sidebar Admin khi chưa được yêu cầu). |
| 25 | Giám sát sức khỏe hệ thống & Cache | **Refactored Feature** | Backend `HealthModule` (`/api/v1/health`) | Thay thế `CacheRestController` nguy hiểm (lộ toàn bộ keys Redis ra public) bằng endpoint Healthcheck chuẩn cho PostgreSQL, Redis, Garage và quản trị cache nội bộ có phân quyền `ADMIN`. |

---

## 3. Các Chức Năng Không Triển Khai / Ngoài Phạm Vi (`Not Implemented`)

Theo đúng yêu cầu mục 5 và mục 9, các tính năng dưới đây **không tồn tại thực sự trong hệ thống cũ** hoặc nằm ngoài phạm vi migration nên không tự ý thêm:

| Chức năng | Trạng thái | Lý do |
| :--- | :--- | :--- |
| Hệ thống đánh giá sản phẩm động (Product Reviews DB) | **Not Implemented** | Trong code cũ, tab `Reviews` trên `product/detail.html` chỉ là HTML tĩnh từ template mẫu (`form action="#"`), không có bảng DB hay API. Chỉ giữ nguyên tab giao diện tĩnh để bảo toàn UI. |
| Mã giảm giá / Khuyến mãi / Tích điểm (Voucher, Promotions, Loyalty) | **Not Implemented** | Không có trong hệ thống cũ (class `.coupon-all` trong `cart/view.html` thực chất chỉ chứa 2 nút `Continue Shopping` và `Clear Cart`). |
| Đăng nhập Facebook OAuth2 | **Not Implemented** | Trong `application.properties` cũ đã bị comment (`# spring.security.oauth2.client.registration.facebook...`), chỉ giữ nút hiển thị tương thích UI hoặc thông báo tùy cấu hình. |
| Multi-vendor, Chatbot, AI Recommendation, Quản lý kho/vận chuyển nâng cao | **Not Implemented** | Nằm trong danh sách cấm tự ý bổ sung tại Mục 9. |
