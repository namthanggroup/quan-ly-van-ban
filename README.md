# Nam Thắng eOffice — Hệ thống Ban hành & Ký số Văn bản Đa công ty (Nam Thắng Group)

Ứng dụng quản lý, trình ký trực quan trên tệp PDF và ban hành văn bản đa công ty thuộc **Tập đoàn Nam Thắng Group**, đồng bộ 100% chuẩn thiết kế `Impeccable Operate Mode` với hệ sinh thái phần mềm Tập đoàn.

## 1. Cấu hình Cơ sở dữ liệu (Microsoft SQL Server)

Cấu hình kết nối được lưu tại tệp `.env` (sao chép từ `.env.example`):
- **Database**: `namthang-office` (Microsoft SQL Server)
- **Các bảng chính**: `companies`, `doc_types`, `doc_sequences`, `users`, `user_companies`, `documents`, `document_approvers`, `document_logs`, `cloud_files`, `system_settings`.

## 2. Cách khởi chạy ứng dụng

Nhấp đúp vào tệp **`start-app.bat`** trong thư mục `C:\Users\Admin\Desktop\App-NamThangoffice` hoặc chạy lệnh:

```powershell
cd C:\Users\Admin\Desktop\App-NamThangoffice
npm.cmd start
```

Mở trình duyệt tại địa chỉ: **http://localhost:4000**

## 3. Quy trình khởi tạo và sử dụng thực tế

1. **Đăng ký các tài khoản thực tế (`/register`)**:
   - Tạo tài khoản kèm hình chữ ký cá nhân (tải ảnh tự động tách nền trắng hoặc ký tay trực tiếp).
   - Ở lần tạo tài khoản đầu tiên khi chưa có Công ty, bạn có thể nhập trực tiếp Mã công ty (VD: `NTRG`) và Tên công ty (VD: `CÔNG TY CỔ PHẦN NAM THẮNG RẠCH GIÁ`) ngay trên màn hình Đăng ký.
   - Tạo đủ các cấp vai trò cần kiểm thử: `HR` (Nhân sự), `DEPT_HEAD` (Trưởng phòng Nhân sự, Trưởng phòng CNTT...), `DIRECTOR` (Giám đốc Chi nhánh), `CHAIRMAN` (Chủ tịch Tập đoàn).
2. **Tạo & Trình ký văn bản (`/create`)**:
   - Chọn Công ty phát hành & Loại văn bản (có nút `+ Thêm loại VB` nhanh ngay trên form như `CV` - Công văn, `TB` - Thông báo, `QD` - Quyết định...).
   - Hệ thống tự động cấp số tăng dần theo chuẩn `01/2026/NTRG/CV`.
   - Nhân sự tải tệp PDF (hoặc soạn nhanh chuẩn thể thức), kéo thả đặt chữ ký lên trang văn bản để **ký trước**, chọn các Trưởng phòng và Giám đốc Chi nhánh.
3. **Phê duyệt, Trả về & Thu hồi (`/documents/:id`)**:
   - Các Trưởng phòng ký đủ -> tự động trình lên Giám đốc Chi nhánh.
   - Giám đốc Chi nhánh chọn **Ký & Ban hành ngay** hoặc **Ký & Trình tiếp Chủ tịch Tập đoàn**.
   - Các cấp lãnh đạo có quyền **Không ký & Ghi chú trả về Nhân sự**; Nhân sự có quyền **Thu hồi để chỉnh sửa** khi người nhận chưa ký.
