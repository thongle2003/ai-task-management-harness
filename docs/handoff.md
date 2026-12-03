# Bàn giao và bước tiếp tục

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: Draft — design-only handoff

## 1. Đã có

- Contract gộp yêu cầu gốc với multi-agent, build và bàn giao.
- Blueprint hai agent dự kiến; Executor nằm trong harness; một state writer, quyền và input/output từng pha.
- Approval binding, invalidation, audit, recovery, partial/unknown và quy tắc conflict.
- Discovery matrix phân biệt observed/exposed/reported/design/unknown.
- Điều kiện cài đặt và workflow người dùng, ghi rõ chưa có ứng dụng chạy được.
- Ma trận kiểm chứng có test case/requirement IDs; mọi test sản phẩm hiện NOT RUN.

## 2. Chưa có

Source/config/test suite harness; build run/proposal/approval hợp lệ; schema/task API hiện hành; adapter agent enforce quyền; runtime verification; install smoke test và E2E người dùng. Không có bằng chứng lỗi fsync cũ đã được khắc phục.

Không có checksum hoặc Git commit nào trong bàn giao được gọi là proposal digest của run protocol. Việc push tài liệu không làm thay đổi trạng thái build blocked.

## 3. Review và kiểm tra bàn giao

Reviewer độc lập của session đã đọc blueprint và nêu hai điểm: fence coordinator khi recovery/cancel, và operation phụ thuộc trong cùng proposal. Thiết kế đã bổ sung DEC-04/05 và TC-23/24 để giới hạn V1. Đây là design review, không phải approval của người dùng, test harness hoặc bằng chứng quyền runtime. Xem [báo cáo kiểm tra tài liệu](../evidence/document-check.md).

## 4. Thứ tự tiếp tục bắt buộc

1. Chuyển sang session có DSH run protocol và approval route gốc. Xác định checkout đích; discovery lại task schema/CAS và runtime agent theo [capability-evidence.md](capability-evidence.md).
2. Nếu runtime thiếu multi-agent enforceable, ghi chính xác gap. Duy trì blueprint tương thích; không giả lập SDK hoặc gọi role trong prompt là agent độc lập.
3. Tạo run và build proposal qua protocol, gắn bản contract/blueprint cụ thể với revision/digest hợp lệ; trình người dùng duyệt qua route đó.
4. Sau approval, materialize implementation nhỏ nhất; chạy test theo [verification-plan.md](verification-plan.md); cập nhật docs theo source/entrypoint/config thực tế.
5. Thử cài đặt và workflow; ghi evidence riêng cho source, runtime và UAT. Bàn giao source/test/docs cùng phần còn chưa nghiệm thu và recovery state nếu có.
6. Đồng bộ code và evidence đã lọc secret vào repository theo authorization của người dùng, giữ nguyên approval gate nghiệp vụ.

Chưa có proposal hợp lệ để người dùng duyệt build trong session này. Không yêu cầu người dùng nhắn “duyệt” tại chat để thay cho route còn thiếu.
