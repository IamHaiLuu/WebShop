# Hướng Dẫn Cấu Hình Cloudflare Tunnel & Bảo Vệ Truy Cập Từ Internet (Tùy Chọn)

**Julie WebShop 2.0** hoạt động hoàn chỉnh 100% trên máy cá nhân tại `http://localhost:8080` **mà không cần Cloudflare Tunnel**. Cloudflare Tunnel chỉ là thành phần tùy chọn (Docker Compose profile `tunnel`) khi bạn chủ động muốn truy cập cửa hàng từ bên ngoài Internet thông qua tên miền riêng mà không cần mở cổng router (port forwarding).

---

## 1. Nguyên Tắc Bảo Mật Bắt Buộc Khi Mở Tunnel

1. **Cô lập tuyệt đối trong `edge-network`**: Container `webshop-cloudflared` chỉ kết nối với mạng `edge-network` và **chỉ được phép chuyển tiếp lưu lượng HTTP vào `http://webshop-nginx:80`**.
2. **Cấm chuyển tiếp dịch vụ dữ liệu nội bộ**: Tuyệt đối không tạo Public Hostname trỏ tới `webshop-postgres:5432`, `webshop-redis:6379`, `webshop-garage:3900`, `webshop-garage:3903`, `webshop-backend:4000` hay Docker Socket.
3. **Không hardcode Tunnel Token**: Khóa `CLOUDFLARE_TUNNEL_TOKEN` chỉ được khai báo trong tệp `.env` cục bộ (đã nằm trong `.gitignore`).
4. **Phòng thủ hai lớp cho `/admin`**: Sử dụng **Cloudflare Access (Zero Trust)** chặn ở biên kết hợp với cơ chế xác thực Session + RBAC của NestJS Backend (Backend không bao giờ tin tưởng mù quáng vào Cloudflare Access một mình).

---

## 2. Các Bước Thiết Lập Trên Cloudflare Zero Trust Dashboard

1. **Thêm tên miền vào Cloudflare**: Đưa domain cá nhân của bạn (ví dụ `example.com`) về cặp Nameserver của Cloudflare.
2. **Tạo Tunnel**:
   - Truy cập **Cloudflare Zero Trust** -> **Networks** -> **Tunnels** -> **Create a tunnel** -> chọn **Cloudflared**.
   - Đặt tên tunnel (ví dụ `webshop-home-pc`) và sao chép chuỗi **Tunnel Token** (dạng `eyJhIjoi...`).
3. **Cấu hình Public Hostname kết nối vào Nginx**:
   - **Subdomain**: `shop` (hoặc để trống cho root domain) | **Domain**: `example.com`.
   - **Service Type**: `HTTP` | **URL**: `webshop-nginx:80`.
4. **Bảo vệ phân hệ quản trị bằng Cloudflare Access**:
   - Vào **Access** -> **Applications** -> **Add an application** -> **Self-hosted**.
   - Bảo vệ đường dẫn: `shop.example.com/admin*` và `shop.example.com/api/v1/dashboard*`, `shop.example.com/api/v1/roles*`.
   - Tạo Policy **Allow** chỉ cho phép địa chỉ Email quản trị viên của bạn xác thực qua One-Time PIN hoặc Google Workspace.
5. **Cấu hình Cache Rules trên Cloudflare**:
   - Tạo **Cache Rule** đặt **Bypass Cache** cho các đường dẫn: `/api/*` (ngoại trừ `/api/v1/media/*` công khai đã có `Cache-Control: public`), `/admin*`, `/auth/*`, `/cart/*`, `/favorites*`, `/order/*`, `/payment/*`.
   - Header `Cache-Control: no-store, private` từ `infrastructure/nginx/nginx.conf` cũng tự động ngăn CDN lưu đệm dữ liệu cá nhân.

---

## 3. Bật & Tắt Tunnel Trên Máy Cá Nhân

### Khai báo trong `.env`
```dotenv
APP_PUBLIC_URL=https://shop.example.com
COOKIE_SECURE=true
PAYMENT_MOCK_ENABLED=false
CLOUDFLARE_TUNNEL_TOKEN=eyJhIjoi...
```
> *Lưu ý an toàn*: Ngay cả khi quên tắt `PAYMENT_MOCK_ENABLED`, `env.config.ts` của Backend có cơ chế tự động vô hiệu hóa cổng thanh toán giả lập (`PAYMENT_MOCK_ENABLED = false`) khi phát hiện `NODE_ENV=production` và `APP_PUBLIC_URL` là domain `https://` công cộng!

### Khởi chạy kèm Tunnel
```powershell
docker compose --profile tunnel up -d
```

### Tắt ngay lập tức truy cập từ Internet khi không sử dụng (vẫn giữ WebShop chạy local)
```powershell
docker compose --profile tunnel stop webshop-cloudflared
docker compose --profile tunnel rm -f webshop-cloudflared
```
