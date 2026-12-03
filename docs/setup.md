# Cài đặt và cấu hình: điều kiện sẵn sàng

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: Draft — chưa có bản cài đặt

## 1. Trạng thái thực tế

Repository này chỉ chứa Markdown và bằng chứng bàn giao tài liệu. Chưa có manifest package, dependency lockfile, executable, migration, config loader hoặc test suite. **Chưa thể cài hoặc khởi chạy harness từ repo.** Không có lệnh `npm install`, `pip install` hay CLI harness nào đã được xác minh.

Việc đọc/clone tài liệu không cài runtime. Hướng dẫn bên dưới là checklist mở khóa build và yêu cầu đối với hướng dẫn cài đặt tương lai; chưa phải bằng chứng đã cài thành công.

## 2. Prerequisites phải xác minh trước build

| ID | Điều kiện | Cách xác minh | Nếu không đạt |
|---|---|---|---|
| SET-01 | Checkout đúng dự án, có hướng dẫn và baseline | Xác nhận repository/commit và file thực tế | Dừng chọn stack/scaffold |
| SET-02 | DSH run protocol truy cập được | Discovery gốc → create run → đọc lại run và state | Dừng trước freeze/approval/materialize |
| SET-03 | Persistence bền vững | Ghi/đọc qua protocol thành công; xử lý lỗi fsync bằng cơ chế hỗ trợ | Block; không bỏ durability để đi tiếp |
| SET-04 | Approval route hoạt động | Có thể lưu và xác minh quyết định người dùng gắn đúng proposal | Block build, không thay bằng chat consent |
| SET-05 | Agent Teams capability | Schema + scoped read/list + semantics create/update/CAS được xác nhận | Giữ capability chưa xác minh ở trạng thái disabled |
| SET-06 | Runtime agent với enforcement | Hai identity/worker độc lập, tool/capability deny test và credential isolation | Không bật/tuyên bố multi-agent |
| SET-07 | Scope thử nghiệm | Người dùng cấp scope phù hợp cho mutation test qua protocol | Chỉ đọc hoặc giữ trạng thái chưa nghiệm thu |

Không yêu cầu người dùng gửi token trong chat hoặc commit token vào repo. Credential phải do cơ chế runtime đã xác minh cấp cho broker; worker không nhận token đó.

## 3. Cấu hình dự kiến, chưa phải key/biến môi trường đã hỗ trợ

Cần cấu hình: scope backend được cấp, allowlist operation, schema/policy revision, identity của hai worker, approval authority và expiration policy, nơi lưu state/audit/artifact, timeout/cancel, giới hạn read retry và retention/access control. Không có tên env var, file config hoặc giá trị mặc định được invent ở giai đoạn này.

Quyền: Planner chỉ dữ liệu cần phân tích; Assurance chỉ dữ liệu/receipt cần đánh giá; broker giữ task credential và route guard; approval authority xác thực người dùng. Agent không được gọi spawn hoặc cấp quyền cho agent khác. Task create/update chỉ do broker dispatch theo proposal hợp lệ.

## 4. Thứ tự triển khai sau khi mở khóa

1. Làm lại discovery và lưu evidence như [capability-evidence.md](capability-evidence.md).
2. Tạo build run và proposal qua protocol gốc; gắn contract/blueprint với revision/digest hợp lệ; trình người dùng duyệt qua approval route.
3. Chỉ sau approval, chọn stack theo repo thực tế và triển khai adapter cần thiết, coordinator, broker, persistence, worker và verification. Không thêm plugin nếu adapter/capability hiện có đã đủ.
4. Tạo hướng dẫn cài đặt có lệnh thật từ manifest/entrypoint/config thực; liệt kê OS/runtime version, auth/scope, persistence, dependency, cách khởi chạy và readiness probe.
5. Thực hiện hướng dẫn trên checkout sạch hoặc môi trường được mô tả, chạy bộ test thích hợp và flow người dùng. Ghi từng lệnh, exit code, phiên bản và evidence đã lọc secret.
6. Chỉ đánh dấu “cài đặt đã xác minh” cho cấu hình thực sự đã chạy. Phần không có credential/runtime phải ghi chưa nghiệm thu.

## 5. Xử lý lỗi sẵn sàng

- **Thiếu protocol/approval:** chuyển sang session có route gốc; không tự làm local JSON approval thay thế.
- **EPERM/fsync:** giữ error/evidence và không dispatch; kiểm tra qua công cụ hỗ trợ của runtime, không tuyên bố đã sửa khi chưa tái kiểm chứng.
- **Thiếu schema hoặc CAS:** không tự suy ra field/revision; update chưa được bật nếu không có bảo vệ stale phù hợp.
- **Worker có route ghi rộng:** coi enforcement chưa đạt; chưa phát hành multi-agent.
- **Hướng dẫn chỉ mới viết:** ghi NOT RUN; không coi checklist hoặc design review là install smoke test.

Trạng thái hiện tại: SET-01 chưa có checkout source; SET-02/04/05/06 chưa đủ capability/evidence; chưa bắt đầu cài đặt. Thư mục tài liệu và repo GitHub không phải harness đã materialize.
