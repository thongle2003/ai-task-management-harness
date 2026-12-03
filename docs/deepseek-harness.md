# Dùng harness trong DeepSeek Harness

Version: 0.3-integration | Owner: thongle2003 | Date: 2026-12-04 | Status: MCP integration tested on DSH 0.2.2-rc.5; task backend remains local demo

## Demo có phân công và màn hình duyệt

Bản demo mới dùng `npm.cmd run setup:deepseek` để nhận diện/cài preset và `npm.cmd run demo:review` để mở server review trên 127.0.0.1:4317. Lệnh setup nhận diện DB/scope đang cài, không thay provider/model. [Kịch bản demo](demo-presentation.md) gồm prompt mẫu và hỏi đáp.

`harness_plan` nhận `{ request, tasks: [...] }`. Mỗi task có title, description, status và có thể có assignee, requirements. Mảng task giữ nguyên dấu câu/xuống dòng trong mô tả, tránh lỗi tách task của định dạng chuỗi cũ. `operations` là lựa chọn khác để tạo proposal update có taskId/expectedRevision; không gửi tasks và operations cùng lúc.

Schema v2 chỉ thêm metadata local, không suy ra thành viên/account/capability của Agent Teams. Proposal v1 cũ giữ nguyên digest và vẫn được kiểm tra theo schema v1. Console hiển thị nội dung, assignee, mã yêu cầu và digest; quyết định duyệt/từ chối được gửi bằng form cùng origin có token gắn đúng run/revision/digest/decision. Console chỉ cấp quyết định, không execute. Người dùng quay lại DeepSeek để execute/verify. AI vẫn không có approve tool.

Lưu ý: các phần CLI và bằng chứng bên dưới mô tả luồng tích hợp ban đầu. Màn hình review là route operator bổ sung cho local demo, không phải DSH task approval service.

## Đã tích hợp gì

DeepSeek Harness gọi harness local qua MCP stdio có sẵn của DSH. Đây là adapter giao tiếp, không là plugin mới hoặc SDK Agent Teams giả. Preset riêng **Task harness** chỉ đăng ký MCP client của harness; không thêm shell, file editor, plugin manager hoặc approval tool cho agent.

DeepSeek model đã thực sự gọi harness_tasks và harness_plan qua SDK lẫn UI Web. Proposal dừng awaiting_approval; execute khi chưa duyệt bị chặn và task list vẫn rỗng. Internal Planner/Assurance vẫn là worker mô phỏng; chưa tuyên bố DSH multi-agent hoặc Agent Teams task persistence đã hoàn tất.

## Cài trên máy khác hoặc tạo overlay

Yêu cầu Node.js 26+ cho harness và một bản DSH có agent preset + MCP client. Đã nghiệm thu runtime cài trên máy là 0.2.2-rc.5. Không giả định source master mới nhất tương thích hoàn toàn.

Trong root repo:

~~~powershell
npm.cmd ci --ignore-scripts
node src/deepseek-config.mjs --output .harness/deepseek-preset.json --scope deepseek-demo
~~~

Lệnh ghi JSON (hợp lệ như YAML overlay) với executable Node/repo/db path của máy hiện tại. Mặc định DB là .harness/deepseek-demo.sqlite và scope deepseek-demo. Có thể chọn --db PATH / --scope ID. Overlay không chứa API key; dùng provider/model cấu hình sẵn của DSH.

Cài preset vào profile Desktop:

~~~powershell
node src/deepseek-config.mjs --install-desktop "$env:USERPROFILE/.dsh/profiles/desktop/cordis.patch.yml" --scope deepseek-demo
~~~

Chỉ dùng đúng profile path thật nếu DSH_HOME tùy chỉnh. Installer dùng parser YAML để nhận diện entry theo ID, kiểm tra candidate trước ghi, tạo backup .task-harness-UUID.bak rồi thêm entry. Không overwrite entry khác hoặc entry đã sửa. Chạy lại sau khi DSH định dạng lại file vẫn nhận diện preset mà không ghi lại. Flow-style root [] hoặc nhiều tài liệu yêu cầu merge thủ công; input không được sửa khi bị từ chối.

Khởi động lại **DeepSeek Harness** khi đã lưu công việc, tạo chat mới và chọn **Task harness** trong menu agent preset. Không đổi preset mặc định của các chat/mode khác. Phiên Desktop đang chạy không được agent tự đóng trong lần cài này.

Để thử overlay với Web:

~~~powershell
dsh --profile web --patch .harness/deepseek-preset.json --host 127.0.0.1 --port 3083 --no-open
~~~

Mở đúng URL có token do DSH in ra để thiết lập local auth, sau đó dùng trang loopback. Không gửi/commit token đó. Máy hiện tại có launcher dsh.cmd của Desktop ngoài PATH; vị trí được ghi trong kết quả cài cục bộ, không hardcode vào source.

## Workflow trong chat

Chọn Task harness và nhập:

> Dùng harness_tasks để đọc task demo, rồi harness_plan để lập proposal “Thiết kế đăng nhập; Kiểm thử đăng nhập”. Trình run ID, proposal revision/digest và state. Chờ tôi duyệt ở CLI.

Tool model được thấy:

| Tool | Tác dụng |
|---|---|
| harness_plan | Tạo proposal local, review/freeze rồi chờ duyệt |
| harness_show | Xem proposal, state, action và artifact |
| harness_runs | Liệt kê run trong scope cấu hình |
| harness_tasks | Đọc task fake trong scope |
| harness_audit | Đọc audit run đúng scope |
| harness_execute | Chỉ execute nếu CLI human approval đã hợp lệ |
| harness_verify | Read-back và lưu kết quả verification |
| harness_recover | Đọc receipt để reconcile; không retry task write |

Tên model-facing DSH là mcp__task_harness__harness_plan và các tên tương ứng. MCP không có approve, reject, cancel, revise, shell hay admin tool. Scope/DB/mode được chốt khi process khởi chạy; arguments từ model không thể đổi chúng.

## Duyệt và thực thi

Sau khi xem proposal, chính operator bấm duyệt trên màn hình review local hoặc dùng CLI ngoài agent:

~~~powershell
node src/cli.mjs show --mode demo --db .harness/deepseek-demo.sqlite --run RUN_ID
node src/cli.mjs approve --mode demo --db .harness/deepseek-demo.sqlite --run RUN_ID --revision REVISION --digest DIGEST
~~~

Thay RUN_ID/REVISION/DIGEST bằng giá trị đã xem. Sau đó yêu cầu DeepSeek gọi harness_execute cho run đó, hoặc tự execute qua CLI cùng DB. Từ chối/hủy/sửa dùng CLI trong [user guide](user-guide.md).

**Không chạy lệnh approve qua shell của agent hoặc cài bridge vào preset có shell/file editor nếu cần giữ ranh giới authority.** OS operator/source vẫn được tin cậy; Node policy không là sandbox OS cho code tùy ý. Demo approval không có hiệu lực với task Agent Teams thật.

Thử guard bằng cách yêu cầu harness_execute trước approval: phải có tool error, không có task mới. Đây là kiểm tra đã chạy qua UI model thật, không phải chỉ model tự nói sẽ tuân thủ.

## Verification và giới hạn

[Runtime evidence](../evidence/deepseek-integration.md) phân biệt SDK/UI calls thực, automated fake-backend tests và Desktop reload còn cần làm. [Sanitized JSON](../evidence/deepseek-smoke.json) lưu run IDs/digests/tool call names, không credential/token/transcript riêng tư.

Bản rc.5 từ chối timeZone trong session/query; probe dùng sessionId/contentBlocks mà runtime chấp nhận. Source master đã có field mới nên chỉ đọc source không đủ chứng minh compatibility.

Task schema/CRUD/CAS/approval thật của Agent Teams chưa được runtime probe; không bật DisabledAgentTeams bằng cách cấu hình MCP này. DSH native subagent/Team API được thấy trong source chính thức nhưng chưa được nối vào coordinator; không gọi đó là multi-agent acceptance.

## Gỡ hoặc khôi phục

Đóng phiên dùng Task harness trước khi đổi cấu hình. Khôi phục đúng backup nếu từ lúc cài chưa có chỉnh sửa khác. Nếu có, chỉ gỡ entry insert chứa id task-harness-mcp / config.id task-harness bằng editor YAML, giữ entry khác rồi restart DSH. Không dùng comment BEGIN/END làm phạm vi xóa: DSH có thể định dạng lại và di chuyển comment. Không xóa DB/audit để retry run; lưu evidence cần giữ. Installer không tự gỡ hoặc ghi đè entry đã đổi.
