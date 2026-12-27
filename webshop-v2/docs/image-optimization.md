# Quy Trình Xử Lý & Tối Ưu Hóa Hình Ảnh Với Sharp

Toàn bộ tệp ảnh tải lên WebShop 2.0 đều đi qua pipeline kiểm định bảo mật và tối ưu hóa bằng **Sharp (`libvips`)** tại `ImageProcessingService` (`apps/backend/src/modules/media/image-processing.service.ts`) trước khi lưu vào Garage Object Storage.

---

## 1. Sơ Đồ Tuần Tự Tải Lên & Tối Ưu Hóa Ảnh (Image Upload Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Admin / User
    participant Nginx as Nginx Proxy
    participant API as NestJS MediaService
    participant Sharp as Sharp ImageProcessor
    participant DB as PostgreSQL (Prisma)
    participant Garage as Garage S3 Storage

    Admin->>Nginx: POST /api/v1/media/upload (multipart/form-data + X-CSRF-Token)
    Nginx->>API: Chuyển tiếp (giới hạn <= 15MB)
    API->>API: Kiểm tra Session, CSRF & RBAC (ADMIN/STAFF cho ảnh sản phẩm)
    API->>Sharp: validateAndProcess(fileBuffer, purpose)
    Sharp->>Sharp: 1. Kiểm tra kích thước byte (<= 10MB)
    Sharp->>Sharp: 2. Kiểm tra Magic Bytes thực tế (JPEG/PNG/WebP/GIF/AVIF)
    Sharp->>Sharp: 3. Giải mã thử với limitInputPixels (<= 25MP) chống Decompression Bomb
    Sharp->>Sharp: 4. Tính mã băm SHA-256 trên tệp gốc
    Sharp->>Sharp: 5. Tự động xoay theo EXIF, giữ nguyên tỷ lệ (withoutEnlargement: true), nén WebP
    Sharp-->>API: Trả về checksum + các biến thể WebP (detail + thumbnail / avatar)
    API->>DB: Tra cứu media theo (checksum, purpose, variant)
    alt Ảnh trùng SHA-256 đã tồn tại
        DB-->>API: Trả về bản ghi Media sẵn có (Deduplication)
        API-->>Admin: 201 Created (Tái sử dụng Media ID, không tốn thêm dung lượng Garage)
    else Ảnh mới
        API->>Garage: PutObject biến thể chính & biến thể phụ bằng UUID key an toàn
        API->>DB: Transaction lưu bản ghi cha + childVariants vào bảng media
        alt Lỗi ghi Database
            API->>Garage: Rollback xóa các object vừa upload
            API-->>Admin: 503 / 500 Error (Đảm bảo không sinh orphan object)
        else Thành công
            API-->>Admin: 201 Created (MediaDto kèm URL /api/v1/media/:id)
        end
    end
```

---

## 2. Cấu Hình Biến Thể Chuẩn & Bảo Toàn Tỷ Lệ Giao Diện Gốc

| Loại ảnh (`Purpose`) | Biến thể tạo ra | Kích thước tối đa | Định dạng & Chất lượng | Quy tắc co giãn |
| :--- | :--- | :---: | :---: | :--- |
| `PRODUCT` / `CATEGORY` | `DETAIL` (chính) | `1600 × 1600 px` | `image/webp` (`quality: 83`) | `fit: 'inside'`, `withoutEnlargement: true` |
| `PRODUCT` / `CATEGORY` | `THUMBNAIL` (phụ) | `400 × 400 px` | `image/webp` (`quality: 80`) | `fit: 'inside'`, `withoutEnlargement: true` |
| `AVATAR` | `AVATAR` (chính) | `512 × 512 px` | `image/webp` (`quality: 82`) | `fit: 'inside'`, `withoutEnlargement: true` |

- **Không phóng đại ảnh nhỏ (`withoutEnlargement: true`)**: Ảnh gốc nhỏ hơn khung giới hạn được giữ nguyên kích thước gốc, không bị vỡ hạt.
- **Không biến dạng tỷ lệ**: Giữ đúng tỷ lệ khung hình của ảnh sản phẩm WebShop gốc; trên Storefront, danh sách thẻ sản phẩm tự động tải biến thể `?variant=thumbnail` với `loading="lazy"`, trong khi trang chi tiết sản phẩm tải biến thể `?variant=detail` sắc nét với `fetchPriority="high"`.
- **Tùy chọn giữ ảnh gốc**: Biến môi trường `IMAGE_KEEP_ORIGINAL=false` mặc định chỉ lưu các biến thể WebP đã tối ưu để tiết kiệm ổ đĩa cá nhân; khi bật `IMAGE_KEEP_ORIGINAL=true`, hệ thống lưu thêm biến thể `ORIGINAL`. Trong quá trình chạy script migration dữ liệu cũ, ảnh nguồn tuyệt đối không bị xóa hay chỉnh sửa.
- **Tên khóa đối tượng an toàn**: Hệ thống sinh `object_key` theo mẫu `<prefix>/<yyyy-mm>/<uuid>-<variant>.webp`, loại bỏ hoàn toàn nguy cơ Path Traversal hay xung đột tên tệp do người dùng đặt.
