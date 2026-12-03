# Task Management Harness cho Agent Teams

Preset **Task Management (Agent Teams)** chạy trên DeepSeek Harness 0.2.2-rc.5. Nó dùng agent DeepSeek đã cấu hình, Reviewer với bộ công cụ riêng và yêu cầu phê duyệt trước khi tạo task. Sau khi ghi, harness đọc lại ID, tên và mô tả từ Agent Teams. Kết quả được lưu kèm mã run để mở lại trong phiên Team gốc.

Trong **Plugins → Add plugin**, nhập `https://github.com/thongle2003/ai-task-management-harness/archive/refs/heads/main.tar.gz` và dùng **Official npm registry**. Bấm **Install**, rồi **Enable now**. Mở phiên mới và chọn preset **Task Management (Agent Teams)**.

Để thử một run, chọn Team của phiên rồi yêu cầu chia công việc hoàn thành tính năng đăng nhập thành bốn task có tiêu chí hoàn tất. Xem proposal trước khi mở xác nhận. Sau khi duyệt, yêu cầu thực thi đúng run và đọc lại danh sách task. Mỗi lần sửa sẽ tạo phiên bản đề xuất mới.

Bundle dùng SQLite để lưu run trong DSH home. Task nghiệp vụ nằm trong Agent Teams. Để xem tiếp run, dùng phiên Team gốc và mã run.

Chạy kiểm thử từ root repo bằng `npm.cmd run test:agent-teams`.
