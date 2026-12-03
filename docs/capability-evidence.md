# Discovery và mức bằng chứng

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local build observed; real capabilities chưa xác minh

## Cập nhật sau authorization build local

Sau lần tích hợp tiếp theo, DSH 0.2.2-rc.5 thật đã initialize SDK và model gọi MCP harness_tasks/harness_plan; Web UI với preset riêng đã thử execute chưa duyệt và bị chặn. [Bằng chứng DeepSeek](../evidence/deepseek-integration.md) bổ sung kết quả này. Vì vậy thiếu SDK transport trước đây đã được giải quyết; thiếu Agent Teams task/approval integration và native multi-agent acceptance vẫn giữ nguyên.

Source/test đã được materialize theo chỉ thị mới của người dùng. [Local build evidence](../evidence/local-build.md) và [verification matrix](verification-plan.md) thay trạng thái design-only trước đây. Node 26.13.0/SQLite 3.54.0 được probe thật; process worker demo với permission-deny tests đã chạy. Builtin SQLite phải bị tắt riêng ở worker vì fs permission không chặn module này trên bản Node đã kiểm tra.

Các hàng E-01..13 dưới đây là discovery lịch sử trước build. Sự thiếu DSH route chỉ chặn nghiệm thu integration thật, không còn chặn source/test local đã được cho phép. Coordination tool của chat không được nhúng làm SDK sản phẩm; source chỉ có deterministic process runtime demo. Chưa có Agent Teams task/API hoặc real approval evidence.

## 1. Quy tắc đọc bằng chứng

- **OBSERVED:** lệnh/tool thật đã trả kết quả trong session này.
- **EXPOSED:** có tên và schema trong tool catalog host; chưa đồng nghĩa đã gọi thành công hoặc có SDK để nhúng vào sản phẩm.
- **REPORTED:** yêu cầu gốc thuật lại kết quả session trước; chưa tái xác minh tại đây.
- **DESIGN:** lựa chọn/contract đề xuất; chưa có implementation.
- **UNKNOWN / NOT RUN:** chưa có bằng chứng hoặc chưa thực hiện.

Không suy ra API không tồn tại trên toàn hệ thống từ việc session không expose nó. Kết luận ở đây chỉ áp dụng capability truy cập được trong session bàn giao.

## 2. Sổ bằng chứng session

| ID | Kiểm tra/nguồn | Kết quả thực tế | Phân loại / giới hạn |
|---|---|---|---|
| E-01 | Đọc workspace hiện tại bằng PowerShell | Ban đầu chỉ có `outputs/` và `work/`, rỗng | OBSERVED; không có source harness tại workspace |
| E-02 | `git rev-parse --show-toplevel` | `fatal: not a git repository (or any of the parent directories): .git` | OBSERVED; chưa có checkout để tiếp tục |
| E-03 | `list_attachments` | `attachments: []` | OBSERVED; chat không gắn worktree/repo nào |
| E-04 | `list_projects` | Các project được liệt kê không có project harness có tên tương ứng | OBSERVED; không quét nội dung project không liên quan, không kết luận chúng không chứa code liên quan |
| E-05 | Tìm trong `ALL_TOOLS` các tên/description run protocol, approval/question service, DSH, Agent Teams; kiểm tra các nhóm trả về | Không thấy tool chuyên dụng cho protocol gốc hoặc Agent Teams task CRUD | OBSERVED; các từ “run/approval” xuất hiện ở tool không liên quan không được tính là capability |
| E-06 | `Get-Command dsh,agent-teams,agentteams -ErrorAction SilentlyContinue` | Không trả về command nào | OBSERVED; chỉ tìm trên PATH, không chứng minh phần mềm chưa cài ở nơi khác |
| E-07 | Tool schema `collaboration.*` do host cung cấp; gọi `spawn_agent` cho design review | Có spawn/message/followup/wait/list/interrupt; reviewer được tạo ở context riêng; spawn không có field tool allowlist/credential/scope | EXPOSED và OBSERVED cho việc dispatch reviewer; chưa có bằng chứng enforcement least privilege hoặc Agent Teams SDK |
| E-08 | GitHub `get_me` | Login `thongle2003` | OBSERVED; đủ xác định tài khoản đích, không chứng minh quyền mọi repository |
| E-09 | GitHub repository search `user:thongle2003 harness` và `user:thongle2003 agent` | Mỗi query trả `total_count: 0`, `incomplete_results: false` | OBSERVED; chỉ phạm vi hai query, không phải kiểm kê tất cả repo |
| E-10 | GitHub connector create repository và đọc repo riêng tư mới | Create trả HTTP 403 `Resource not accessible by integration`; read sau khi tạo qua UI trả HTTP 404 | OBSERVED; connector không dùng được cho repo mới trong session, không kết luận repo chưa được tạo |
| E-11 | Tạo repository qua GitHub UI trong browser đã đăng nhập | Trang repo hiển thị `thongle2003/ai-task-management-harness`, nhãn `Private`, trang quick setup | OBSERVED; chứng minh tạo repo tài liệu, chưa phải upload thành công hoặc build harness |
| E-12 | Inventory native app và thử đọc cửa sổ DeepSeek Harness qua Computer Use | Có ứng dụng đang chạy; đọc UI bị chặn vì cửa sổ minimized | OBSERVED; chưa đọc được route run/approval qua app, không thay đổi session/quyền hoặc gửi prompt sang app |
| E-13 | Git push, GitHub UI và đối chiếu remote sau bàn giao | Push commit nội dung thành công; remote read ban đầu lỗi 403 disabled; UI đọc được commit/README nhưng visibility thành Public. Đã đổi lại Private, xác nhận UI; remote read lặp sau đó exit 0 và khớp SHA cục bộ | OBSERVED; nguyên nhân trạng thái bất thường chưa rõ; không liên quan build approval hoặc runtime harness. Chi tiết trong báo cáo bàn giao tài liệu |

Tên/path máy cục bộ, token, transcript và file attachment gốc không được đưa vào repository. Tài liệu giữ những nội dung cần cho contract.

## 3. Thông tin kế thừa từ yêu cầu gốc

| ID | Thông tin được báo lại | Cần xác minh lại |
|---|---|---|
| H-01 | DSH Agent Teams từng có task create/read/list/update với revision/CAS | Tool names, schema, phiên bản, auth/scope, actual call/receipt, conflict semantics |
| H-02 | Schema từng kiểm tra không có deadline/priority | Schema hiện hành và trường thực sự cho phép; hiện chưa có danh sách trường đầy đủ |
| H-03 | Chưa tìm thấy member/role/workload API; market search trả 0 kết quả | Không thêm các capability đó; 0 kết quả không chứng minh không có giải pháp khác |
| H-04 | Create run từng lỗi `EPERM: operation not permitted, fsync` | Chưa tái tạo được; không có DSH route trong session để thử lại |
| H-05 | Session cũ dedicated mode/never ask không ghi được approval qua question service | Không suy ra mọi session giống nhau; xác minh route gốc và việc ghi quyết định thật |
| H-06 | Demo Python và chat tối giản ở workspace cũ | Không có các source đó ở workspace hiện tại; chưa dùng làm nền build |

## 4. Điều chưa được chứng minh

Chưa có task API call thật, schema snapshot Agent Teams, DSH run/proposal/approval evidence hoặc per-role enforcement của agent runtime thật. Local demo có run/revision/digest, operator decision, fake receipts, recovery/read-back và source tests riêng; không xem chúng là DSH evidence. Policy chạy tool của desktop không phải approval cho mutation task thật.

Reviewer tài liệu, nếu chạy, chỉ cho bằng chứng design review trong session. Nó không chứng minh harness điều phối agent, sandbox, runtime permission hoặc verification task. Kết quả review được lưu riêng trong [bàn giao](handoff.md).

## 5. Discovery cần lặp ở môi trường đích

1. Xác định checkout và đọc hướng dẫn repository; ghi commit/runtime version.
2. Enumerate route bằng cơ chế discovery gốc. Lưu schema chính thức, tên operation và giới hạn scope; không dựa trên tên gợi ý trong blueprint.
3. Tạo run bằng protocol; kiểm tra persistence và đọc lại. Nếu fsync lỗi, dừng và xử lý nguyên nhân qua route được hỗ trợ.
4. Lấy task schema và kiểm chứng scoped read/list. Với mutation probe phải có proposal/approval riêng và scope thử nghiệm được cho phép.
5. Kiểm chứng approval có binding/revision/digest/actor/expiry; chưa approve, reject, cancel, stale, expired đều không cho mutation.
6. Kiểm chứng worker identity, task assignment, input/output và deny tool test qua enforcement thật. Không coi prompt là kiểm soát.
7. Gắn evidence vào proposal tích hợp và review/approval theo route đích trước mutation task thật. Source/test local không còn cần DSH build approval theo chỉ thị mới.

Chi tiết dữ liệu evidence cần lưu cho mỗi kiểm tra: ngày giờ, môi trường/phiên bản, actor, operation/schema revision, input đã lọc secret, receipt/error, output reference và giới hạn kết luận.
