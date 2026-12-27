# Phân Tích Hệ Thống Legacy (WebShop 1.0)

> [!IMPORTANT]
> Tài liệu này được biên soạn dựa trên việc phân tích **100% mã nguồn thực tế** trong repository gốc (`59` file Java, `19` Thymeleaf templates, `14` Admin HTML partials, `10` file JavaScript nghiệp vụ, `database.sql`, `pom.xml`, `application.properties`, `docker-compose.yml`), đối chiếu trực tiếp với `README.md` để xác định chính xác hành vi hệ thống, lỗi nghiệp vụ và lỗ hổng bảo mật.

---

## 1. Tổng Quan Công Nghệ Hiện Tại

| Thành phần | Công nghệ trong mã nguồn thực tế | Ghi chú / Sai lệch so với README |
| :--- | :--- | :--- |
| **Backend Framework** | Spring Boot `3.3.5` (Java 17, packaging `war`) | Khớp README |
| **ORM & Database** | Spring Data JPA / Hibernate + MySQL 8 (`shopweb`) | `ddl-auto=none`, `PhysicalNamingStrategyStandardImpl` |
| **Cache** | Spring Data Redis (`redis:7-alpine`) | README không mô tả kỹ `CacheRestController` và `CartCacheService` |
| **Security** | Spring Security 6 (Form Login + Remember-Me + Google OAuth2 + HTTP Session) | **Sai lệch README**: README ghi dùng `JWT Token`, nhưng thực tế **không hề có JWT**; hệ thống dùng HTTP Session kèm chuỗi `Basic Base64(username:password)` tự chế |
| **Storefront UI** | Thymeleaf SSR + Bootstrap 5 + AngularJS 1.x (`shopping-app`) + jQuery 3.6 + Swiper + Fancybox + Headroom + SlickNav + SweetAlert2 | Kết hợp SSR (Thymeleaf) với CSR (AngularJS cho Cart/Wishlist/Checkout) |
| **Admin Panel UI** | Static HTML SPA (`/admin/index.html`) + AngularJS 1.x (`admin-app`, `ngRoute`) + Bootstrap 4 + DataTables + SweetAlert2 | Font `Be Vietnam Pro`, icon Dripicons + MDI + FontAwesome 5 |
| **Object Storage** | Cloudinary (`cloudinary-http5:2.3.0`) + fallback lưu ổ đĩa local (`UploadService`) | Phụ thuộc dịch vụ đám mây bên ngoài |
| **Payment Gateway** | VNPay Sandbox (`vnp_Version=2.1.0`, HMAC-SHA512) | Quy đổi cứng `amount * 100 * 25000` (USD sang VND) tại `VNPayController` |
| **Email** | Spring Mail (`smtp.gmail.com:587`) | **Sai lệch README**: README ghi có email xác nhận đơn hàng & chào mừng đăng ký, nhưng `MailerService` **chỉ cài đặt email quên mật khẩu** |

---

## 2. Kiểm Kê Các Module & Thành Phần Mã Nguồn Gốc

### 2.1. Web Controllers (SSR & Redirects)

1. **`HomeController`**:
   - `GET /`, `GET /index`: Phân trang sản phẩm (`page` mặc định `0`, `size` mặc định `10`), lọc theo danh mục (`?cid=...`), nạp `cates` cho menu.
   - `GET /about`: Trang giới thiệu (`templates/about.html`).
   - `GET /contact`: Trang liên hệ (`templates/contact.html`).
   - `GET /search`: Tìm kiếm theo `keyword` và/hoặc `cid` (`templates/search-results.html`).
2. **`ProductController`**:
   - `GET /product/detail/{id}`: Chi tiết sản phẩm + sản phẩm liên quan cùng danh mục (`templates/product/detail.html`).
   - `GET /product/list`: Trả về view `"product/list"` nhưng **file `templates/product/list.html` không tồn tại** (dead route gây lỗi `TemplateInputException` nếu truy cập).
3. **`FavoriteController`**:
   - `GET /favorites`: Trang danh sách yêu thích (`templates/favorite/list.html`, render bằng AngularJS `favoriteCtrl`).
4. **`OrderController`**:
   - `GET /cart/view`: Trang giỏ hàng (`templates/cart/view.html`).
   - `GET /cart/checkout`: Kiểm tra `request.isUserInRole("DIRE"|"STAF"|"CUST")`, trả về `templates/cart/checkout.html`.
   - `GET /order/list`: Kiểm tra `request.getRemoteUser()`, lấy đơn hàng theo `username` (`templates/order/list.html`).
   - `GET /order/detail/{id}`: Hiển thị chi tiết đơn hàng (`templates/order/detail.html`) — **thiếu kiểm tra quyền sở hữu (IDOR)**.
   - `POST /order/{id}/payment-status`, `POST /order/{id}/vnpay-transaction`, `POST /order/{id}/total-amount`: Các endpoint cập nhật trực tiếp trạng thái/số tiền đơn hàng **không có bảo vệ phân quyền**.
5. **`AuthController`**:
   - `GET /rest/auth/authentication`: Trả về object `authentication` trong HTTP Session.
   - `GET /auth/login/form`, `/auth/login/success`, `/auth/login/error`, `/auth/unauthoried`, `/auth/logout/success`.
   - `GET /auth/login/test`: Trả về view `"auth/login-test"` **không tồn tại** (dead route).
   - `GET /oauth2/login/success`: Xử lý sau đăng nhập Google OAuth2, tự tạo tài khoản mới với role `CUST`.
   - `GET|POST /auth/register`: Đăng ký tài khoản mới.
   - `GET|POST /auth/forgot-password`: Tạo token ngẫu nhiên 50 ký tự lưu vào `Customers.token` và gửi email reset.
   - `GET|POST /auth/reset-password`: Đặt lại mật khẩu theo `token`.
   - `GET|POST /auth/change-password`: Đổi mật khẩu theo `username` và `password`.
6. **`VNPayController`**:
   - `POST /vnpay/create-payment`: Nhận JSON `VNPayRequestDTO`, nhân `amount * 100 * 25000`, trả về `{ paymentUrl }`.
   - `POST /vnpay/payment` & `POST /vnpay/get-payment-url`: Các endpoint phụ trợ tạo URL thanh toán.
   - `GET /vnpay/return`: Xác minh chữ ký VNPay, nếu `orderId` là số thì cập nhật `PAID` (nhưng thực tế frontend gửi `TEMP_<timestamp>` nên bị bỏ qua!), render `templates/payment/success.html` hoặc `payment/failed.html`.
   - `POST /vnpay/ipn`: Xác minh IPN từ VNPay (cũng bỏ qua `TEMP_<timestamp>`!).
7. **`AdminController`**:
   - `GET /admin`, `/admin/`, `/admin/index`: Redirect sang `/admin/index.html`.

### 2.2. REST Controllers (`/rest/**`)

| Controller | Base Path | Chức năng thực tế | Vấn đề |
| :--- | :--- | :--- | :--- |
| `ProductRestController` | `/rest/products` | CRUD sản phẩm (`GET`, `GET /{id}`, `POST`, `PUT /{id}`, `DELETE /{id}`) | `permitAll()` — bất kỳ ai cũng có thể thêm/sửa/xóa sản phẩm mà không cần đăng nhập! |
| `CategoryRestController` | `/rest/categories` | CRUD danh mục (`GET`, `GET /{id}`, `POST`, `PUT /{id}`, `DELETE /{id}`) | `permitAll()` — không kiểm tra quyền Admin/Staff! |
| `CustomerRestController` | `/rest/customers` | CRUD người dùng + `GET ?admin=true` + `GET /username/{username}` + `PATCH /{id}` | Chỉ kiểm tra `.authenticated()` (user `CUST` thường cũng xem/sửa/xóa được mọi user và đọc được cột `password`, `token`!) |
| `AuthorityRestController` | `/rest/authorities` | `GET` (`?admin=true`), `POST`, `DELETE /{id}` | Chỉ kiểm tra `.authenticated()` — user `CUST` có thể tự cấp quyền `DIRE` cho chính mình! |
| `RoleRestController` | `/rest/roles` | `GET` danh sách vai trò (`DIRE`, `STAF`, `CUST`) | Public |
| `CartRestController` | `/rest/cart` | `GET /{uid}`, `POST /{uid}/add/{pid}`, `PUT /{uid}/update/{pid}`, `DELETE /{uid}/remove/{pid}`, `DELETE /{uid}/clear`, `GET /{uid}/count`, `GET /{uid}/amount` | `permitAll()` + nhận `customerIdOrUsername` từ URL path (IDOR nghiêm trọng) + không kiểm tra tồn kho |
| `FavoriteRestController` | `/rest/favorites` | `GET`, `POST /add/{pid}`, `DELETE /remove/{pid}`, `GET /check/{pid}`, `POST /toggle/{pid}`, `GET /debug` | Xác định user từ `SecurityContextHolder` (tốt hơn Cart), nhưng để lộ `/debug` |
| `OrderRestController` | `/rest/orders` | `GET`, `POST`, `POST /create-from-payment`, `GET /{id}`, `GET /user/{username}`, `PUT /{id}/payment-status`, `PUT /{id}/vnpay-transaction`, `PUT /{id}/total-amount`, ... | `permitAll()` toàn bộ — bất kỳ ai cũng xem được mọi đơn hàng, tạo đơn `PAID` giả hoặc sửa `totalAmount`! |
| `UploadRestController` | `/rest/upload` | `POST /rest/upload/{folder}`, `POST /rest/upload/delete`, `DELETE /rest/upload/delete/{publicId}` | `permitAll()` — ai cũng upload hoặc xóa ảnh Cloudinary được! |
| `CacheRestController` | `/rest/cache` | `GET /stats`, `/test-connection`, `/keys`, `/key/{keyName}`, `DELETE /clear-all`, `/clear`, `/clear-corrupted`, `POST /warm-up` | `permitAll()` — lộ toàn bộ dữ liệu trong Redis (bao gồm object `Customers` chứa mật khẩu) và cho phép xóa sạch Redis! |

---

## 3. Phân Tích Database Schema Gốc (MySQL — 9 Bảng)

1. **`Customers`**: `id (INT PK AUTO_INCREMENT)`, `username (VARCHAR(50) UNIQUE)`, `password (VARCHAR(50))`, `fullname (VARCHAR(50))`, `email (VARCHAR(50))`, `photo (VARCHAR(500))`, `public_id (VARCHAR(255))`, `token (VARCHAR(50))`.
   - *Vấn đề*: `password VARCHAR(50)` quá ngắn cho BCrypt chuẩn (60 ký tự — dù entity đặt `@Size(max=255)` nhưng DDL gốc chỉ `VARCHAR(50)`!), lưu mật khẩu plaintext (`'123'`, `'anatr'`, ...); `email` chưa có `UNIQUE`; `token` dùng chung giá trị mặc định `'token'` không có hạn sử dụng.
2. **`Roles`**: `id (VARCHAR(10) PK: DIRE, STAF, CUST)`, `name (VARCHAR(50))`.
3. **`Authorities`**: `id (INT PK)`, `customerId (INT FK)`, `roleId (VARCHAR(10) FK)`.
   - *Vấn đề*: Dữ liệu mẫu `database.sql` thiếu `UNIQUE(customerId, roleId)` ở DDL (chỉ khai báo trong JPA annotation), tài khoản `user` (id=3) lại được gán cả `CUST` và `STAF`, còn tài khoản id `23, 24, 25` không có bản ghi `Authorities`.
4. **`Categories`**: `id (CHAR(4) PK: '1000'..'1007')`, `name (VARCHAR(50))`, `note (VARCHAR(255))`, `description (VARCHAR(255))`.
5. **`Products`**: `id (INT PK)`, `name (VARCHAR(50))`, `image (VARCHAR(500))`, `public_id (VARCHAR(255))`, `price (FLOAT)`, `quantity (INT)`, `createDate (DATE)`, `available (BOOLEAN)`, `categoryId (CHAR(4) FK ON DELETE CASCADE)`.
   - *Vấn đề*: Dùng `FLOAT` cho `price` gây sai số dấu phẩy động; `ON DELETE CASCADE` từ `Categories` làm mất sản phẩm và kéo theo mất `OrderDetails`!
6. **`Orders`**: `id (BIGINT PK)`, `customerId (INT FK ON DELETE CASCADE)`, `createDate (DATETIME)`, `address (VARCHAR(100))`, `paymentStatus (VARCHAR(20))`, `vnpayTransactionId (VARCHAR(100))`, `totalAmount (DOUBLE)`.
   - *Vấn đề*: Dùng `DOUBLE` cho `totalAmount`; `ON DELETE CASCADE` xóa sạch lịch sử đơn hàng khi xóa user; không tách trạng thái đơn hàng (`order_status`) và trạng thái thanh toán (`payment_status`).
7. **`OrderDetails`**: `id (BIGINT PK)`, `orderId (BIGINT FK ON DELETE CASCADE)`, `productId (INT FK ON DELETE CASCADE)`, `price (FLOAT)`, `quantity (INT)`.
   - *Vấn đề*: `ON DELETE CASCADE` trên `productId` xóa mất dòng lịch sử đơn hàng khi Admin xóa sản phẩm; không lưu snapshot tên/ảnh sản phẩm tại thời điểm mua.
8. **`CartItems`**: `(customerId, product_id) PK`, `quantity (INT)`, `price (FLOAT)`, `added_date (DATETIME)`.
   - *Vấn đề*: Tên bảng hỗn hợp hoa/thường (`CartItems` trong SQL vs `@Table(name="cartitems")` trong JPA) gây lỗi trên Linux MySQL nếu không bật `lower_case_table_names=1`.
9. **`Favorites`**: `(customerId, productId) PK`, `added_date (DATETIME)`.

---

## 4. Tổng Hợp Các Lỗi Nghiệp Vụ Nghiêm Trọng Trong Hệ Thống Cũ

1. **Luồng tạo đơn hàng & thanh toán bị đảo ngược và phụ thuộc `sessionStorage` (`main.js` + `VNPayController` + `payment/success.html`)**:
   - Khi nhấn "Thanh toán VNPAY", hệ thống **không tạo đơn hàng trong DB** mà lưu JSON đơn hàng vào `sessionStorage.setItem('pendingOrder', ...)` và gửi mã giả `TEMP_<timestamp>` sang VNPay.
   - Khi VNPay gọi `GET /vnpay/return` hoặc `POST /vnpay/ipn`, backend thấy mã `TEMP_` nên **bỏ qua không cập nhật DB**.
   - Trang `payment/success.html` dùng `setTimeout(..., 2000)` ở trình duyệt để đọc `sessionStorage` rồi gọi `POST /rest/orders/create-from-payment` với `paymentStatus: "PAID"`. Nếu user đóng tab sớm, mất mạng, hoặc mở trên trình duyệt khác -> **mất tiền nhưng không có đơn hàng**.
2. **Tính sai Doanh thu (Revenue) trên Admin Dashboard (`dashboard-ctrl.js`)**:
   - Dashboard lấy danh sách `/rest/products` rồi tính `totalRevenue += product.price * product.quantity` — đây là **tổng giá trị hàng tồn kho**, hoàn toàn không phải doanh thu từ đơn hàng đã thanh toán!
3. **Không kiểm tra và không trừ tồn kho (`OrderService`, `CartRestController`)**:
   - Cho phép thêm vào giỏ và đặt hàng vượt quá `product.quantity` hoặc sản phẩm `available = false`.
   - Sau khi đặt hàng/thanh toán thành công, `product.quantity` không bao giờ giảm.
4. **Form Quản lý Sản phẩm trong Admin thiếu trường `Quantity` (`admin/product/_form.html`)**:
   - Bảng `Products` có cột `quantity` và trang Favorites kiểm tra `product.quantity > 0`, nhưng form Admin tạo/sửa sản phẩm lại quên ô nhập `Quantity`, khiến mọi sản phẩm tạo mới mặc định `quantity = 0` (luôn báo "Hết hàng" ở trang Favorites!).
5. **Tìm kiếm tiếng Việt không dấu bị lỗi logic (`ProductService` + `ProductDAO`)**:
   - `ProductService` bỏ dấu từ khóa (`"đồng hồ"` -> `"dong ho"`), nhưng câu query SQL lại so sánh `LOWER(p.name) LIKE '%dong ho%'` trên cột `p.name` **vẫn còn dấu** trong DB -> nếu tên sản phẩm trong DB có dấu tiếng Việt sẽ **không bao giờ tìm thấy**!
6. **Không đăng ký Role mặc định khi user tự Đăng ký (`AuthController.signUpSuccess`)**:
   - Khi đăng ký qua `/auth/register`, `customerService.create(customer)` chỉ tạo dòng trong `Customers`, không tạo dòng trong `Authorities` (chỉ dựa vào fallback `ROLE_CUST` trong memory của `Customers.getAuthorities()`).
7. **Dead Links / Dead Routes**:
   - Nút `"Mua ngay"` trên Hero Slider trỏ tới `/shop` (404).
   - Breadcrumb trong `cart/checkout.html` trỏ tới `cart.html` (404 thay vì `/cart/view`), logo footer trỏ `index.html` (404 thay vì `/`).
   - Tab `"Reviews"` trong `product/detail.html` và form `"Contact"` trong `contact.html` submit tới `#` / URL rỗng không có backend xử lý.
   - Admin có tồn tại `OrderRestController` nhưng chưa có giao diện quản lý đơn hàng trên Admin (README ghi có nhưng UI thực tế chỉ có 5 mục: Dashboard, Products, Categories, Customers, Authorities).

---

## 5. Tổng Hợp Các Lỗ Hổng Bảo Mật Cần Khắc Phục Triệt Để

| Mức độ | Lỗ hổng trong WebShop 1.0 | Giải pháp trong WebShop 2.0 |
| :--- | :--- | :--- |
| **CRITICAL** | Lưu mật khẩu plaintext trong DB & tự mã hóa tạm thời lúc login (`SecurityConfig.userDetailsService`) | Argon2id hashing bắt buộc; không import mật khẩu plaintext; tài khoản legacy buộc qua luồng đặt lại mật khẩu an toàn |
| **CRITICAL** | Lộ mật khẩu/hash qua `/rest/auth/authentication` (`Basic Base64(username:password)`), `/rest/customers`, `/rest/orders`, `/rest/cache/key/*` và hiển thị cột Password trên Admin UI | Dùng HttpOnly Secure SameSite Cookie + Server-side Redis Session; Response DTO tuyệt đối không chứa `passwordHash` hay token bí mật; ẩn cột mật khẩu plaintext trên UI |
| **CRITICAL** | Leo thang đặc quyền & thiếu RBAC: `/admin/**` và `/rest/authorities` chỉ yêu cầu `.authenticated()`; `/rest/products`, `/rest/categories`, `/rest/orders`, `/rest/upload/**` để `permitAll()` | Guards RBAC (`ADMIN`, `STAFF`, `CUSTOMER`) + Permission check tại mọi Controller/Endpoint của NestJS |
| **CRITICAL** | Giả mạo thanh toán: Frontend tự gửi `paymentStatus: 'PAID'` và `price` lên `/rest/orders/create-from-payment` hoặc `POST /order/{id}/payment-status` | Backend tự tính giá từ DB, tạo đơn `PENDING` trước, chỉ chuyển `PAID` khi xác minh chữ ký HMAC-SHA512 hợp lệ từ VNPay hoặc `MockPaymentProvider` (chỉ bật ở dev/test) |
| **HIGH** | Đổi mật khẩu bất kỳ tài khoản nào không cần xác thực (`POST /auth/change-password` chỉ nhận `username` & `password` mới) | Yêu cầu phiên đăng nhập hợp lệ + xác minh `currentPassword` + thu hồi các phiên cũ sau khi đổi mật khẩu |
| **HIGH** | IDOR trên Giỏ hàng (`/rest/cart/{customerId}`) và Chi tiết đơn hàng (`/order/detail/{id}`, `/rest/orders/user/{username}`) | Lấy `userId` trực tiếp từ session đã xác thực; kiểm tra chặt quyền sở hữu tài nguyên (Ownership Check) |
| **HIGH** | Tắt hoàn toàn CSRF (`csrf.disable()`) và bật `@CrossOrigin("*")` trên toàn bộ REST API | Cùng origin qua Nginx Reverse Proxy (`localhost:8080`), bật CSRF Protection (Double-Submit / Session-bound CSRF token), cấu hình CORS chặt chẽ |
| **MEDIUM** | Reset password token lưu cố định ở `Customers.token` (`'token'`), không hash, không có thời gian hết hạn | Bảng `password_reset_tokens` riêng: token ngẫu nhiên CSPRNG, lưu SHA-256 hash, TTL ngắn (15–30 phút), single-use |
| **MEDIUM** | Upload file chỉ kiểm tra `Content-Type` header (`file.getContentType().startsWith("image/")`), không giới hạn pixel/magic bytes | Kiểm tra magic bytes thực tế, giới hạn dung lượng & tổng số pixel bằng `Sharp`, chuẩn hóa sang WebP và lưu object key an toàn trong Garage |

---

## 6. Hạn Chế Hiệu Năng & Hướng Tối Ưu

1. **Client-side Pagination & Filtering trong Admin**: Admin tải toàn bộ `/rest/products`, `/rest/customers`, `/rest/categories` về trình duyệt rồi cắt mảng bằng AngularJS. WebShop 2.0 hỗ trợ phân trang, lọc và tìm kiếm trực tiếp từ Backend PostgreSQL kết hợp index (`unaccent` + `pg_trgm`).
2. **N+1 & Eager Loading tràn lan**: `Customers.authorities` và `Authority.customer` dùng `FetchType.EAGER`; `product/detail.html` gọi `*{category.products}` tải toàn bộ sản phẩm cùng danh mục không giới hạn số lượng. WebShop 2.0 giới hạn rõ truy vấn Related Products và chọn đúng trường cần thiết qua Prisma `select`.
3. **Cache Serialization lỗi thời**: Hệ thống cũ không cache được các trang phân trang (`PageImpl` lỗi serialize JSON trên Redis) và phải viết `/rest/cache/clear-corrupted` để xóa toàn bộ Redis bằng lệnh `KEYS *` (chặn luồng Redis!). WebShop 2.0 dùng Cache-Aside với JSON DTO thuần, key prefix có phiên bản/namespace rõ ràng và xóa theo namespace/SCAN an toàn.
4. **Tối ưu ảnh**: Ảnh sản phẩm gốc tải trực tiếp từ Cloudinary không cố định kích thước hiển thị. WebShop 2.0 dùng `Sharp` tạo sẵn biến thể `thumbnail` (max 400x400 WebP) cho lưới sản phẩm và `detail` (max 1600x1600 WebP) cho trang chi tiết, lưu trên Garage Object Storage tự host.
