# Cài đặt và cấu hình

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local demo implemented; xem evidence cho phạm vi đã chạy

Để dùng qua DeepSeek Harness, xem [hướng dẫn tích hợp](deepseek-harness.md). MCP transport/preset đã được kiểm chứng trên DSH 0.2.2-rc.5; task backend thật vẫn disabled. CLI dưới đây vẫn là local demo authority.

## Prerequisites

- Node.js 26+ có node:sqlite và network permission controls. Đã chạy trên Node 26.13.0 / SQLite 3.54.0 / Windows.
- Git và quyền đọc repository private nếu clone từ GitHub.
- Quyền tạo/ghi SQLite trong thư mục dữ liệu. Dependency yaml 2.9.1 được pin trong package-lock.json để kiểm tra profile DeepSeek; không cần API key hoặc Agent Teams credential cho demo.

~~~powershell
git clone https://github.com/thongle2003/ai-task-management-harness.git
Set-Location ai-task-management-harness
node --version
npm.cmd ci --ignore-scripts
npm.cmd test
node src/cli.mjs doctor --mode demo
~~~

Chạy npm ci --ignore-scripts để cài đúng lockfile, không chạy install hook. Shell khác có thể dùng npm test; Windows/PowerShell là cấu hình đã kiểm tra. [Local-build](../evidence/local-build.md) là evidence baseline trước dependency YAML; [DeepSeek integration](../evidence/deepseek-integration.md) ghi clean-checkout hiện hành.

Readiness thành công khi exit code 0 và JSON có ready=true, mode=demo, worker PID, schema demo-task-v1. Doctor thực sự khởi chạy worker permission-restricted, không ghi task demo.

Lệnh dưới phải trả ready=false, mode=real-disabled, exit code 2:

~~~powershell
node src/cli.mjs doctor
~~~

Đây là hành vi chủ ý; chưa có adapter thật để bật bằng token.

## Cấu hình đang hỗ trợ

| Tùy chọn | Giá trị / phạm vi |
|---|---|
| --mode demo | Chọn local fake backend và deterministic workers; mặc định real-disabled |
| --db PATH | SQLite file, mặc định .harness/state.sqlite tính từ cwd; dùng cùng path cho mọi lệnh của run |
| --scope ID | Scope demo khi plan/tasks; 1..100 ký tự chữ, số, dấu gạch dưới/gạch ngang |
| --expires-in SECONDS | Approval demo 1..3600 giây, mặc định 900; dùng cùng approve/reject |

Worker timeout 10 giây, input tối đa 100 KB, stdout 200 KB, stderr 8 KB. Operation tối đa 20/proposal; title 300 ký tự, description 8000. Không có cấu hình tự cấp thêm capability cho worker.

SQLite dùng WAL, synchronous=FULL, busy timeout 5 giây; run CAS và audit được lưu cùng transaction. Persistence failure chặn dispatch trước commitment. Nếu đã gửi write rồi mới lỗi lưu receipt, dùng recover; không execute lại.

## Quyền và trust boundary

CLI do operator local vận hành. Approval actor lấy từ OS user, không nhận --actor hoặc JSON approval của agent. Demo approval không dùng cho task thật.

Worker không nhận DB path, backend object hoặc credential. Environment chỉ giữ SystemRoot nếu Windows cần. File read grant giới hạn worker.mjs và model.mjs; không có HTTP/tool route ghi task cho worker.

Operator, source và local OS user được tin cậy. Node permission model không phải OS sandbox; không chạy plugin/code tùy ý trong worker, không dùng bản này làm dịch vụ nhiều người dùng không tin nhau. Không có encryption hoặc chống chủ máy sửa toàn DB/audit.

## Tích hợp thật còn thiếu

Discovery lại DSH run/approval, Agent Teams task schema/CRUD/CAS, identity/scoping, enforcement của agent runtime thật và deny/E2E tests. Không dùng schema demo làm mapping mặc định.

User đã miễn DSH build protocol cho source/test local. Approval gắn proposal trên route ghi task thật vẫn giữ nguyên. Không gửi API key trong chat hoặc commit credential vào repo.
