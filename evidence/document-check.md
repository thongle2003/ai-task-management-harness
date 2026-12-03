# Bằng chứng kiểm tra bàn giao tài liệu

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: Kiểm tra tài liệu; không phải test harness

**Lịch sử:** báo cáo này ghi trạng thái design-only ở commit 7ba1f95, trước authorization build local. Trạng thái source/test hiện tại xem [local-build.md](local-build.md); các câu “chưa có source/test” bên dưới chỉ áp dụng thời điểm báo cáo cũ.

## Phạm vi

Bộ bàn giao hiện có chín file Markdown: README, bảy tài liệu trong `docs/` và báo cáo này. Các nội dung là contract, blueprint, discovery và hướng dẫn ở mức thiết kế. Không có source hoặc test sản phẩm; 24 test case trong verification plan đều NOT RUN.

## Design review độc lập

Coordinator của session giao tác vụ chỉ đọc cho subagent `blueprint_check` bằng `collaboration.spawn_agent` với context không kế thừa transcript. Reviewer được yêu cầu tìm câu hỏi quan trọng trước khi lập kế hoạch, không sửa file hoặc thực thi mutation. Giới hạn trong lời giao việc không được coi là runtime enforcement.

Reviewer ban đầu phát hiện:

1. **P1 — dispatch/recovery:** state CAS chưa ngăn coordinator cũ tiếp tục phát side effect sau cancel hoặc takeover.
2. **P2 — operation dependency:** nhiều update cùng task hoặc output dependency có thể tự làm precondition stale và khiến verify cuối run mâu thuẫn.

Sửa thiết kế: dispatch commitment bền vững, tuần tự hóa với cancel, chỉ takeover sau bằng chứng instance cũ dừng/fence; V1 chỉ nhận operation độc lập, tối đa một update mỗi task. Contract thêm DEC-04/05, test plan thêm TC-23/24. Reviewer đã đọc lại và xác nhận hai finding được giải quyết ở mức thiết kế, không thấy mâu thuẫn quan trọng còn lại. Review không cấp build/task approval.

## Kiểm tra tự động đối với tài liệu

Kiểm tra bằng PowerShell đọc file, đối chiếu đích của Markdown relative link và cặp code fence; rà soát các tuyên bố readiness/test và việc không có source/test. Command thực tế trả exit code 0: 9 file Markdown, 0 file loại khác, 0 link nội bộ mất đích, 0 code fence lỗi, 24 test case dự kiến và 0 test sản phẩm đã chạy. Checksum tài liệu chỉ dùng kiểm tra toàn vẹn, không phải digest của run protocol.

Giới hạn: kiểm tra link chỉ xác nhận file đích cục bộ tồn tại; không kiểm tra anchor hoặc mọi URL ngoài. Không chạy test harness, task API probe, approval runtime, install smoke hoặc E2E. Bản thân design review không chứng minh multi-agent của sản phẩm hoạt động.

## GitHub

Đích được người dùng yêu cầu: `thongle2003/ai-task-management-harness`. Connector tạo repo bị 403, đọc repo mới bị 404; repo được tạo bằng GitHub UI, lúc tạo có nhãn Private. Git transport truy cập được remote rỗng và push commit nội dung `a606dd836d864dfd450c624bc5b1114fd8a253c8` thành công.

Lần đọc remote ngay sau push trả HTTP 403 “Your repository is disabled”. Giao diện web vẫn hiển thị đúng commit, thư mục docs/evidence và nội dung README. Cùng lần kiểm tra đó, UI hiển thị Public dù lúc tạo đã chọn Private; đã dùng Settings chuyển lại Private và xác nhận trên trang Code. Chưa xác định nguyên nhân các trạng thái bất thường, không suy ra do Git làm đổi visibility.

Sau khi xác nhận Private, lệnh `git ls-remote origin refs/heads/main` chạy lại thành công, exit code 0, trả đúng SHA trên; SHA khớp `git rev-parse HEAD`, working tree sạch. Không còn lỗi remote read ở lần kiểm chứng này. Commit bàn giao cuối sẽ bao gồm cập nhật evidence; đối chiếu remote lần cuối được báo trong chat.

## Trạng thái còn bị chặn

Chưa có DSH run/proposal/approval hợp lệ, task schema/API hoặc adapter enforce quyền. Không có build source/test ngoài protocol. Việc lưu repo tài liệu không mở khóa các bước này. Các capability báo lại từ session cũ giữ nguyên nhãn REPORTED trong discovery matrix.
