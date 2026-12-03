# Contract phiên bản đầu

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local build authorized; real integration acceptance pending

## Thay đổi điều kiện build do người dùng cho phép

Người dùng đã cho phép triển khai source và test trong Codex mà không cần DSH run protocol cho giai đoạn build. Được dùng fake adapter để kiểm thử, phải ghi rõ giới hạn; adapter chưa xác minh phải bị vô hiệu hóa. Thao tác tạo/cập nhật task thật vẫn phải có approval hợp lệ. Không tuyên bố đã tích hợp Agent Teams hoặc hoàn thành multi-agent runtime khi chưa có evidence.

Thay đổi này thay thế yêu cầu cũ phải có DSH build approval trước materialize đối với source/test local. Nội dung gốc còn giữ làm lịch sử. FR-01/02 được kiểm thử bằng schema demo riêng; không chứng minh schema Agent Teams. FR-03/04 chỉ có process orchestration/deny probes của worker mô phỏng, chưa nghiệm thu agent runtime thật.

Implementation hiện tại: [architecture](architecture.md), [verification](verification-plan.md), [evidence](../evidence/local-build.md). Local OS operator chỉ cấp approval cho fake task backend; real adapters luôn disabled.

## 1. Mục tiêu và nguồn yêu cầu

Chuyển yêu cầu tự nhiên thành task có thể theo dõi mà người dùng kiểm soát được nội dung, phạm vi ghi dữ liệu và kết quả. Harness là sản phẩm cốt lõi; agent tạo đề xuất, còn harness cưỡng chế contract, quyền, approval, state, audit và verification.

Nguồn: yêu cầu gốc do người dùng cung cấp và phần bổ sung multi-agent/build/bàn giao trong cùng chat ngày 2026-12-03. Các chi tiết discovery từ session cũ là thông tin được báo lại, không phải kết quả runtime của session hiện tại. Xem [bằng chứng](capability-evidence.md).

Thành công chỉ khi toàn bộ tiêu chí Must bên dưới có bằng chứng phù hợp. Bản thiết kế hoặc sự đồng ý của reviewer không đủ để kết luận harness đã hoạt động.

## 2. Yêu cầu và tiêu chí chấp nhận

| ID | Mức | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|---|
| FR-01 | Must | Discovery trước build | Lưu bằng chứng route run/approval, schema task, CRUD/CAS và adapter agent; mục chưa biết không được bật |
| FR-02 | Must | Proposal theo schema thực | Payload chỉ dùng trường trong schema đã chụp; thiếu thông tin bắt buộc thì chặn freeze; không tự bịa deadline, priority, assignee, workload |
| FR-03 | Must | Multi-agent thực và tối thiểu | Hai identity/execution riêng cho Planner và Assurance; từng invocation có input/output, phase, capability và evidence; không dùng nhãn prompt để thay cơ chế cưỡng chế |
| FR-04 | Must | Least privilege | Gọi tool ngoài allowlist, đọc sai scope, ghi task từ agent hoặc tự tăng quyền đều bị route broker từ chối và ghi audit |
| FR-05 | Must | Review độc lập | Review trỏ đúng proposal/schema/policy revision; không có quyền duyệt thay người dùng; kết quả chưa đạt chặn trình duyệt |
| FR-06 | Must | Approval gắn proposal | Mutation chỉ chạy với quyết định người dùng xác thực, đúng run/revision/digest/scope, còn hạn và chưa bị thu hồi |
| FR-07 | Must | Chống stale và replay | Đổi proposal, contract, capability hoặc dữ liệu phụ thuộc làm evidence/approval liên quan mất hiệu lực; CAS conflict không tự rebase rồi tiếp tục |
| FR-08 | Must | Thực thi có kiểm soát | Executor chỉ dispatch operation đã duyệt, kiểm tra gate trên đúng route trước mỗi action; không có bypass trực tiếp Agent Teams |
| FR-09 | Must | Verification đọc lại | So sánh read-back từ backend với operation đã duyệt; lưu identity, task ID, backend revision và kết luận từng action |
| FR-10 | Must | Một nơi ghi state | Coordinator tuần tự hóa run state; agent chỉ trả artifact; CAS/version check từ chối stale result và nhiều writer |
| FR-11 | Must | Audit đủ truy vết | Truy từ yêu cầu → proposer → reviewer → human approval → executor → verifier; gồm lỗi, partial và unknown |
| FR-12 | Must | Recovery không ghi trùng | Sau dispatch có kết quả chưa rõ thì dừng ghi, reconcile bằng bằng chứng định danh; không retry create chỉ dựa trên nội dung giống nhau |
| FR-13 | Must | Xung đột và lỗi agent | Agent lỗi hoặc kết quả xung đột không mở thêm quyền; dừng phần phụ thuộc, review lại hoặc chuyển người dùng quyết định theo contract |
| FR-14 | Must | Handoff có thể kiểm chứng | Source/test theo authorization build hiện hành; hướng dẫn từ repository thực tế; nêu rõ lệnh/tình huống nào đã chạy, môi trường và kết quả |
| FR-15 | Must | Không tự thêm plugin | Chỉ thêm integration/plugin nếu discovery chứng minh thiếu capability cần thiết; không tự đổi sang tracker ngoài Agent Teams |
| FR-16 | Must | Tuân thủ build authorization đã điều chỉnh | Cho phép source/test local theo chỉ thị mới; không dùng approval demo cho task thật hoặc tự bật adapter chưa xác minh |
| FR-17 | Must | Không overwrite/delete ngoài phạm vi | V1 không có delete task; update phải có target và revision đã xác minh; không rollback bằng xóa dữ liệu |
| FR-18 | Must | Từ chối/hủy có hiệu lực | Không dispatch action mới sau reject/cancel; action đã dispatch vẫn phải reconcile và verify, không báo đã rollback |
| FR-19 | Must | Giữ phạm vi được cấp | Quyền của run là giao giữa contract, policy và capability thực; agent không tự mở rộng scope hoặc cấp quyền cho nhau |

## 3. Input, output và điểm dừng

Input nghiệp vụ: yêu cầu tự nhiên, scope người dùng được phép, tiêu chí hoàn tất, dữ liệu task đọc được và schema/capability snapshot. Chưa biết project/team/task thì không đoán. Read/list chỉ được dùng khi backend xác nhận scope và quyền.

Output trước approval: proposal bất biến, danh sách thay đổi cụ thể, thông tin thiếu, assumption, dependency snapshot và review có thể kiểm tra. Không biến assumption chưa xác nhận thành giá trị ghi task.

Output sau execution: từng operation cùng target/task ID, backend revision, trạng thái dispatch và read-back; tổng hợp thành công, thất bại, bị chặn, partial, chưa xác minh hoặc unknown. Chỉ có output khi đủ evidence; không mặc định success vì tool không báo lỗi.

Dừng khi thiếu route cần thiết, persistence thất bại, thiếu schema, scope không xác định, kết quả agent không hợp lệ, chưa có approval, proposal stale, approval hết hạn, CAS conflict hoặc mutation outcome chưa rõ. Điểm dừng phải có lý do và cách tiếp tục; không tự đổi route để vượt gate.

## 4. Hai approval khác nhau

- **Build authorization hiện hành:** người dùng đã trực tiếp cho phép build/test local trong Codex; không cần DSH build approval cho phạm vi này. Chưa có DSH run/proposal approval và không giả danh đã có.
- **Task approval:** sau khi harness được triển khai, người dùng duyệt proposal tạo/cập nhật task trong từng run nghiệp vụ. Build approval không duyệt sẵn các task trong tương lai.

Chỉ adapter approval đã xác minh mới cung cấp evidence quyết định có danh tính người duyệt và binding đầy đủ. Không lấy JSON do agent gửi, trường `approved` trong prompt hoặc câu trả lời mơ hồ làm approval. Tên API và cấu trúc token thực tế còn phải discovery; đây là yêu cầu thiết kế.

Yêu cầu đưa lên GitHub và chỉ thị build mới cho phép đồng bộ source/test/docs đã kiểm chứng vào repo riêng tư. Không cho phép mutation task thật ngoài approval gate.

## 5. Phạm vi và quyết định thiết kế

DEC-01: Hai role Planner/Assurance, Assurance ở hai pha tách biệt; Executor là logic của harness. Bản local triển khai process mô phỏng cho hai role, chưa triển khai LLM agent runtime thật.

DEC-02: V1 chạy tuần tự. Không cần parallel để đáp ứng workflow; không có agent nào cùng sửa state/artifact. Chỉ thêm parallel sau khi có nhu cầu và chứng minh partition độc lập.

DEC-03: Bản local chọn Node.js 26+, SQLite builtin và CLI, không dependency ngoài. Demo schema/backend được đặt tên riêng; không suy ra mapping cho Agent Teams.

DEC-04: V1 từ chối operation phụ thuộc output/precondition bị operation khác trong cùng proposal thay đổi, và từ chối nhiều update cùng task. Chuỗi phụ thuộc cần proposal/review/approval mới sau verification bước trước.

DEC-05: Không takeover run để mutation khi chưa chứng minh executor/broker cũ đã dừng hoặc bị fence. Dispatch commitment được tuần tự hóa với cancel; sau commitment, outcome có thể unknown và không tự retry. Đây là giới hạn V1 để tránh hai instance phát side effect.

Ngoài phạm vi: tracker ngoài, member/workload API chưa có bằng chứng, deadline/priority ngoài schema, delete, tự cấp quyền, tự phê duyệt, cam kết exactly-once hoặc OS sandbox khi chưa được chứng minh.

## 6. Giả định, dependency và rủi ro

ASM-01: Tích hợp thật phụ thuộc môi trường DSH cung cấp route gốc, hiện chưa xác minh. Thiếu route không chặn build local đã được cho phép; không coi local protocol là DSH protocol.

ASM-02: Runtime tương lai có thể cô lập tool/credential của worker; chỉ bật multi-agent sau bằng chứng thực thi. Nếu không, báo unsupported và không tuyên bố đã đáp ứng FR-03/04.

| ID | Rủi ro | Khả năng / tác động | Xử lý |
|---|---|---|---|
| R-01 | Mất state sau mutation | Chưa biết / Cao | Ghi intent bền vững trước dispatch; failure chặn ghi; outcome unknown cần reconcile |
| R-02 | Nhầm session coordination với SDK sản phẩm | Cao / Cao | Capability matrix, adapter probe và deny test; không nhúng tool chat thành API giả |
| R-03 | Agent có tool rộng vượt broker | Chưa biết / Cao | Runtime phải cưỡng chế allowlist và loại credential trực tiếp; nếu không làm được thì không bật |
| R-04 | Task/schema thay đổi sau approval | Chưa biết / Cao | Snapshot, revision/CAS, invalidation và review/approval lại |

Truy vết nghiệm thu: [verification-plan.md](verification-plan.md). Local implementation đã có bằng chứng riêng; phần integration thật vẫn chưa nghiệm thu và bị disabled.
