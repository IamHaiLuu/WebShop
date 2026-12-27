# Kiến Trúc Lưu Trữ Đối Tượng Tự Host Với Garage (Garage Object Storage)

WebShop 2.0 thay thế hoàn toàn dịch vụ lưu trữ đám mây bên ngoài (Cloudinary) bằng **Garage Object Storage (`dxflrs/garage:v1.0.1`)** chạy cục bộ qua Docker theo mô hình **Single Node**, giao tiếp thông qua chuẩn S3 (`@aws-sdk/client-s3` v3).

> [!WARNING]
> **Giới hạn dự phòng phần cứng của mô hình Single Node**:
> Chế độ Garage Single Node (`replication_factor = 1`) lưu toàn bộ metadata và khối dữ liệu ra các Docker Persistent Volumes độc lập với vòng đời container, đảm bảo không mất ảnh khi xóa/tái tạo container. Tuy nhiên, mô hình 1 node trên một máy cá nhân **KHÔNG có khả năng dự phòng phần cứng khi ổ cứng vật lý bị hỏng**. Người vận hành bắt buộc phải chạy script `scripts/backup/backup.ps1` (hoặc `backup.sh`) định kỳ sang ổ đĩa vật lý khác hoặc NAS.

---

## 1. Thiết Kế Trừu Tượng Hóa (`StorageProvider` Adapter Pattern)

Các phân hệ nghiệp vụ (`ProductsModule`, `CategoriesModule`, `UsersModule`, `MediaModule`) **không phụ thuộc trực tiếp** vào Garage. Toàn bộ thao tác lưu trữ đi qua interface `StorageProvider` tại `apps/backend/src/modules/storage/storage.module.ts`:

- `upload(input)`: Tải buffer nhị phân cùng `Content-Type` và `Cache-Control` lên bucket chỉ định.
- `download(bucket, key)`: Đọc luồng dữ liệu đối tượng từ S3 endpoint nội bộ.
- `delete(bucket, key)`: Xóa đối tượng an toàn khi không còn bản ghi tham chiếu.
- `exists(bucket, key)`: Kiểm tra sự tồn tại của object key (`HeadObject`).
- `getMetadata(bucket, key)`: Truy xuất kích thước, `ETag`, `Content-Type` và thời điểm cập nhật.
- `getPresignedUrl(bucket, key, expiresInSeconds)`: Sinh URL ký tạm thời có thời hạn ngắn khi cần thiết.

Class `GarageStorageProvider` triển khai interface trên với cấu hình `forcePathStyle: true` và `region: "garage"`, cho phép tương lai chuyển sang cụm Garage đa node, MinIO hoặc Ceph RGW chỉ bằng cách thay biến môi trường mà không phải sửa bất kỳ dòng logic nghiệp vụ nào.

---

## 2. Phân Tách Bucket & Nguyên Tắc Đặc Quyền Tối Thiểu

Khi khởi động, script `infrastructure/garage/bootstrap-garage.mjs` kết nối tới Admin API nội bộ (`http://webshop-garage:3903`) để cấp phát layout Single Node, tạo 4 **Private Buckets** và gắn một khóa S3 ứng dụng riêng biệt (`S3_ACCESS_KEY` / `S3_SECRET_KEY`, `owner: false` — không sử dụng Admin Token cho các thao tác S3 thông thường):

| Bucket | Mục đích (`MediaPurposeEnum`) | Quyền truy cập qua `/api/v1/media/:id` | Chính sách HTTP Cache |
| :--- | :---: | :--- | :--- |
| `product-images` | `PRODUCT` | Công khai (chỉ đọc qua Media API; chỉ `ADMIN`/`STAFF` được tải lên) | `public, max-age=86400, stale-while-revalidate=604800` + `ETag` |
| `category-images` | `CATEGORY` | Công khai (chỉ `ADMIN`/`STAFF` được tải lên) | `public, max-age=86400, stale-while-revalidate=604800` + `ETag` |
| `user-avatars` | `AVATAR` | Riêng tư: chỉ chủ tài khoản, `STAFF` hoặc `ADMIN` | `private, no-store, max-age=0` |
| `documents` | `DOCUMENT` | Riêng tư nghiêm ngặt: chỉ người tải lên hoặc `ADMIN` | `private, no-store, max-age=0` |

---

## 3. Cô Lập Mạng & Bảo Toàn Dữ Liệu

1. **Không mở cổng ra Internet**: Trong `docker-compose.yml`, container `webshop-garage` chỉ nằm trong mạng nội bộ `data-network` (`internal: true`), hoàn toàn không publish cổng `3900` (S3 API) hay `3903` (Admin API) ra host, Nginx hoặc Cloudflare Tunnel.
2. **Không lưu ảnh vào PostgreSQL**: Tuyệt đối không lưu chuỗi Base64 hay cột `BYTEA` nhị phân trong PostgreSQL. Bảng `media` chỉ lưu siêu dữ liệu (`id`, `bucket`, `object_key`, `original_filename`, `mime_type`, `size`, `width`, `height`, `checksum`, `variant`, `created_at`).
3. **Persistent Volumes**:
   - `webshop_garage_meta` -> `/var/lib/garage/meta` (SQLite cluster layout & bucket metadata).
   - `webshop_garage_data` -> `/var/lib/garage/data` (khối dữ liệu đối tượng đã khử trùng lặp).
4. **Cơ chế chống mồ côi & chống xóa nhầm**:
   - Nếu quá trình ghi metadata vào PostgreSQL thất bại sau khi đã tải file lên Garage, `MediaService` tự động thực hiện bù trừ (rollback `storage.delete`) ngay lập tức để không sinh file rác.
   - Khi gọi `DELETE /api/v1/media/:id`, hệ thống đếm toàn bộ tham chiếu từ `products`, `product_images`, `categories` và `users`; nếu còn bất kỳ bản ghi hoạt động nào đang sử dụng ảnh, yêu cầu xóa sẽ bị từ chối với mã `409 Conflict`.
