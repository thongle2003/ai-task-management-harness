# Hướng dẫn dùng local demo

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: CLI implemented; real Agent Teams disabled

Các lệnh dùng PowerShell ở root repo, Node.js 26+. Task là dữ liệu fake trong SQLite local. Luôn thêm --mode demo; nếu dùng --db, truyền cùng path cho mọi lệnh liên quan.

## Nhập yêu cầu và xem proposal

~~~powershell
node src/cli.mjs doctor --mode demo
$draft = node src/cli.mjs plan --mode demo --scope demo-team --request "Thiết kế đăng nhập; Viết kiểm thử đăng nhập" | ConvertFrom-Json
$draft.id
$draft.proposal.revision
$draft.proposal.digest
node src/cli.mjs show --mode demo --run $draft.id
~~~

Planner mô phỏng tách dấu chấm phẩy/xuống dòng thành task độc lập, không suy luận bằng LLM. Không tự thêm deadline, priority hoặc assignee. Assurance kiểm tra schema và content digest trong process riêng. Run awaiting_approval chưa ghi task.

Show trả proposal, scope, payload, revision/digest, preconditions, review artifact và trạng thái action. Operator cần đọc nội dung trước quyết định. Local digest là SHA-256 canonical JSON của harness, không phải evidence DSH protocol.

## Duyệt, từ chối, hủy và sửa

~~~powershell
node src/cli.mjs approve --mode demo --run $draft.id --revision $draft.proposal.revision --digest $draft.proposal.digest --expires-in 900
node src/cli.mjs execute --mode demo --run $draft.id
~~~

Chỉ operator CLI cấp demo approval. Agent output có field approved hoặc field ngoài schema bị từ chối. Approval bind run/revision/digest/scope và thời hạn; execute kiểm tra lại trước từng commitment.

Các lựa chọn thay thế trước execute:

~~~powershell
node src/cli.mjs reject --mode demo --run $draft.id --revision $draft.proposal.revision --digest $draft.proposal.digest
node src/cli.mjs cancel --mode demo --run $draft.id
~~~

Đây là lựa chọn riêng: không chạy cả reject và cancel cho cùng run đã kết thúc. Cancel chặn action chưa committed; action committed là in-flight và vẫn cần reconcile/verify. Không có rollback/delete.

Sửa khi chưa dispatch:

~~~powershell
$draft = node src/cli.mjs revise --mode demo --run $draft.id --request "Thiết kế đăng nhập mới; Viết kiểm thử đăng nhập mới" | ConvertFrom-Json
node src/cli.mjs show --mode demo --run $draft.id
~~~

Revise xóa approval cũ, review lại và tạo revision mới. Duyệt bằng revision/digest mới. Có thể revise needs_input, blocked, rejected, stale, expired nếu chưa dispatch; run đã có commitment phải giữ evidence và tạo run mới cho phần còn lại.

## Payload create/update cụ thể

Schema demo v1 có title, description, status (todo/doing/done). Schema v2 thêm assignee (local member ID) và requirements (mảng mã FR/NFR/MTR/SR), **không phải schema Agent Teams**. Harness chọn v2 khi operations chứa metadata này, vẫn kiểm tra proposal v1 cũ bằng schema v1. Có thể nhập operations bằng file:

~~~powershell
$draft = node src/cli.mjs plan --mode demo --scope demo-team --request "Tạo task theo file đã xem" --operations examples/operations.json | ConvertFrom-Json
~~~

Ví dụ update: thay TASK_ID bằng ID thật từ tasks và expectedRevision bằng revision hiện tại; ghi JSON này vào update.json:

~~~json
[
  {
    "id": "update-login",
    "kind": "update",
    "taskId": "TASK_ID",
    "expectedRevision": 1,
    "payload": { "title": "Kiểm thử đăng nhập", "description": "Đã xem xét yêu cầu", "status": "doing" }
  }
]
~~~

~~~powershell
node src/cli.mjs tasks --mode demo --scope demo-team
$draft = node src/cli.mjs plan --mode demo --scope demo-team --request "Cập nhật task đã chọn" --operations update.json | ConvertFrom-Json
~~~

Xem rồi duyệt như trên. Sai scope/revision hoặc task thay đổi sau approval sẽ chặn ghi đè. Update thay toàn bộ payload ba trường. V1 từ chối duplicate ID, nhiều update cùng task, field dependsOn và tham chiếu output liên operation. Chuỗi phụ thuộc cần proposal mới sau verify. Khi revise operation file, truyền lại file đầy đủ bạn muốn áp dụng.

## Theo dõi, audit và artifact

~~~powershell
node src/cli.mjs runs --mode demo
node src/cli.mjs show --mode demo --run $draft.id
node src/cli.mjs audit --mode demo --run $draft.id
node src/cli.mjs tasks --mode demo --scope demo-team
~~~

Runs liệt kê state. Show.artifacts chứa invocation ID, phase/role, input/output, digest và PID do host ghi; actions chứa correlation key, receipt và read-back evidence. Audit có sequence/hash chain, actor, proposal/approval refs và transition. Không có dashboard hoặc agent chạy nền sau khi CLI kết thúc.

Luồng: Planner process → Assurance review process → chờ operator → executor xác định trong harness → Assurance verify process. Review và verify là invocation/context mới của cùng role logic; Executor không phải LLM agent.

## Lỗi, gián đoạn và kết quả

| State / exit | Ý nghĩa và xử lý |
|---|---|
| completed / 0 | Tất cả action có receipt/read-back đúng và verifier đồng ý |
| awaiting_approval, approved / 0 | Chờ bước tiếp; chưa đồng nghĩa task đã được ghi |
| rejected, cancelled / 0 | Quyết định đã ghi; xem action riêng nếu cancel sau commitment |
| stale, expired, blocked, needs_input / 1 | Đọc error/missing; nếu chưa dispatch thì sửa và duyệt proposal mới |
| partial / 1 | Xem action verified/pending/failed; không chạy lại toàn run |
| unknown / 1 | Có thể đã ghi; dùng recover, không tạo lại task theo title |
| unverified / 1 | Có receipt nhưng thiếu verification; verify lại bằng read-only |
| verification_failed / 1 | Expected/actual hoặc kết quả agent không khớp; giữ evidence, không tự sửa task |
| real-disabled / 2 | Adapter thật chưa xác minh; chọn demo để thử local |

~~~powershell
node src/cli.mjs recover --mode demo --run $draft.id
node src/cli.mjs verify --mode demo --run $draft.id
~~~

Recover chỉ đọc receipt/task backend, ghi state/audit; không retry mutation. Recovery bị chặn nếu coordinator cũ còn sống hoặc không chứng minh được đã dừng. Chỉ tự kiểm tra PID cùng host; không takeover đa máy hoặc cấp quyền bằng lease timeout.

Mất receipt thì giữ unknown kể cả task có nội dung giống nhau. Persistence lỗi trước commitment chặn dispatch; lỗi sau commitment phải reconcile. DB chứa nội dung request/task/artifact: giữ để điều tra, không xóa DB như cách retry run.
