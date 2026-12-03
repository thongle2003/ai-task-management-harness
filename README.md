# AI Task Management Harness

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Runnable local demo; real integrations disabled

Harness đã có source, CLI và test cho proposal → review → người dùng duyệt → execute → read-back verification. State, audit và receipt được lưu trong SQLite để kiểm tra và khôi phục.

**Đây là bản local dùng fake task backend và worker mô phỏng xác định. Chưa tích hợp Agent Teams, DSH approval service hoặc LLM/Agent Teams multi-agent runtime.** Adapter thật chưa xác minh bị vô hiệu hóa. Người dùng đã cho phép build/test trong Codex; thao tác ghi task thật vẫn cần approval hợp lệ của runtime đích.

## Chạy thử

Cần Node.js 26+; bản đã kiểm tra là 26.13.0 trên Windows. Không có dependency ngoài, không cần npm install.

~~~powershell
npm.cmd test
node src/cli.mjs doctor --mode demo
$draft = node src/cli.mjs plan --mode demo --scope demo-team --request "Thiết kế đăng nhập; Viết kiểm thử đăng nhập" | ConvertFrom-Json
node src/cli.mjs show --mode demo --run $draft.id
node src/cli.mjs approve --mode demo --run $draft.id --revision $draft.proposal.revision --digest $draft.proposal.digest
node src/cli.mjs execute --mode demo --run $draft.id
node src/cli.mjs tasks --mode demo --scope demo-team
~~~

Approval là quyết định riêng của operator đang dùng CLI local, chỉ cho backend demo. Reviewer không thể tạo quyết định này. Nếu bỏ --mode demo, CLI trả adapter thật disabled và exit code 2. Không có auto-approval hoặc cấu hình bật Agent Teams bằng URL/token.

## Thiết kế đang chạy

- Planner và Assurance được mô phỏng bằng process riêng, có PID/role/phase và artifact. Planner tách các dòng hoặc dấu chấm phẩy thành task; không có phân tích ngôn ngữ bằng LLM.
- Worker chỉ đọc hai file source của chính nó và nhận/trả JSON qua stdio; policy Node chặn filesystem write, network và child process. Đây không phải OS sandbox cho code thù địch.
- Harness giữ adapter ghi task và state. Chỉ dispatch proposal đã freeze, review pass và operator duyệt đúng revision/digest/scope, còn hạn.
- Unknown được reconcile bằng receipt có correlation key. Không tự retry mutation, không takeover coordinator còn sống và không suy ra thành công từ nội dung task giống nhau.

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [Cài đặt](docs/setup.md) | Prerequisites, cấu hình local, readiness và giới hạn |
| [Sử dụng](docs/user-guide.md) | Lệnh thực, xem/sửa proposal, duyệt/từ chối/hủy và recovery |
| [Kiến trúc và role](docs/architecture.md) | Input/output, quyền, điều phối và approval gate |
| [Contract](docs/contract.md) | Yêu cầu gốc và thay đổi điều kiện build do người dùng cho phép |
| [Discovery](docs/capability-evidence.md) | Bằng chứng và capability còn thiếu |
| [Verification matrix](docs/verification-plan.md) | Kiểm thử local so với nghiệm thu runtime thật |
| [Bằng chứng build](evidence/local-build.md) | Môi trường, test, smoke và giới hạn kiểm chứng |
| [Bàn giao](docs/handoff.md) | Source, trạng thái và phần còn thiếu |

DB mặc định .harness/state.sqlite được Git ignore; DB chứa request/artifact/task của operator, cần giữ trong thư mục tin cậy. Người có quyền sửa source/DB và các process cùng OS user được coi là trusted. Xem [user guide](docs/user-guide.md) để dùng đầy đủ.
