# Blueprint điều phối và kiểm soát

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: Draft — chưa triển khai

## 1. Phương án và giới hạn runtime

| Phương án | Đổi lại | Kết luận thiết kế |
|---|---|---|
| Một agent mang bốn nhãn role trong prompt | Ít wiring, không có agent độc lập hoặc cách ly tương ứng | Không đủ điều kiện gọi là multi-agent |
| Hai agent riêng, executor xác định trong harness | Giảm số agent và quyền ghi; vẫn có proposal và kiểm tra độc lập | Đề xuất cho V1, có điều kiện runtime |
| Bốn agent Planner/Reviewer/Executor/Verifier | Nhiều context/identity hơn; thêm agent có quyền ghi mà workflow chưa cần | Chưa chọn |

Hai identity là Planner và Assurance. Assurance làm review rồi verification bằng hai invocation/context riêng. Không có trách nhiệm chồng lấn: Planner đề xuất; Assurance đánh giá; harness quyết định cho phép theo policy và evidence; người dùng phê duyệt. Assurance không tự quyết định sửa proposal hoặc đổi quyền.

Tool coordination được host Codex cung cấp trong session có các tên `collaboration.spawn_agent`, `send_message`, `followup_task`, `wait_agent`, `list_agents`, `interrupt_agent`. Đó không phải Agent Teams task API hoặc SDK độc lập. Schema spawn được cung cấp không có tham số allowlist/credential/scope cho mỗi worker. Context sạch qua `fork_turns: none` không tự tạo security boundary. Không dùng các tool này để khẳng định sản phẩm đã có least privilege.

## 2. Contract từng role

| Thành phần | Input tối thiểu | Output có thể kiểm tra | Điều kiện hoàn tất | Capability tối đa dự kiến |
|---|---|---|---|---|
| Planner agent | Request, contract revision, schema/capability snapshot, dữ liệu đã lọc trong scope | Draft operations, câu hỏi thiếu dữ liệu, assumptions, dependency refs | Artifact hợp schema harness; không tự thêm trường task; ghi rõ unresolved | Nhận snapshot hoặc scoped read qua broker; không mutation, approval, state write, spawn hay credential |
| Assurance: review | Draft, contract/schema/policy đúng revision, dependency snapshot | Finding theo operation/path, mức độ, pass/needs-revision/block, digest đối tượng kiểm tra | Tất cả operation được xét; thiếu evidence phải block | Chỉ đọc artifact và schema/snapshot; không sửa draft, task hay approval |
| Executor trong harness | Frozen proposal và approval evidence hợp lệ | Intent/action receipt, backend ID/revision, kết quả hoặc unknown | Mỗi operation có trạng thái lưu bền vững; chưa rõ thì dừng dispatch | Broker mới được create/update đúng allowlist sau gate; không mở rộng payload/target |
| Assurance: verify | Approved proposal, execution receipts, read-back mới | So sánh expected/actual từng operation, revision, matched/mismatch/unverified/unknown | Đối chiếu toàn bộ action đã dispatch; không đoán thành công | Scoped read/get qua broker, không task mutation; context mới không mang kết luận review làm sự thật |
| Coordinator/policy broker | Run contract, events và artifacts của các pha | State transition, audit, artifact index, báo cáo | Mỗi transition hợp lệ, có evidence; terminal phản ánh partial/unknown | Sole state writer; giữ credential, áp gate; không tự tạo human approval |

Mọi artifact phải gắn run ID, invocation ID, agent identity, role/phase, input refs/digests, contract/schema/capability revisions, output digest và kết quả hoàn tất. Đây là metadata nội bộ harness, **không phải trường task của Agent Teams**.

Worker không nhận credential backend, approval secret hoặc toàn bộ transcript. Dữ liệu người dùng/task được coi là input không đáng tin; nội dung yêu cầu thêm tool không thể sửa allowlist. Runtime phải chặn shell/network/filesystem hoặc backend route thay thế nếu chúng cho phép vượt broker. Prompt hạn chế quyền chỉ là hướng dẫn.

## 3. Luồng và thứ tự phụ thuộc

1. Coordinator kiểm tra readiness: protocol, persistence, approval route, schema, scope, worker isolation. Thiếu capability bắt buộc thì block trước mutation.
2. Harness lấy dữ liệu được cấp quyền và tạo snapshot/revision. Planner lập draft và câu hỏi. Thiếu dữ liệu bắt buộc thì quay lại người dùng, chưa có proposal để duyệt.
3. Harness kiểm tra cấu trúc và policy một cách xác định. Assurance review độc lập. Finding block hoặc kết quả bất đồng đưa về sửa/review lại, không tự chọn thay đổi rủi ro hơn.
4. Harness freeze proposal gồm contract, operations, dependency refs, schema/policy/capability revisions; lưu bền vững rồi nhận revision/digest do protocol hợp lệ quản lý.
5. Trình đúng frozen proposal cho người dùng. Approval route ghi quyết định có danh tính; harness xác minh binding, hiệu lực, scope và trạng thái. Từ chối/hủy/timeout/mất route không phải approve.
6. Trước từng operation, harness kiểm tra lại approval, cancel flag, snapshot/revision và broker policy; ghi intent bền vững; Executor dispatch đúng payload. V1 dừng dispatch action sau khi gặp lỗi hoặc unknown.
7. Assurance ở pha verify nhận context mới và đọc lại task qua scoped read. Kết quả khác proposal là mismatch, không tự sửa cho khớp.
8. Coordinator tổng hợp evidence, ghi state/audit và báo cáo từng operation, kể cả action chưa dispatch, partial và unknown.

Chuỗi phụ thuộc: discovery → snapshot → planner → deterministic validation → assurance review → freeze → human approval → executor → read-back/assurance verification → report.

V1 chỉ nhận các operation nghiệp vụ độc lập: tối đa một update cho mỗi task; không operation nào dùng ID/revision/output do operation khác trong cùng proposal sinh ra; không cho một operation thay đổi dữ liệu mà operation khác dùng làm precondition. Validator phát hiện và từ chối các trường hợp này trước freeze. Thứ tự operation chỉ giữ trình tự hiển thị/dispatch xác định, không cho phép thay payload sau approval. Nếu cần chuỗi phụ thuộc, hoàn tất và verify bước trước rồi lập/review/duyệt proposal mới với snapshot mới. Việc chia tác vụ theo nội dung nghiệp vụ vẫn có thể tạo nhiều task độc lập trong một proposal.

V1 không chạy song song. Nếu mở rộng sau này: phân vùng theo snapshot/task/artifact không giao nhau, mỗi output có identity và revision riêng; coordinator tổng hợp theo thứ tự dependency. Các agent không ghi một artifact chung. Task có dependency chỉ chạy sau kết quả upstream đủ evidence. Conflict dừng merge; reviewer đối chiếu contract, còn thay đổi nội dung/scope cần proposal mới và human approval mới. Không lấy đồng thuận agent làm quyết định của người dùng.

## 4. Proposal, digest và approval

Envelope nội bộ dự kiến chứa run ID, proposal revision, contract/schema/policy/capability references, scope, ordered operations, dependency snapshots, unresolved items, review reference và expiration policy. Tên và wire schema cuối cùng phụ thuộc protocol discovery; không đưa envelope này vào Agent Teams task payload.

Task payload chỉ được tạo sau khi đã lưu schema/backend version và xác minh validation/mapping. Hiện không có schema task nên không đưa ví dụ JSON có `title`, `status`, `assignee` hay trường khác như thể đã được backend hỗ trợ.

Protocol quy định canonicalization/digest; dùng đúng định dạng đã xác minh, không tự thay bằng checksum file. Nếu protocol cho ứng dụng chọn: proposal phải có biểu diễn xác định, bao gồm mọi trường ảnh hưởng hành động, loại giá trị không biểu diễn được và có test interop. Đây là điểm cần xác minh trước build.

Approval tối thiểu phải ràng buộc actor người dùng xác thực, run, frozen revision/digest, action scope, thời điểm cấp/hết hạn, quyết định và trạng thái revocation. Model/worker không giữ quyền ký hay ghi evidence approval. Broker kiểm tra trực tiếp nguồn có thẩm quyền, không tin object do agent chuyển vào.

Approval chỉ dùng cho đúng tập operation và attempt hợp lệ; mỗi operation có ledger chống dispatch lặp. Nhu cầu retry phải qua reconciliation và policy của protocol; không replay nguyên approval để tạo task lần nữa. Thay proposal hoặc dependency liên quan phải invalidate review/approval/verification cũ và bắt đầu lại pha thích hợp. Thay contract/capability/policy ảnh hưởng quyền thì phải review và duyệt lại.

Review bind vào biểu diễn nội dung thực thi đã kiểm tra: scope, operations, preconditions và các revision liên quan. Freeze phải kiểm tra nội dung này không đổi; việc thêm review reference/metadata của protocol không được sửa hành động đã review. Approval bind vào toàn bộ frozen proposal theo digest của protocol. Cách biểu diễn và kiểm tra hai binding phải theo protocol thật, tránh phụ thuộc vòng giữa review digest và proposal chứa review reference.

Hai lớp CAS khác nhau: run-state revision bảo vệ state của harness; task revision/CAS bảo vệ cập nhật backend. Không suy ra cả hai tồn tại chỉ vì session cũ báo Agent Teams có CAS.

## 5. State và audit dự kiến

Lifecycle: `draft → reviewing → awaiting_approval → approved → executing → verifying → completed`.

Nhánh chưa terminal: `needs_input`, `needs_revision`, `blocked`, `stale`, `unknown`, `reconciling`. Nhánh kết thúc hoặc cần quyết định: `rejected`, `cancelled`, `failed`, `partial`, `verification_failed`. `completed` chỉ khi toàn bộ operation yêu cầu đã được verify đúng. Chưa có implementation của state machine.

Mỗi operation phân biệt `pending`, `intent_persisted`, `dispatched`, `write_acknowledged`, `verified`, `failed`, `blocked`, `unknown`, `mismatch`. Ghi thành công từ backend chưa đồng nghĩa `verified`. Unknown sau dispatch không được đổi thành failed chỉ vì timeout.

Coordinator là writer duy nhất. Mọi transition dùng expected state revision; artifact cũ hoặc kết quả worker đến muộn bị từ chối. Khóa theo run chỉ bảo vệ writer trong harness; update task vẫn phải có backend CAS. Nếu persistence trả EPERM/fsync hoặc không chứng minh được durability, block ngay trước dispatch. Không chỉ bỏ fsync để chạy tiếp.

Điểm không thể thu hồi của một action trong V1 là **dispatch commitment**, được ghi bền vững ngay trước khi broker được phép gửi request. Broker tuần tự hóa commitment và cancel/revocation trong cùng cơ chế điều phối cho run, kiểm tra lại approval và quyền sở hữu run tại commitment. Nếu cancel thắng thì không gửi; nếu commitment thắng thì action được coi là in-flight dù request có thể chưa ra mạng. Crash từ thời điểm này là unknown cho đến reconciliation. Không suy ra “chưa gửi” chỉ vì chưa có response hoặc log dispatch.

CAS state không tự fence side effect. V1 không cho coordinator/broker cũ và mới cùng có quyền dispatch. Recovery chỉ nhận quyền khi runtime chứng minh instance cũ đã dừng hoặc bị fence trên route broker thực, và mọi action đã committed được reconcile. Agent result hoặc lease hết hạn đơn thuần không phải bằng chứng instance cũ không thể gửi. Nếu runtime thiếu cơ chế xác nhận dừng/fence, giữ blocked/unknown và không takeover để mutation; không hứa failover tự động. Primitive cụ thể phải được discovery và deny/fault-test trước release. Request đã rời broker vẫn có thể hoàn tất sau cancel, nên phải read-back.

Audit event dự kiến có sequence, event/attempt/operation ID, timestamp, actor/role/invocation, state trước/sau, proposal/schema/policy references, approval evidence reference, tool operation/target, request digest, receipt/error, verification ref và lý do chuyển trạng thái. Token/secret không ghi log. State, log và artifact cần access control; chain hash giúp phát hiện sửa đổi nhưng không thay thế kho lưu đáng tin hoặc bảo vệ khỏi chủ máy sửa dữ liệu.

## 6. Recovery và lỗi

| Tình huống | Hành vi bắt buộc |
|---|---|
| Planner lỗi, output malformed hoặc thiếu field bắt buộc | Giữ draft/needs_input hoặc failed; không freeze và không mutation |
| Reviewer lỗi hoặc stale result | Block approval; có thể chạy review lại cùng draft/snapshot nếu còn hiệu lực, lưu invocation mới |
| Agent/role kết luận xung đột | Lưu mọi output; không merge tự động; reviewer dùng contract hoặc người dùng quyết định qua proposal mới |
| Reject/cancel trước dispatch | Không ghi task; ghi quyết định và hủy pending operations |
| Cancel khi có action đang chạy | Chặn action tiếp theo; reconcile/verify action đã dispatch; không hứa rollback |
| Approval hết hạn giữa các action | Chặn action chưa dispatch; giữ receipt đã có; xin approval mới đúng phần còn lại, sau review/snapshot lại |
| Task revision đổi hoặc CAS conflict | Không tự ghi đè/rebase; invalidate phần proposal phụ thuộc; lập và duyệt proposal mới |
| Crash trước intent bền vững | Không có cơ sở để dispatch; sau khôi phục kiểm tra lại proposal/approval trước khi làm tiếp |
| Crash sau intent nhưng chưa biết đã dispatch hay chưa | Coi là unknown; không suy đoán từ log thiếu response |
| Recovery khi instance cũ chưa được xác nhận dừng/fence | Block takeover/mutation; không dùng CAS state hoặc lease timeout để suy ra side effect đã bị chặn |
| Create timeout không có task ID | Nếu backend có idempotency/correlation đã xác minh, dùng để reconcile; nếu không thì block và chuyển người dùng xác minh, không match theo title/nội dung |
| Update timeout có target | Đọc target/revision/history nếu có; khớp nội dung hiện tại chưa chứng minh action của run nếu thiếu receipt/correlation; giữ giới hạn attribution rõ ràng |
| Verifier lỗi hoặc đọc backend chưa nhất quán | Chưa xác minh; bounded read retry theo semantics backend được discovery, không lặp mutation |
| Một số action đã thành công | Báo partial với từng action; không xóa hoặc tự rollback task |
| Audit/state write thất bại sau mutation | Dừng dispatch, giữ evidence có thể cứu được và đánh dấu unknown/reconciling; không báo complete |

Không hứa exactly-once nếu backend thiếu primitive cần thiết. Khi không thể xác định outcome an toàn, điểm kết thúc hợp lệ là unknown có evidence và hướng dẫn xử lý.

## 7. Adapter còn phải xác minh

Adapter run/approval phải chứng minh create/read run, publish/freeze proposal, revision/digest, nhận và kiểm tra quyết định người dùng, revoke/cancel/expiry và recovery theo protocol gốc.

Adapter Agent Teams phải chứng minh read/list/create/update, schema, scoping, CAS/error semantics, read-after-write và primitive reconciliation nếu có. Thiếu create hoặc update có thể giảm scope bằng proposal mới; không bật capability thiếu bằng suy đoán.

Adapter agent phải chứng minh task assignment hoặc cách gọi worker thực, identity và phase, input/output bounded, timeout/cancel và enforcement tool/credential. Nếu runtime chỉ có nhãn role hoặc worker vẫn có route ghi trực tiếp, chưa đủ điều kiện release multi-agent.

Các adapter này là yêu cầu tích hợp, chưa phải tên API đã tồn tại. Không có plugin mới hoặc adapter giả trong repository.
