# Vòng quay Blue Moon Hạ Long

Ứng dụng Node.js 22+ phục vụ vòng quay, API và trang quản trị từ cùng một địa chỉ HTTPS. GitHub Pages chỉ phục vụ tệp tĩnh.

1. Tạo cơ sở dữ liệu PostgreSQL trong Neon.
2. Trong cấu hình bí mật của dịch vụ Node.js, lưu URL kết nối của Neon vào `DATABASE_URL` và đặt `ADMIN_PASSWORD` ngẫu nhiên, ít nhất 24 ký tự ASCII. Giữ hai giá trị này ngoài mã nguồn.
3. Cài gói bằng `npm ci`. Chạy `npm run migrate` để tạo bảng, sau đó chạy `npm start`.
4. Trên địa chỉ HTTPS của dịch vụ, mở `/` để quay và `/admin` để xem 100 lượt mới nhất. Tài khoản quản trị là `admin`.

PostgreSQL ghi kết quả và thời điểm mở lại lượt theo Gmail hoặc số điện thoại. Tổng trọng số là 90 như bản GitHub Pages. Hệ thống bắt đầu ghi lịch sử mới khi triển khai.
