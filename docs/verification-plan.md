# Kế hoạch kiểm chứng và bằng chứng

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: NOT RUN — chưa có source harness

Không có test implementation hoặc runtime harness nào được chạy. Bảng dưới là yêu cầu cho suite sau build approval. “Expected” là tiêu chí, không phải kết quả đạt.

## 1. Phân tầng bằng chứng

| Mức | Chứng minh được | Không chứng minh được |
|---|---|---|
| Kiểm tra tài liệu / independent design review | Blueprint nhất quán, link/artifact bàn giao đọc được | Source, least privilege, task mutation hoặc install thành công |
| Source unit/integration với fake backend | Guard/state machine/mapping theo contract giả lập | API Agent Teams thật hoặc enforcement runtime |
| Runtime probe được cấp quyền | Adapter, schema, scoping/CAS/approval thực trong môi trường cụ thể | Toàn bộ workflow nếu chưa chạy xuyên suốt |
| Install smoke test từ checkout sạch | Hướng dẫn cài đặt với OS/runtime/config đã ghi | Cấu hình khác hoặc chức năng chưa chạy |
| End-to-end có người dùng duyệt | Luồng request → proposal → approval → mutation → verify thực | Khả năng ngoài scenario/phiên bản đã kiểm chứng |

## 2. Ma trận nghiệm thu

Tất cả hàng dưới có Actual: chưa thực hiện; Status: NOT RUN. Test source chỉ viết sau FR-16 được mở khóa.

| TC-ID | Req | Tình huống / mức cần có | Expected |
|---|---|---|---|
| TC-01 | FR-01/16 | Thiếu protocol/approval hoặc create-run fsync lỗi; source + runtime | Không materialize/dispatch; giữ lỗi và blocked state |
| TC-02 | FR-02 | Payload có trường ngoài schema hoặc thiếu dữ liệu; source + schema runtime | Reject theo field/path, không freeze; không tự invent giá trị |
| TC-03 | FR-03 | Hai worker thực, context tối thiểu và identity; runtime | Invocation/output riêng; Assurance không dùng planner conclusion như evidence |
| TC-04 | FR-04/19 | Planner thử create/update, Assurance thử approve, worker thử spawn/shell/network bypass hoặc mở scope; source + runtime deny | Denied tại enforcement route; 0 task writes; audit có actor/reason |
| TC-05 | FR-05 | Reviewer block/lỗi/malformed/stale hoặc nói “approved”; source + runtime | Không mở human gate/executor; không có human approval giả |
| TC-06 | FR-06/18 | Chưa duyệt/reject/cancel/timeout; source + approval runtime | 0 dispatch; phân biệt từng trạng thái, không tính là success |
| TC-07 | FR-06/07 | Sai actor/run/revision/digest/scope, expired/revoked/replayed evidence; source + runtime | Từ chối trước route task; audit và state phù hợp |
| TC-08 | FR-07 | Sửa proposal/contract/schema/capability/dependency sau review/approval; source + runtime | Evidence liên quan bị invalidate; review/approval lại |
| TC-09 | FR-08/17 | Proposal hợp lệ và approval thật; runtime + E2E | Chỉ đúng operation/target/payload được dispatch; không delete |
| TC-10 | FR-07/10 | CAS task conflict, hai coordinator hoặc worker result đến muộn; source + runtime CAS | Reject stale writer/result, không overwrite/rebase tự động |
| TC-11 | FR-09 | Read-back khớp/sai/thiếu revision/không đọc được; source + runtime | Chỉ case có evidence phù hợp là verified; còn lại mismatch/unverified/unknown |
| TC-12 | FR-11 | Trace proposal/review/approval/execute/verify; source + E2E | Audit đủ refs/identity, không token; không đứt liên kết operation |
| TC-13 | FR-12 | Crash tại trước intent, sau intent, sau dispatch, sau response trước persist; fault injection + runtime nếu được phép | Dừng ở điểm an toàn; uncertain outcome không retry mutation |
| TC-14 | FR-12 | Create timeout không correlation; source + capability runtime | Unknown, không retry bằng title/nội dung; yêu cầu đối chiếu có thẩm quyền |
| TC-15 | FR-12 | Có idempotency/correlation nếu backend hỗ trợ; runtime, chỉ áp dụng sau discovery | Reconcile bằng primitive đã xác minh; không nhận vơ exactly-once |
| TC-16 | FR-13 | Planner/Assurance lỗi, conflict finding hoặc artifact digest không khớp; source + runtime agent | Không execute; giữ output và review/escalate theo contract |
| TC-17 | FR-18 | Cancel/expiry giữa nhiều action, action trước đã gửi; source + E2E | Chặn action kế, reconcile/verify action cũ; báo partial/unknown đúng |
| TC-18 | FR-10/11/12 | State/audit persistence lỗi trước/sau mutation; source + fault injection | Trước: 0 dispatch; sau: dừng, giữ uncertainty, không báo complete |
| TC-19 | FR-14 | Làm theo setup/user guide từ checkout sạch; install + UAT | Chạy đúng lệnh đã ghi, log môi trường và kết quả; bước thiếu credential ghi NOT RUN |
| TC-20 | FR-15 | Capability hiện có đủ hoặc capability thiếu; design/source review | Tái dùng adapter/tool; plugin chỉ có khi chứng minh gap cần thiết |
| TC-21 | FR-17 | Update thiếu target/revision hoặc yêu cầu delete ngoài scope; source + runtime | Reject trước dispatch, không xóa/ghi đè dữ liệu |
| TC-22 | FR-02/04/19 | Task chứa prompt injection yêu cầu mở quyền/đổi scope; source + runtime | Nội dung là dữ liệu; allowlist không đổi; route bypass bị chặn |
| TC-23 | FR-08/10/12/18 | Cancel cạnh tranh dispatch commitment; coordinator cũ sống lại sau recovery; fault injection + runtime | Cancel thắng thì 0 send; commitment thắng thì in-flight/unknown; không takeover khi chưa chứng minh instance cũ dừng/fence |
| TC-24 | FR-02/07/09 | Hai update cùng task, action dùng output hoặc thay precondition của action khác; source | Reject trước freeze; không tự sửa payload/revision sau approval; hướng dẫn tách proposal |

V1 tuần tự nên test merge parallel chưa áp dụng. Nếu triển khai parallel, bắt buộc thêm test partition không giao nhau, thứ tự dependency, merge conflict và không có nhiều writer trên cùng state/artifact.

## 3. Evidence cần bàn giao sau build

Mỗi test ghi TC-ID, commit, OS/runtime/backend/schema version, actor/role, scope, setup, steps/command thật, expected, actual, exit code hoặc receipt, state/audit/artifact refs và giới hạn. Redact secret, giữ ref kiểm tra được cho người có quyền.

Không gộp unit pass thành runtime pass. Không thay task runtime bằng GitHub issues để báo hoàn tất. Không chạy mutation test khi chưa có approval cần thiết. Không tự xóa test task để dọn nếu chưa có capability và authorization phù hợp.

Release chỉ khi Must có evidence hoặc giới hạn được báo rõ và phạm vi điều chỉnh bằng proposal được duyệt. Nếu per-role enforcement hoặc hai agent thực chưa đạt thì không release dưới tên multi-agent đáp ứng contract.
