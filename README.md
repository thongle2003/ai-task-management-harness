# AI Task Management Harness

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: Draft — blocked before build

Harness dự kiến chuyển yêu cầu công việc thành proposal task, điều phối agent phân tích và kiểm tra, chờ người dùng duyệt, rồi thực thi và đọc lại kết quả qua Agent Teams.

**Repository hiện chỉ chứa contract và blueprint. Chưa có source harness, test suite, bản cài đặt hoặc kết quả nghiệm thu end-to-end.** Không có run/proposal/approval hợp lệ cho build trong session bàn giao này. Commit GitHub và checksum tài liệu không thay thế approval qua run protocol.

## Đọc tài liệu

| Tài liệu | Nội dung |
|---|---|
| [Contract](docs/contract.md) | Yêu cầu, phạm vi, tiêu chí hoàn tất, hai loại approval |
| [Thiết kế](docs/architecture.md) | Hai agent dự kiến, quyền, input/output, điều phối, state và recovery |
| [Discovery và bằng chứng](docs/capability-evidence.md) | Điều đã quan sát, thông tin kế thừa, capability chưa xác minh |
| [Điều kiện cài đặt](docs/setup.md) | Trạng thái repository thực tế và điều kiện mở khóa build/cài đặt |
| [Workflow sử dụng](docs/user-guide.md) | Xem proposal, duyệt/từ chối/hủy, theo dõi, kiểm tra kết quả — ở mức thiết kế |
| [Kế hoạch kiểm chứng](docs/verification-plan.md) | Ma trận yêu cầu/test và các mức bằng chứng phải thu thập |
| [Bàn giao](docs/handoff.md) | Những gì đã giao, còn thiếu và thứ tự tiếp tục |

## Phương án nhỏ nhất được đề xuất

1. **Planner agent** nhận context tối thiểu và đề xuất task theo schema thực sự được discovery.
2. **Assurance agent** kiểm tra độc lập ở hai pha: review trước approval và verify sau thực thi. Agent này không sửa proposal hoặc task.
3. **Harness** làm coordinator, policy broker, state writer và executor xác định. Executor là thành phần thực thi, không cần thêm một agent LLM có quyền ghi task.

Đây là thiết kế có điều kiện: chỉ được gọi là multi-agent sau khi chứng minh có hai thực thể agent riêng và cưỡng chế quyền qua route thực thi. Tool subagent của session Codex chưa chứng minh harness có thể sử dụng chúng như SDK hoặc giới hạn capability từng role.

## Điểm bị chặn

- Chưa có run protocol và approval route gốc trong tool catalog của session.
- Chưa gọi được Agent Teams task API hoặc lấy được schema/CAS trong session này.
- Chưa có adapter runtime được xác minh cho việc chạy agent với quyền giới hạn.
- Chưa có build approval hợp lệ; chưa được materialize source/test ngoài protocol.

Người dùng đã yêu cầu đưa nội dung lên GitHub. Việc lưu blueprint vào repository chỉ bàn giao tài liệu, không cấp phép build và không cấp phép mutation task.

Không cài package hoặc chạy lệnh khởi động từ repository này: chưa có ứng dụng có thể chạy. Xem [điều kiện cài đặt](docs/setup.md) để tiếp tục đúng quy trình.
