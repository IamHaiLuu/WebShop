# Kiến Trúc Hệ Thống WebShop 2.0

## 1. Triết Lý Kiến Trúc

WebShop 2.0 được thiết kế tối ưu cho mô hình **Self-Hosted trên máy tính cá nhân** nhưng tuân thủ tiêu chuẩn kỹ thuật cấp doanh nghiệp:

1. **Modular Monolith + Pragmatic Clean Architecture**:
   - Toàn bộ Backend nằm trong một tiến trình NestJS chia thành các module có ranh giới rõ ràng (`Auth`, `Users`, `Roles`, `Permissions`, `Categories`, `Products`, `Media`, `Storage`, `Cart`, `Wishlist`, `Orders`, `Payments`, `Inventory`, `Dashboard`, `AuditLogs`, `Notifications`, `Health`).
   - Các module CRUD tiêu chuẩn (`Categories`, `Wishlist`, `Dashboard`, ...) áp dụng luồng gọn gàng: `Controller -> Service -> Repository`.
   - Các module nghiệp vụ cốt lõi và nhạy cảm (`Auth`, `Orders`, `Payments`, `Media/Storage`) phân tách 4 lớp: `Domain` (entities, business rules, repository/provider interfaces) -> `Application` (use-cases, DTOs, orchestration) -> `Infrastructure` (Prisma repositories, Redis session/cache, Garage S3 adapter, VNPay/Mock adapters) -> `Presentation` (HTTP Controllers, Guards).
2. **Single Next.js App với Multiple Root Layouts**:
   - Gộp Storefront và Admin vào một container `webshop-frontend` để tiết kiệm RAM/CPU trên máy cá nhân, sử dụng Route Groups `(shop)` và `(admin)` với Root Layout tách biệt để cô lập 100% stylesheet gốc.
3. **Zero External Cloud Lock-in**:
   - PostgreSQL thay MySQL, Redis quản lý Session/Cache/Rate-limit, Garage Object Storage (Single Node S3-compatible) + Sharp thay thế hoàn toàn Cloudinary, Nginx làm cổng Reverse Proxy hợp nhất cùng origin (`http://localhost:8080`), Cloudflare Tunnel chỉ là profile tùy chọn (`--profile tunnel`).

---

## 2. Sơ Đồ Kiến Trúc Tổng Thể (System Architecture)

```mermaid
flowchart TD
    User["Trình duyệt Người dùng / Admin"]
    CF["Cloudflare Tunnel (Tùy chọn - profile: tunnel)"]
    Nginx["Nginx Reverse Proxy (127.0.0.1:8080)"]
    FE["Next.js App Router (Storefront + Admin)"]
    BE["NestJS Modular Monolith (/api/v1)"]
    PG[("PostgreSQL 16 (Prisma ORM)")]
    RD[("Redis 7 (Sessions, Cache, Rate Limit)")]
    GR[("Garage S3 Storage (Single Node)")]
    VNP["VNPay Sandbox / Mock Payment"]
    SMTP["SMTP / Console Mail Adapter"]

    User -->|"HTTP localhost:8080"| Nginx
    CF -.->|"HTTP nội bộ"| Nginx
    Nginx -->|"/ , /admin , /_next"| FE
    Nginx -->|"/api/v1/*"| BE
    FE -->|"SSR Internal API"| BE
    BE --> PG
    BE --> RD
    BE -->|"AWS S3 SDK v3"| GR
    BE -.->|"Optional Adapter"| VNP
    BE -.->|"Optional Adapter"| SMTP
```

---

## 3. Sơ Đồ Kiến Trúc Mạng & Container Docker (Docker Architecture)

Hệ thống tách biệt 3 mạng nội bộ (`edge-network`, `application-network`, `data-network`) để đảm bảo PostgreSQL, Redis và Garage **tuyệt đối không lộ cổng ra ngoài** hay đi qua Nginx/Cloudflared:

```mermaid
flowchart LR
    subgraph Host["Máy Tính Cá Nhân (Loopback 127.0.0.1:8080)"]
        subgraph EdgeNet["edge-network"]
            Cloudflared["webshop-cloudflared (optional)"]
            NginxProxy["webshop-nginx"]
        end

        subgraph AppNet["application-network"]
            NginxProxy
            Frontend["webshop-frontend (Next.js)"]
            Backend["webshop-backend (NestJS + Sharp)"]
        end

        subgraph DataNet["data-network (Internal Only)"]
            Backend
            Postgres[("webshop-postgres")]
            Redis[("webshop-redis")]
            Garage[("webshop-garage")]
        end
    end

    Cloudflared -.-> NginxProxy
    NginxProxy --> Frontend
    NginxProxy --> Backend
    Backend --> Postgres
    Backend --> Redis
    Backend --> Garage
```

---

## 4. Các Luồng Nghiệp Vụ Trọng Tâm (Sequence Diagrams)

### 4.1. Luồng Xác Thực Server-side Session & Redis (Authentication Flow)

```mermaid
sequenceDiagram
    actor Client as Browser
    participant Nginx as Nginx Proxy
    participant Auth as NestJS AuthModule
    participant Redis as Redis Session Store
    participant DB as PostgreSQL

    Client->>Nginx: POST /api/v1/auth/login (username, password)
    Nginx->>Auth: Forward request + X-Request-ID
    Auth->>Redis: Kiểm tra Rate Limit theo IP & Username
    Auth->>DB: Tìm User + Roles + Permissions
    Auth->>Auth: Xác minh mật khẩu bằng Argon2id
    Auth->>Redis: Tạo Session mới (sessionId -> userId, roles, csrfToken, TTL)
    Auth-->>Client: 200 OK + Set-Cookie (sid=HttpOnly; SameSite=Lax) + UserResponseDto
```

### 4.2. Luồng Đặt Hàng Nguyên Tử & Giữ Tồn Kho (Checkout Sequence)

```mermaid
sequenceDiagram
    actor Customer as Khách hàng
    participant OrderCtrl as OrdersController
    participant CheckoutUC as CreateCheckoutOrderUseCase
    participant DB as PostgreSQL (Transaction)
    participant PaySvc as PaymentService

    Customer->>OrderCtrl: POST /api/v1/orders/checkout (address, paymentMethod)
    OrderCtrl->>CheckoutUC: execute(userId, dto)
    CheckoutUC->>DB: BEGIN TRANSACTION
    CheckoutUC->>DB: Đọc Cart + CartItems của userId từ DB
    CheckoutUC->>DB: Khóa & kiểm tra Product (available = true, quantity >= cartQty)
    CheckoutUC->>DB: Trừ tồn kho nguyên tử (UPDATE products SET quantity = quantity - qty WHERE id = ? AND quantity >= qty)
    CheckoutUC->>DB: Ghi InventoryTransaction (RESERVE)
    CheckoutUC->>DB: Tạo Order (status=PENDING, paymentStatus=PENDING, currency=USD) + OrderItems (snapshot tên, giá, ảnh)
    CheckoutUC->>DB: Tạo Payment (status=PENDING, amountUsd, exchangeRate, amountVnd)
    CheckoutUC->>DB: Xóa CartItems đã đặt
    CheckoutUC->>DB: COMMIT TRANSACTION
    CheckoutUC->>PaySvc: createPaymentUrl(order, payment)
    PaySvc-->>Customer: Trả về { orderId, paymentUrl } (VNPay Sandbox hoặc Mock Payment Page)
```

### 4.3. Luồng Xác Minh Thanh Toán & Idempotency (Payment Callback / IPN)

```mermaid
sequenceDiagram
    participant Gateway as VNPay / Mock Provider
    participant PayCtrl as PaymentsController
    participant VerifyUC as VerifyPaymentCallbackUseCase
    participant DB as PostgreSQL (Transaction)

    Gateway->>PayCtrl: Callback / IPN (txnRef, amount, responseCode, secureHash)
    PayCtrl->>VerifyUC: execute(provider, payload)
    VerifyUC->>VerifyUC: 1. Xác minh chữ ký HMAC-SHA512 (timing-safe)
    VerifyUC->>DB: BEGIN TRANSACTION (SELECT ... FOR UPDATE trên Payment theo txnRef)
    alt Payment đã ở trạng thái PAID (Callback trùng lặp)
        VerifyUC->>DB: COMMIT (No-op Idempotent)
        VerifyUC-->>Gateway: Trả kết quả thành công (RspCode: 00)
    else Payment đang PENDING & số tiền khớp 100%
        alt Giao dịch thành công (responseCode == '00')
            VerifyUC->>DB: Cập nhật Payment -> PAID, Order -> CONFIRMED / PAID
            VerifyUC->>DB: Ghi InventoryTransaction (COMMIT) & AuditLog
        else Giao dịch thất bại / hủy
            VerifyUC->>DB: Cập nhật Payment -> FAILED, Order -> CANCELLED
            VerifyUC->>DB: Hoàn lại Product.quantity + Ghi InventoryTransaction (RELEASE)
        end
        VerifyUC->>DB: COMMIT TRANSACTION
        VerifyUC-->>Gateway: Xác nhận xử lý hoàn tất
    end
```

### 4.4. Luồng Xử Lý Ảnh Sharp & Lưu Trữ Garage (Image Upload Flow)

```mermaid
sequenceDiagram
    actor Admin as Admin / User
    participant MediaCtrl as MediaController
    participant ImgSvc as ImageProcessingService (Sharp)
    participant DB as PostgreSQL
    participant Garage as GarageStorageProvider (S3)

    Admin->>MediaCtrl: POST /api/v1/media/upload (Multipart file)
    MediaCtrl->>MediaCtrl: Kiểm tra RBAC, kích thước file & magic bytes
    MediaCtrl->>ImgSvc: Giải mã ảnh, giới hạn max pixels, tính SHA-256 checksum
    MediaCtrl->>DB: Kiểm tra media theo checksum + purpose (chống trùng lặp)
    alt Đã tồn tại bản ghi hợp lệ
        DB-->>Admin: Tái sử dụng Media metadata hiện có
    else Ảnh mới
        ImgSvc->>ImgSvc: Xoay EXIF tự động, giữ tỷ lệ, tạo WebP (detail 1600px + thumbnail 400px / avatar 512px)
        MediaCtrl->>Garage: PutObject các biến thể với UUID object_key an toàn
        MediaCtrl->>DB: Lưu bản ghi Media + Variants trong Transaction
        alt Lỗi ghi Database
            MediaCtrl->>Garage: Rollback xóa các object vừa upload (tránh orphan file)
        end
        MediaCtrl-->>Admin: Trả về MediaResponseDto (id, url, variants)
    end
```
