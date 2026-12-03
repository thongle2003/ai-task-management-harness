# Kiến trúc local harness và giới hạn tích hợp

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local implementation; real adapters disabled

## Thành phần và role

| Thành phần | Input | Output / hoàn tất | Quyền |
|---|---|---|---|
| Planner mô phỏng | Request, demo schema, optional operations | Operations + missing[] hợp schema | JSON stdio, đọc worker/model source; không backend/DB/approval |
| Assurance review | Content với scope/operations/preconditions/phiên bản | Verdict, contentDigest, findings; phải pass không findings | Context process riêng; không sửa proposal hoặc duyệt thay operator |
| Executor trong harness | Frozen proposal và approval hợp lệ | Commitment, receipt hoặc failure/unknown | Coordinator mới gọi apply sau gate; không là agent LLM |
| Assurance verify | Payload đã duyệt, receipt, actual read-back, dispatch status | Evidence digest và kết luận từng action | Context mới; host kiểm tra độc lập, không tool sửa task |
| Coordinator/store | Artifact từng pha, local human decision | State revision, audit, report | Sole state writer, SQLite transaction/CAS |

Source: [harness](../src/harness.mjs), [store](../src/store.mjs), [model](../src/model.mjs), [runtime](../src/runtime.mjs), [workers](../src/worker.mjs), [adapters](../src/adapters.mjs), [CLI](../src/cli.mjs).

Role được thực thi bằng process Node riêng từng invocation. PID/phase/capability do host ghi, không tin stdout tự khai identity. Planner chỉ tách dòng/dấu chấm phẩy hoặc chuyển tiếp operation đã nhập; Assurance kiểm tra xác định. Có orchestration/process controls thật của demo, **chưa có LLM/Agent Teams multi-agent integration đã nghiệm thu**.

Worker chỉ đọc worker.mjs và model.mjs; environment bỏ secret, giữ SystemRoot nếu cần. Node permission policy chặn network, filesystem write và tạo process; tắt builtin SQLite riêng bằng --no-experimental-sqlite để đóng route vượt fs grant đã tái hiện trên Node 26.13.0. Không có shell/tool dispatch. Đây không là OS sandbox cho hostile code; source/OS operator được tin cậy, không hỗ trợ plugin tùy ý.

## Luồng tuần tự và approval gate

1. Explicit demo; backend/runtime thật mặc định disabled.
2. Tạo run bền vững. Planner nhận context tối thiểu; ghi invocation/artifact trước/sau.
3. Harness strict-validate schema demo và scope/revision update target; tối đa 20 operation độc lập.
4. Assurance review content digest. Harness kiểm tra rồi freeze envelope có proposal revision/content/review reference, digest bind toàn envelope.
5. Operator xem và approve/reject đúng run/revision/digest. Actor lấy từ OS; approval có scope/authority demo/issued/expiry. Worker không có route này.
6. Executor claim run qua CAS. Trước từng action kiểm tra owner, cancel/expiry, proposal binding, capability/schema/policy và preconditions; lưu commitment bền vững cùng approval ref rồi mới apply.
7. Lưu receipt hoặc failed/unknown; lỗi dừng action sau. Release owner rồi read-back. Assurance verify trong process mới, host yêu cầu kết luận khớp evidence độc lập.
8. Báo từng action và state tổng thể. Completed chỉ khi mọi action verified.

V1 không parallel; tối đa một update mỗi task, không field dependency hoặc payload lấy output operation khác. Thứ tự chỉ để hiển thị/dispatch ổn định. Chuỗi phụ thuộc cần proposal mới sau verify. Mở rộng parallel sau này cần partition độc lập, dependency/merge order, evidence riêng và conflict gate.

## Binding, state và audit

Run-state revision khác proposal revision và task revision. Content gồm contract/policy/schema, backend/runtime kind, scope/request/operations/preconditions. Review bind content digest; freeze thêm review refs không đổi content; approval bind toàn envelope cùng run/revision/scope.

Canonical JSON sắp key object, giữ thứ tự array, từ chối non-JSON/non-finite. Đây là protocol local demo, không giả danh DSH. Revise trước dispatch invalidate approval và review lại; task precondition stale chặn ghi đè, không tự rebase.

Approval thật chưa triển khai. CLI local OS operator là authority demo, không nhận actor/scope tùy ý trong decision. Người có quyền thực thi source/sửa SQLite được tin cậy. Demo approval không được gửi sang adapter thật.

State chính: planning → reviewing → awaiting_approval → approved → executing → verifying → completed. Nhánh: needs_input, blocked, rejected, cancelled, expired, stale, failed, partial, unknown, unverified, verification_failed. Action: pending → committed → acknowledged → verified; nhánh failed/unknown/mismatch/unverified.

SQLite WAL/FULL lưu run CAS và audit cùng transaction, đọc state/audit trong một read snapshot. Kết quả worker bind revision đã giao; output hoặc failure đến muộn bị từ chối thay state mới. Audit có sequence/previousHash/timestamp/actor/role/invocation/stateDigest và refs. Artifact chứa input/output/digest/identity. Integrity hash local không chống chủ máy cố ý viết lại toàn DB. Không có credential thật trong log/worker.

## Commitment, recovery và conflict

Commitment là điểm action được coi in-flight. Cancel thắng CAS trước commitment thì không gửi; commitment thắng thì action có thể hoàn tất sau cancel. Cancel chặn action sau, không rollback. Sau commitment, crash/timeout/lỗi lưu ack không chứng minh action chưa xảy ra.

Owner gồm token/host/PID; không lease takeover. Recovery từ chối host khác, PID còn sống hoặc liveness không rõ. Chỉ khi cùng host và OS báo PID không tồn tại mới clear owner; committed action phải reconcile receipt. Nếu chết trước commitment và mọi action còn pending, recovery clear owner/approval, chuyển blocked để revise/reapprove. PID tái sử dụng gây block bảo thủ. Không tuyên bố failover đa máy/exactly-once trên backend thật.

DemoTasks chỉ ghi SQLite fake, có scope/CAS và receipt transaction gắn correlation key/operation digest. Harness không retry mutation. Idempotency demo được test, không suy ra Agent Teams có primitive này.

Unknown chỉ resolve qua receipt đúng scope/key/operationDigest/target/revision và read-back; không dò title. Read-back khác payload/revision là mismatch; verifier lỗi là unverified. Agent/host bất đồng không được complete hoặc tự sửa backend.

Sau partial/cancel/expiry, tạo run mới cho pending operation sau đối chiếu. Không sửa proposal đã dispatch hoặc xóa task rollback. Storage lỗi trước commitment chặn write; lỗi sau write giữ commitment để recover sau khi coordinator cũ dừng.

DisabledAgentTeams không có endpoint/token/network route; mọi read/list/apply/findReceipt từ chối. Tích hợp thật còn cần schema/CRUD/CAS/scoping, approval authority và enforceable agent runtime đã xác minh. Không giả định API spawn/shared memory/delegation của DSH tồn tại.
