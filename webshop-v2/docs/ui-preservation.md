# Chiến Lược Bảo Toàn Giao Diện & Trải Nghiệm Người Dùng (UI/UX Preservation)

> [!IMPORTANT]
> **ƯU TIÊN SỐ 1 TUYỆT ĐỐI**: WebShop 2.0 là dự án chuyển đổi kiến trúc và nền tảng kỹ thuật, **KHÔNG PHẢI** dự án thiết kế lại giao diện. Người dùng quen thuộc với WebShop 1.0 phải sử dụng được ngay WebShop 2.0 mà không nhận thấy sự đứt gãy về bố cục, màu sắc, font chữ hay luồng thao tác.

---

## 1. Hệ Thống Nhận Diện Thương Hiệu & Visual Tokens Bắt Buộc Giữ Nguyên

### 1.1. Phân hệ Khách hàng (Storefront — Julie Store)

- **Thương hiệu & Tài nguyên gốc**:
  - Tên cửa hàng: **Julie** (`© 2025, Julie. Made with ♥ by Dương Hải Liu`).
  - Logo chính: `/assets/img/logo.png`, Logo sáng: `/assets/img/logo-light.png`, Favicon: `/assets/img/favicon.ico`.
  - Ảnh Hero Slider: `/assets/img/slider/slider-01.jpg`, `/assets/img/slider/slider-02.jpg`.
  - Ảnh Brand Partners: `/assets/img/brand/1.jpg` → `5.jpg`.
  - Ảnh trang About: `/assets/img/about.png`.
- **Typography**:
  - Font chính: `"Poppins", sans-serif` (weights `300, 400, 500, 600, 700, 800, 900`), cỡ chữ cơ sở `1rem` (`16px`), `line-height: 1.5`.
  - Font phụ: `"Playfair Display", serif`.
- **Bảng màu chủ đạo (Color Palette)**:
  - Màu thương hiệu (Brand Accent): `#f76b6a` (hover `#f32321`).
  - Nút chính tối màu (`.btn-theme`, `.btn-sign`, `.proceed-to-checkout-btn`): `#434343` / `#333333`, hover chuyển sang `#f76b6a`.
  - Tiêu đề (`h1..h6`): `#343434` / `#363636` / `#0a0a0a`.
  - Văn bản nội dung (`body`): `#8a8a8a`.
  - Nền Header: `#ffffff` (sticky `rgba(255, 255, 255, 0.95)` với `box-shadow: 0 8px 6px -6px rgba(0,0,0,0.1)`).
  - Nền Dropdown Menu danh mục: `#111111` (chữ `#aaaaaa`, hover `#ffffff`).
  - Nền Page Header Banner (`.page-header-area`): `#000000`, padding `92px 0 90px`, chữ trắng `#ffffff`, breadcrumb active `#f76b6a`.
  - Nền khối Feature & Footer (`.feature-icon-box`, `.footer-area`): `#f6f7f8`.
  - Nền hộp biểu mẫu đăng nhập/đăng ký (`.account-form-wrap`): `#f3f3f3` với `box-shadow: 2px 2px 11px 0 rgba(0,0,0,0.1)`.
  - Thanh tiêu đề bảng Đơn hàng: `.bg-success.text-white.p-3` (`MY PURCHASES AND ORDERS`, `ORDER INFOMATION`).
- **Bộ Icon**:
  - Material Design Iconic Font 2.2.0 (`zmdi zmdi-*`).
  - FontAwesome 4.7 (`fa fa-*`) và FontAwesome 6 trên trang kết quả thanh toán.
- **Kích thước & Grid**:
  - `.container` tối đa `1200px`, gutter `30px` (`padding: 0 15px`).
  - Lưới sản phẩm: 4 cột trên desktop (`col-md-3`), `.product-item` với nút nổi `.addto-wrap` (`40x40px`, hiện lên khi hover với `scale(1)`).
  - Header cao `100px` ở trạng thái đầu trang và thu gọn `50px` khi cuộn xuống (`offset > 280px`).

### 1.2. Phân hệ Quản trị (Admin Panel — Julie Admin Dashboard)

- **Typography & Nền**:
  - Font chính: `'Be Vietnam Pro', sans-serif`, cỡ chữ `14px`, màu nền trang `#f5f5f5`.
- **Bảng màu chủ đạo**:
  - Primary (Topbar, nút Create/Prev/Next, Checkbox, Tab active): `#605daf` (hover `#5350a2`).
  - Success (Nút Update, Badge, Pager indicator): `#00b960` / `#5dd099`.
  - Danger (Nút Delete, First/Last pager, nút đóng sidebar mobile): `#f96e5b`.
  - Info: `#33cdff`, Warning: `#f8c955`, Secondary (Nút Reset): `#949cdc`.
  - Text chính: `#2d3b48` / `#4a4b4c`, Text muted: `#8c9ea9`, Table thead: `#ebeff8`.
  - Gradient Icons trên 4 thẻ Dashboard:
    - Products: `.text-gradient-success` (`#42e695` → `#3bb2b8`)
    - Categories: `.text-gradient-danger` (`#f81f8b` → `#f56348`)
    - Customer: `.text-gradient-warning` (`#f6d365` → `#ff7850`)
    - Revenue: `.text-gradient-primary` (`#30CFD0` → `#330867`)
    - Khối This Week's Activity header: `.bg-gradient2` (`120deg, #00e795 0%, #0095e2 100%`).
- **Bố cục chuẩn**:
  - Sidebar trái cố định rộng `240px` (`.left.side-menu`), nền trắng `#fff`, logo `/assets/img/logo-light.png` trên nền `.bg-logo`, đúng 5 mục menu theo thứ tự: `Dashboard`, `Products`, `Categories`, `Customers`, `Authorities`.
  - Khung nội dung `.content-page` có `margin-left: 240px` (thu về `0` khi thu gọn sidebar hoặc màn hình `<= 1024px`).
  - Các trang CRUD (`Products`, `Categories`, `Customers`) giữ đúng cấu trúc 2 tab Bootstrap: `EDITION` và `LISTS`.
- **Bộ Icon**:
  - Dripicons 2.0 (`dripicons-monitor`, `dripicons-archive`, `dripicons-menu`, `dripicons-user`, `dripicons-toggles`).
  - Material Design Icons (`mdi mdi-menu`, `mdi mdi-close`, `mdi mdi-logout`, `mdi mdi-clock-outline`).
  - FontAwesome 5 (`fas`, `far`).

---

## 2. Chiến Lược Cô Lập CSS Trong Một Ứng Dụng Next.js Duy Nhất

Để chạy cả Storefront (vốn dùng Bootstrap 5 + `assets/css/style.css`) và Admin (vốn dùng Bootstrap 4 + `assetss/css/style.css`) trong **cùng một ứng dụng Next.js** mà không bị xung đột CSS toàn cục:

1. **Sử dụng Multiple Root Layouts của Next.js App Router**:
   - `apps/frontend/src/app/(shop)/layout.tsx`: Render `<html>` và `<body>` riêng cho toàn bộ Storefront & Auth, nạp `/assets/css/bootstrap.min.css`, `/assets/css/animate.css`, `/assets/css/fancybox.min.css`, `/assets/css/headroom.css`, `/assets/css/slicknav.min.css`, `/assets/css/style.css`, `/assets/css/favorite.css`.
   - `apps/frontend/src/app/(admin)/admin/layout.tsx`: Render `<html>` và `<body className="fixed-left">` riêng cho toàn bộ Admin Panel, nạp `/assetss/css/bootstrap.min.css`, `/assetss/css/datatables.min.css`, `/assetss/css/sweetalert2.min.css`, `/assetss/css/style.css`.
2. **Loại bỏ hoàn toàn Runtime cũ**:
   - Không nạp `angular.min.js`, `angular-route.min.js`, `jquery.min.js`, `jquery.slicknav.min.js`, `headroom.min.js`, `datatables.min.js` làm nền tảng thực thi.
   - Mọi hành vi tương tác được viết lại bằng **React 19 + TypeScript Strict**:
     - Sticky Header (`Headroom` behavior) → React `useScrollStickyHeader` hook sử dụng đúng class `.headroom`, `.sticky`, `.slideDown`, `.slideUp`.
     - Mobile Off-canvas & Accordion Menu (`SlickNav` behavior) → React state điều khiển `.off-canvas-wrapper.active` và menu con đóng/mở với icon `fa-plus` / `fa-minus`.
     - Hero Slider, Related Products Slider, Brand Slider → React Carousel/Swiper component giữ nguyên class `.swiper-container`, `.swiper-wrapper`, `.swiper-slide`, `.swiper-button-prev`, `.swiper-button-next`.
     - Product Image Lightbox & Hover Zoom → React Lightbox/Zoom nhẹ giữ nguyên cấu trúc `.product-thumb .zoom`.
     - Toast / Alert thông báo (`SweetAlert2` style) → Component thông báo đồng bộ phong cách icon tích xanh / cảnh báo tự đóng sau 2 giây.
     - Bảng Admin (`DataTables` search, pagination, export CSV/Print) → React Table & Pagination giữ đúng cấu trúc nút `First`, `Prev`, `Page X of Y`, `Next`, `Last` và ô tìm kiếm không dấu.

---

## 3. Các Cải Tiến Nhỏ Hợp Lệ (Không Thay Đổi Thiết Kế)

1. **Form Sản phẩm Admin (`admin/products`)**: Bổ sung dòng nhập `Quantity` (số lượng tồn kho) ngay dưới `Price` với cùng class `.form-group.row` để khắc phục lỗi không chỉnh được tồn kho ở bản cũ.
2. **Bảng Khách hàng Admin (`admin/customers`)**: Cột `Password` hiển thị `••••••••` thay vì hiển thị mật khẩu plaintext/hash như bản cũ.
3. **Form Đổi mật khẩu (`/auth/change-password`)**: Thêm ô `Current Password` theo đúng style `.form-group` của form hiện tại để xác thực chủ tài khoản trước khi đổi mật khẩu.
4. **Checkout (`/cart/checkout`)**: Giữ nguyên giao diện 2 cột (`Shipping address` 7 cột + `Order summary` 5 cột), hiển thị rõ thông báo giữ hàng / lỗi tồn kho và hỗ trợ chuyển hướng sang `MockPaymentProvider` (khi chạy local không có VNPay key) hoặc `VNPay Sandbox` (khi cấu hình VNPay key).
5. **Responsive & Accessibility**: Sửa lỗi tràn bảng trên màn hình `390px` bằng `.table-responsive`, thêm `alt`, `aria-label` cho các nút chỉ có icon (Search, Wishlist, Mini-cart, Account, Menu toggle), giữ tỷ lệ khung ảnh ổn định tránh nhảy bố cục (CLS) khi tải ảnh WebP từ Garage.

---

## 4. Quy Trình Visual Baseline & Visual Regression Testing

### 4.1. Các Viewport Tham Chiếu Chuẩn
- **Desktop**: `1440 x 900`
- **Tablet**: `768 x 1024`
- **Mobile**: `390 x 844`

### 4.2. Danh Sách Màn Hình Đối Chiếu Baseline
1. `01-home` — Trang chủ (`/`)
2. `02-category` — Lọc theo danh mục (`/index?cid=1000`)
3. `03-search` — Kết quả tìm kiếm (`/search?keyword=Syrup`)
4. `04-product-detail` — Chi tiết sản phẩm (`/product/detail/1001`)
5. `05-about` — Giới thiệu (`/about`)
6. `06-contact` — Liên hệ (`/contact`)
7. `07-login` — Đăng nhập (`/auth/login/form`)
8. `08-register` — Đăng ký (`/auth/register`)
9. `09-forgot-password` — Quên mật khẩu (`/auth/forgot-password`)
10. `10-change-password` — Đổi mật khẩu (`/auth/change-password`)
11. `11-cart` — Giỏ hàng (`/cart/view`)
12. `12-checkout` — Thanh toán (`/cart/checkout`)
13. `13-favorites` — Danh sách yêu thích (`/favorites`)
14. `14-order-list` — Lịch sử đơn hàng (`/order/list`)
15. `15-order-detail` — Chi tiết đơn hàng (`/order/detail/1`)
16. `16-admin-dashboard` — Admin Dashboard (`/admin`)
17. `17-admin-products` — Admin Quản lý sản phẩm (`/admin/products`)
18. `18-admin-categories` — Admin Quản lý danh mục (`/admin/categories`)
19. `19-admin-customers` — Admin Quản lý khách hàng (`/admin/customers`)
20. `20-admin-authorities` — Admin Phân quyền (`/admin/authorities`)

Ảnh chụp baseline từ ứng dụng gốc chạy thực tế trong Docker cô lập được lưu tại thư mục artifacts `visual-baseline/legacy/{desktop,tablet,mobile}/`, và ảnh chụp WebShop 2.0 từ Playwright được lưu tại `visual-baseline/v2/{desktop,tablet,mobile}/` cùng báo cáo `docs/visual-baseline/v2-comparison-report.json`.

---

## 5. Kết Quả Thực Thi Đối Chiếu Visual Regression (Legacy 1.0 vs WebShop 2.0)

Quá trình đối chiếu thực tế trên **60 cặp ảnh chụp màn hình** (`20 màn hình × 3 viewport: 1440×900, 768×1024, 390×844`) qua cổng Nginx `http://127.0.0.1:8080` đạt kết quả **100% khớp hệ thống thiết kế (`tokenParityPassed: true`)**:

### 5.1. Đối Chiếu Computed CSS Tokens Tự Động

| Phân hệ | Thuộc tính đo lường | WebShop 1.0 (Baseline gốc) | WebShop 2.0 (Next.js 15.5) | Kết luận |
| :--- | :--- | :--- | :--- | :---: |
| **Storefront** | `body font-family` | `Poppins, sans-serif` | `Poppins, sans-serif` | **Khớp 100%** |
| **Storefront** | `body color` | `rgb(138, 138, 138)` | `rgb(138, 138, 138)` | **Khớp 100%** |
| **Storefront** | `header background` / `height` | `rgb(255, 255, 255)` / `101px` | `rgb(255, 255, 255)` / `101px` | **Khớp 100%** |
| **Storefront** | `footer background` | `rgb(246, 247, 248)` | `rgb(246, 247, 248)` | **Khớp 100%** |
| **Storefront** | `product price accent` | `rgb(247, 107, 106)` (`#f76b6a`) | `rgb(247, 107, 106)` (`#f76b6a`) | **Khớp 100%** |
| **Admin** | `body font-family` | `"Be Vietnam Pro", sans-serif` | `"Be Vietnam Pro", sans-serif` | **Khớp 100%** |
| **Admin** | `body background` | `rgb(245, 245, 245)` | `rgb(245, 245, 245)` | **Khớp 100%** |
| **Admin** | `.left.side-menu width` / `bg` | `240px` / `rgb(255, 255, 255)` | `240px` / `rgb(255, 255, 255)` | **Khớp 100%** |
| **Admin** | `.topbar height` | `70px` (`#605daf`) | `70px` (`#605daf`) | **Khớp 100%** |

### 5.2. Ghi Nhận Các Khác Biệt Giao Diện Còn Lại (Có Chủ Đích Vì Bảo Mật & Chủ Quyền Dữ Liệu)

1. **Ảnh minh họa sản phẩm trong dữ liệu Seed Demo**: Bản cũ trỏ trực tiếp URL ra tài khoản Cloudinary bên thứ ba (`res.cloudinary.com/dcll6yp9s/...`). Để tuân thủ nghiêm ngặt yêu cầu tự chủ dữ liệu và không tự ý sao chép tài nguyên đám mây bên ngoài khi chưa được cấp quyền, bộ dữ liệu seed demo của WebShop 2.0 sinh ảnh sản phẩm WebP sắc nét theo từng nhóm danh mục lưu hoàn toàn trên **Garage Object Storage nội bộ** (khi chạy script migration với thư mục ảnh được cấp quyền `--authorized-images-dir`, ảnh thật sẽ được chuyển nguyên vẹn sang WebP trên Garage).
2. **Số liệu Revenue & Hoạt động gần đây trên Admin Dashboard (`16-admin-dashboard`)**: Giữ nguyên 100% bố cục 4 ô thống kê và cột timeline, nhưng thay con số sai `$48,124.30` (giá trị hàng tồn kho của bản cũ) bằng doanh thu đơn hàng `PAID` thực tế (`$228.00` trên dữ liệu seed ban đầu, kèm biểu đồ xu hướng 7 ngày bằng Recharts) và hiển thị lịch sử Audit Log thật thay cho chuỗi Lorem Ipsum tĩnh.
3. **Ẩn mật khẩu & sửa ảnh đại diện lỗi trên Admin Customers (`19-admin-customers`)**: Cột `Password` hiển thị `••••••••` thay cho mật khẩu văn bản thuần (`123`) của bản cũ, đồng thời khắc phục lỗi vỡ icon `Photo` (`broken image`) trên toàn bộ danh sách khách hàng.
4. **Bổ sung quản lý tồn kho (`Quantity`) & nhãn trạng thái kho**: Thêm trường `Quantity` đồng bộ kiểu dáng Bootstrap trong tab `EDITION` và cột `Qty` trên bảng Admin Products để quản trị viên kiểm soát được tồn kho thực tế.
