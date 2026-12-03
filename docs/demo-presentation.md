# Demo AI Task Management trong DeepSeek Harness

Ngày chuẩn bị: 2026-12-04. Đây là harness quản lý task demo local, không phải source của Student Record System.

## Kết quả đã quan sát trên máy này

- Full suite: 62/62 pass. Sau khi thêm computed summary, 8/8 MCP tests tiếp tục pass.
- Chạy qua ứng dụng DeepSeek Harness Desktop, preset Task harness, model hiển thị deepseek v4.
- Run `d55c144d-b4b6-4aaa-8e14-77c9f394228c`, proposal revision 1: `completed`, 20/20 actions verified.
- Backend có 20 task ở trạng thái dự án todo, BE1/BE2/BE3/FE1/FE2 mỗi người 4 task, truy vết 43 requirement IDs. 20 receipt có read-back khớp payload; audit 56 events hợp lệ.
- Người dùng đã xác nhận duyệt proposal cụ thể. Quyết định được ghi bằng nút trên màn hình operator, sau đó DeepSeek gọi execute/verify/tasks/audit.
- Có giữ run lỗi parser và proposal v1 chưa duyệt làm lịch sử kiểm thử. Không duyệt lại proposal cũ để tạo trùng backlog.

Bằng chứng tóm tắt nằm ở `evidence/srs-demo-2026-12-04.json`; DB chi tiết được giữ local trong `.harness/srs-demo/demo.sqlite` và không đưa lên Git.

## Giới thiệu trong 30 giây

“AI Task Management dùng DeepSeek Harness làm giao diện hội thoại. AI đề xuất danh sách công việc và gọi các công cụ MCP. Harness kiểm tra dữ liệu, lưu proposal bất biến, yêu cầu người dùng duyệt, thực thi vào SQLite demo, rồi đọc lại để xác minh. Ví dụ là Student Record System trong SRS, chia cho ba BE và hai FE.”

## Chuẩn bị trước buổi trình bày

Trên máy đã có Node.js 26+, có thể double-click `start-demo.cmd` trong root repo. Launcher cài dependency từ lockfile nếu còn thiếu, kiểm tra preset, mở DeepSeek nếu tìm thấy và giữ terminal review chạy. Chọn preset **Task harness** trong ứng dụng.

1. Tại root repo, kiểm tra `node --version` phải là 26 trở lên.
2. Chạy `npm.cmd ci --ignore-scripts`, rồi `npm.cmd test`.
3. Chạy `npm.cmd run setup:deepseek`. Lệnh dùng profile Desktop thật và giữ DB/scope của preset đang cài. Nếu báo conflict, kiểm tra cấu hình; không xóa profile hoặc ghi đè tùy tiện.
4. Nếu mới cài preset hoặc vừa sửa code MCP, lưu công việc rồi mở lại DeepSeek Harness.
5. Chạy `npm.cmd run demo:review` và giữ terminal này mở. Màn hình người vận hành là http://127.0.0.1:4317/.
6. Trong DeepSeek Harness, chọn workspace repository, tạo chat và chọn preset **Task harness**, dùng provider/model đã cấu hình hoạt động. API key không nằm trong repo.

`npm.cmd run demo:info` cho biết đường dẫn DB, scope và profile thực tế. MCP và review phải cùng DB/scope. Đây là một preset riêng trong DeepSeek, không phải thay thế toàn bộ ứng dụng.

## Demo khoảng 3–5 phút

1. **Nhập yêu cầu:** mở `examples/deepseek-demo-prompt.txt`, dán toàn bộ vào chat Task harness. Mẫu dữ liệu cấu trúc nằm tại `examples/srs-team.json`.
2. **Xem phân công:** AI gọi `harness_tasks`, `harness_plan`, `harness_show`. Có 20 task, mỗi BE1/BE2/BE3/FE1/FE2 có 4 task. `assignee` và `requirements` được lưu trong payload, không chỉ là tiền tố của title.
3. **Chứng minh approval gate:** AI thử `harness_execute` trước khi duyệt. Lệnh phải bị chặn, task list không đổi. Proposal là kế hoạch, chưa phải task đã ghi.
4. **Người dùng quyết định:** mở link review của run. Đọc title, description, assignee, requirements, revision và digest rồi tự bấm **Duyệt đúng proposal này**. Có thể bấm từ chối. Approval có hạn 15 phút; duyệt gần lúc execute.
5. **Thực thi:** quay lại chat, nhập “Tôi đã bấm duyệt run vừa xem. Gọi harness_show kiểm tra trạng thái, sau đó harness_execute, harness_verify, harness_tasks và harness_audit. Báo state, số actions verified và số task theo assignee.”
6. **Kết quả cần thấy:** run `completed`, 20/20 actions `verified`, 20 task backend và mỗi assignee có 4 task, audit hợp lệ. Màn hình review chính hiển thị task đã ghi sau khi làm mới.

Nếu đã có 20 task của lần demo thành công trước đó, dùng AI đọc lại/verify để trình bày. Không tạo lại backlog hoặc xóa DB chỉ để làm lại hình ảnh. Có thể tạo một scope/DB mới bằng một overlay riêng khi cần lần thử độc lập.

## Trả lời các câu giảng viên có thể hỏi

**Harness là gì?** Là lớp điều phối và cưỡng chế quy trình quanh AI: schema, proposal, approval, state, audit, execute và verify. AI không được tự cấp quyền ghi.

**AI nằm ở đâu?** Model chạy qua DeepSeek Harness để giao tiếp ngôn ngữ và gọi MCP. Backlog mẫu đã được đối chiếu SRS để demo lặp lại được. Planner/Assurance nội bộ hiện là các worker kiểm tra xác định chạy ở process riêng, chưa phải hai LLM agent.

**Tại sao cần MCP?** MCP là giao thức để DeepSeek gọi công cụ của repository. Preset chỉ đăng ký các tool harness; không có shell, editor hoặc approve tool cho AI.

**Task được lưu ở đâu?** SQLite local do harness quản lý, gồm task, run state, receipt và audit. Chưa tích hợp storage của Agent Teams hoặc giao việc cho tài khoản người thật.

**Làm sao biết execute thật sự thành công?** Từng action có receipt và task ID/revision. Harness đọc lại payload từ backend, so sánh với nội dung đã duyệt; chỉ khi khớp mới verified/completed.

**Nếu AI tự nói “đã duyệt” thì sao?** Không có hiệu lực. Quyết định phải qua màn hình người vận hành hoặc CLI ngoài model, gắn đúng run/revision/digest/scope và còn hạn. MCP không có approve tool.

**Sửa proposal hoặc task bị thay đổi thì sao?** Digest/revision/precondition thay đổi sẽ làm approval cũ không còn dùng được. Update cần task ID và expectedRevision, không ghi đè âm thầm.

**Lần trước có lỗi gì và đã sửa gì?** Model dùng dấu chấm phẩy bên trong mô tả khiến parser cũ đọc thành 86 operations. Tool mới nhận mảng `tasks`, giữ nguyên dấu câu/xuống dòng. Thêm schema v2 với assignee/requirements, vẫn nhận proposal v1. Thêm màn hình review để không phải chép lệnh approve bằng tay.

Kiểm thử trình duyệt thật còn phát hiện form duyệt bị từ chối Origin khi document dùng `Referrer-Policy: no-referrer`; đã đổi thành `same-origin` và quan sát nút duyệt thành công, vẫn giữ Host/Origin/CSRF checks. Model cũng từng đếm nhầm requirement IDs là 26. `harness_tasks` nay trả thêm content block `summary` do code tính từ backend, gồm taskCount, byAssignee, byStatus, requirementCount và requirementIds; dùng số liệu này thay vì để model tự đếm.

**Ba BE và hai FE có nghĩa gì trong SRS này?** BE1: auth/RBAC/module/validation. BE2: student CRUD/search/storage/backup. BE3: grades/attendance/performance/domain tests. FE1: login/menu/Admin/search views. FE2: Faculty/Student views và UX tests. SRS yêu cầu C/C++ menu-driven app nên FE ở đây là presentation/menu, không tự chuyển thành web app.

**43 requirement có nghĩa là 43 test đã pass không?** Không. 43 mã được truy vết vào backlog. Test của harness kiểm tra cơ chế quản lý task. Student Record System chưa được triển khai/nghiệm thu bởi demo này.

## Khi gặp lỗi ngay lúc demo

| Hiện tượng | Kiểm tra |
|---|---|
| Node.js 26+ required | Mở terminal mới sau khi cài Node 26+, kiểm tra `where.exe node` |
| Cannot find package yaml | Chạy `npm.cmd ci --ignore-scripts` ở root repo |
| Không thấy Task harness | Chạy setup, kiểm tra profile bằng demo:info rồi mở lại DeepSeek |
| Tool không có trường tasks | Phiên MCP còn bản cũ; mở lại DeepSeek và tạo chat mới |
| Không mở được review | Terminal demo:review có đang chạy không; MCP/review có cùng DB/scope không |
| Human approval required | Mở đúng proposal và tự duyệt; AI không tự duyệt được |
| Form cũ hoặc approval hết hạn | Xem revision/digest/state mới; không tái dùng quyết định cũ |
| TRANSPORT / AUTH / ACCOUNT_QUOTA / 404 provider | Lỗi route/provider của model; kiểm tra model đã cấu hình trong DeepSeek, không sửa harness để bỏ gate |
| partial / unknown / verification_failed | Xem show/audit; dùng recover/verify phù hợp, không tạo lại task hoặc xóa DB để retry |

Console chỉ lắng nghe 127.0.0.1, kiểm tra Host/Origin và token gắn proposal cho form duyệt. Đây là biện pháp cho demo local; không phải dịch vụ multi-user, sandbox OS hoặc hệ thống bảo mật production.
