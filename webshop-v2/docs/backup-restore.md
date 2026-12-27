# Chiến Lược Lưu Trữ Bền Vững, Sao Lưu & Phục Hồi (Backup & Restore)

Bảo toàn 100% quyền làm chủ dữ liệu và khả năng phục hồi thảm họa là ưu tiên cốt lõi của **Julie WebShop 2.0**.

> [!IMPORTANT]
> **Nguyên tắc 3-2-1 trên máy tính cá nhân**:
> Docker Persistent Volumes hoặc bản sao lưu nằm trên **cùng một ổ cứng vật lý** với hệ điều hành chỉ bảo vệ bạn khi cập nhật/xóa container, **KHÔNG bảo vệ được khi ổ SSD/HDD hỏng cơ học hoặc nhiễm mã độc tống tiền**. Hãy luôn trỏ biến `BACKUP_TARGET_DIR` (hoặc tham số `-TargetDir`) sang **ổ cứng rời thứ hai** hoặc **ổ mạng NAS**.

---

## 1. Phân Tách Dữ Liệu Khỏi Vòng Đời Container

Toàn bộ dữ liệu có trạng thái trong `docker-compose.yml` được ánh xạ ra 6 Persistent Volumes độc lập:

| Tên Volume | Container gắn kết | Đường dẫn trong Container | Nội dung lưu trữ |
| :--- | :--- | :--- | :--- |
| `webshop_postgres_data` | `webshop-postgres` | `/var/lib/postgresql/data` | Toàn bộ 18 bảng giao dịch PostgreSQL 16. |
| `webshop_redis_data` | `webshop-redis` | `/data` | Nhật ký AOF (`appendonly.aof`) lưu phiên đăng nhập. |
| `webshop_garage_meta` | `webshop-garage` | `/var/lib/garage/meta` | Metadata layout & chỉ mục bucket SQLite của Garage. |
| `webshop_garage_data` | `webshop-garage` | `/var/lib/garage/data` | Toàn bộ khối dữ liệu ảnh WebP đã khử trùng lặp. |
| `webshop_app_logs` | `webshop-backend` | `/app/logs` | Nhật ký vận hành ứng dụng Backend. |
| `webshop_nginx_logs` | `webshop-nginx` | `/var/log/nginx` | Nhật ký truy cập JSON có cấu trúc và error logs của Nginx. |

Việc chạy `docker compose restart`, `docker compose up -d --build` hoặc `docker compose up -d --force-recreate` hoàn toàn không làm mất bất kỳ bản ghi hay hình ảnh nào.

---

## 2. Quy Trình Sao Lưu Nhất Quán (`scripts/backup/`)

Hệ thống cung cấp script cho cả Windows PowerShell (`scripts/backup/backup.ps1`) và Linux/macOS (`scripts/backup/backup.sh`):

```powershell
# Sao lưu mặc định vào ./backups (hoặc BACKUP_TARGET_DIR trong .env)
.\scripts\backup\backup.ps1

# Sao lưu trực tiếp sang ổ cứng ngoài hoặc NAS
.\scripts\backup\backup.ps1 -TargetDir "E:\NAS-Backups\WebShop2"
```

Mỗi lần chạy tạo một thư mục đóng dấu thời gian `webshop-backup-YYYYMMDD-HHMMSS/` gồm 4 bước kiểm định:
1. **PostgreSQL (`postgres/webshop_v2.dump`)**: Xuất định dạng nén tùy chỉnh (`pg_dump -Fc`) đảm bảo tính nhất quán snapshot MVCC ngay cả khi cửa hàng đang có giao dịch, kiểm tra danh mục bảng bằng `pg_restore --list` và tính mã băm **SHA-256**.
2. **Garage Object Storage (`garage/`)**: Thực thi `s3-archive-helper.mjs export` qua S3 API nội bộ (không copy sống tệp SQLite đang mở để tránh hỏng dữ liệu), tải toàn bộ đối tượng từ 4 bucket kèm `Content-Type`, kích thước và mã băm **SHA-256** của từng tệp vào `garage-manifest.json`.
3. **Cấu hình hạ tầng phi nhạy cảm (`config/`)**: Lưu bản sao `docker-compose.yml`, `nginx.conf`, `garage.toml`, `.env.example` (tuyệt đối không tự động xuất khóa bí mật dạng rõ ra bản backup thường).
4. **Biên bản xác thực (`backup-manifest.json`)**: Ghi nhận trạng thái `VERIFIED` cùng mã SHA-256 tổng thể.

---

## 3. Quy Trình Phục Hồi Hai Chế Độ An Toàn (`scripts/restore/`)

Script phục hồi (`scripts/restore/restore.ps1` / `restore.sh`) được thiết kế với **cơ chế khóa an toàn mặc định**:

### Chế độ 1 — Kiểm thử phục hồi cô lập (Mặc định `-TestMode`, 100% không ghi đè dữ liệu thật)
```powershell
.\scripts\restore\restore.ps1 -BackupDir ".\backups\webshop-backup-20261227-133500"
```
- Đối chiếu mã băm SHA-256 của tệp `webshop_v2.dump` và từng tệp ảnh Garage với `backup-manifest.json`.
- Tự động khởi tạo một cơ sở dữ liệu tạm thời riêng biệt (`webshop_v2_restore_verify_<timestamp>`), nạp toàn bộ bản sao lưu bằng `pg_restore`, thống kê đối chiếu số lượng `users`, `categories`, `products`, `media`, `orders` rồi tự động xóa sạch DB tạm. Dữ liệu đang chạy hoàn toàn không bị tác động.

### Chế độ 2 — Phục hồi trực tiếp lên hệ thống (`-LiveRestore -ConfirmToken "RESTORE-LIVE"`)
Chỉ khi quản trị viên truyền tường minh mã xác nhận `RESTORE-LIVE`, script mới tiến hành ghi đè database và đồng bộ lại toàn bộ bucket/object vào Garage:
```powershell
.\scripts\restore\restore.ps1 `
  -BackupDir ".\backups\webshop-backup-20261227-133500" `
  -LiveRestore `
  -ConfirmToken "RESTORE-LIVE"
```
