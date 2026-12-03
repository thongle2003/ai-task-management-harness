# AI Task Management Harness

Version: 0.4-demo | Owner: thongle2003 | Date: 2026-12-04 | Status: DeepSeek MCP, structured assignments and local operator review; task backend remains local demo

Harness đã có source, CLI và test cho proposal → review → người dùng duyệt → execute → read-back verification. State, audit và receipt được lưu trong SQLite để kiểm tra và khôi phục.

Bản demo MCP dùng kho task mô phỏng cục bộ. Plugin Agent Teams là preset riêng sử dụng dịch vụ Team, Reviewer và xác nhận của DeepSeek.

## Cài plugin Agent Teams trong DeepSeek Desktop

1. Mở **Plugins → Add plugin** và nhập `https://github.com/thongle2003/ai-task-management-harness/archive/refs/heads/main.tar.gz`.
2. Chọn **Official npm registry**, sau đó bấm **Install → Enable now**.
3. Mở phiên mới và chọn **Task Management (Agent Teams)**.

Preset dùng Reviewer riêng, chờ phê duyệt trước khi ghi và xác minh kết quả trong Agent Teams. Xem [hướng dẫn plugin](plugins/agent-teams/README.md) để chạy luồng thử.

## Dùng preset MCP trong DeepSeek Harness

Demo AI Task Management: [kịch bản trình bày và hỏi đáp](docs/demo-presentation.md).

~~~powershell
npm.cmd ci --ignore-scripts
npm.cmd run setup:deepseek
npm.cmd run demo:review
~~~

Giữ terminal review mở. Trong DeepSeek Harness chọn preset **Task harness**, tạo proposal bằng `harness_plan` với mảng `tasks`, mở [màn hình duyệt local](http://127.0.0.1:4317/), bấm duyệt đúng proposal rồi yêu cầu AI gọi `harness_execute`, `harness_verify`, `harness_tasks`. `npm.cmd run demo:info` cho biết DB/scope thực tế của preset; setup giữ cấu hình đang cài, không đổi provider/model. Restart DeepSeek sau khi cài lần đầu hoặc sau khi thay code MCP.

`examples/srs-team.json` có 20 task Student Record System: BE1–BE3 và FE1–FE2, mỗi người 4 task, truy vết 43 mã yêu cầu. Schema `demo-task-v2` lưu `assignee` và `requirements` trong payload local. Đây là nhãn thành viên demo, không phải tài khoản đã xác thực. Mảng `tasks` giữ nguyên dấu chấm phẩy/xuống dòng trong mô tả, nên dùng mảng để nhập backlog nhiều task.

Đã chạy SDK và Web UI trên DSH 0.2.2-rc.5: model đọc task/lập proposal thật qua MCP, execute chưa duyệt bị chặn và không tạo task. Preset **Task harness** chỉ có MCP tools, không có shell hoặc tool duyệt. Xem [cài đặt và sử dụng DeepSeek](docs/deepseek-harness.md) cùng [runtime evidence](evidence/deepseek-integration.md).

## Chạy thử

Cần Node.js 26+; bản đã kiểm tra là 26.13.0 trên Windows. Một dependency được pin trong lockfile: yaml 2.9.1, dùng để kiểm tra profile DeepSeek trước khi sửa.

~~~powershell
npm.cmd ci --ignore-scripts
npm.cmd test
node src/cli.mjs doctor --mode demo
$draft = node src/cli.mjs plan --mode demo --scope demo-team --request "Thiết kế đăng nhập; Viết kiểm thử đăng nhập" | ConvertFrom-Json
node src/cli.mjs show --mode demo --run $draft.id
node src/cli.mjs approve --mode demo --run $draft.id --revision $draft.proposal.revision --digest $draft.proposal.digest
node src/cli.mjs execute --mode demo --run $draft.id
node src/cli.mjs tasks --mode demo --scope demo-team
~~~

Approval là quyết định riêng của operator qua màn hình review local hoặc CLI, chỉ cho backend demo. Reviewer không thể tạo quyết định này. Nếu bỏ --mode demo, CLI trả adapter thật disabled và exit code 2. Không có auto-approval hoặc cấu hình bật Agent Teams bằng URL/token.

## Thiết kế đang chạy

- Planner và Assurance được mô phỏng bằng process riêng, có PID/role/phase và artifact. Planner tách các dòng hoặc dấu chấm phẩy thành task; không có phân tích ngôn ngữ bằng LLM.
- Worker chỉ đọc hai file source của chính nó và nhận/trả JSON qua stdio; policy Node chặn filesystem write, network và child process. Đây không phải OS sandbox cho code thù địch.
- Harness giữ adapter ghi task và state. Chỉ dispatch proposal đã freeze, review pass và operator duyệt đúng revision/digest/scope, còn hạn.
- Unknown được reconcile bằng receipt có correlation key. Không tự retry mutation, không takeover coordinator còn sống và không suy ra thành công từ nội dung task giống nhau.

## Tài liệu

| Tài liệu | Nội dung |
|---|---|
| [Cài đặt](docs/setup.md) | Prerequisites, cấu hình local, readiness và giới hạn |
| [DeepSeek Harness](docs/deepseek-harness.md) | Preset, MCP, duyệt ngoài agent và kết quả SDK/UI thật |
| [Sử dụng](docs/user-guide.md) | Lệnh thực, xem/sửa proposal, duyệt/từ chối/hủy và recovery |
| [Kiến trúc và role](docs/architecture.md) | Input/output, quyền, điều phối và approval gate |
| [Contract](docs/contract.md) | Yêu cầu gốc và thay đổi điều kiện build do người dùng cho phép |
| [Discovery](docs/capability-evidence.md) | Bằng chứng và capability còn thiếu |
| [Verification matrix](docs/verification-plan.md) | Kiểm thử local so với nghiệm thu runtime thật |
| [Bằng chứng build](evidence/local-build.md) | Môi trường, test, smoke và giới hạn kiểm chứng |
| [Bàn giao](docs/handoff.md) | Source, trạng thái và phần còn thiếu |

DB mặc định .harness/state.sqlite được Git ignore; DB chứa request/artifact/task của operator, cần giữ trong thư mục tin cậy. Người có quyền sửa source/DB và các process cùng OS user được coi là trusted. Xem [user guide](docs/user-guide.md) để dùng đầy đủ.
