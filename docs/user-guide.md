# Workflow cho người dùng

Version: 0.1-design | Owner: thongle2003 | Date: 2026-12-03 | Status: Thiết kế sử dụng — chưa nghiệm thu giao diện/CLI

Chưa có chương trình để chạy. Các bước dưới mô tả hành vi phải có sau build approval và triển khai; không phải lệnh hoặc màn hình đã tồn tại. Không có demo ghi task trong repo hiện tại.

## 1. Khởi chạy và nhập yêu cầu

Entry point sẽ được lấy từ source thực tế sau triển khai. Trước khi nhận yêu cầu, harness hiển thị readiness của run/approval/task/worker adapters và scope đang được cấp. Capability chưa xác minh phải bị vô hiệu hóa.

Ví dụ yêu cầu nghiệp vụ: “Chia công việc hoàn thành chức năng đăng nhập thành các task để nhóm có thể theo dõi.” Người dùng bổ sung scope và thông tin còn thiếu khi Planner hỏi. Không phải cung cấp deadline/priority/người phụ trách nếu schema hoặc quyền không hỗ trợ; agent không được tự điền.

## 2. Xem proposal và review

Người dùng phải thấy: run reference, proposal revision/digest do protocol gốc cấp, danh sách create/update với target/payload cụ thể, thông tin thiếu/assumption, dữ liệu phụ thuộc, quyền dùng, review findings và tiêu chí verify. Trường task hiển thị theo schema thực tế.

Nếu proposal chưa hoàn chỉnh hoặc reviewer block, harness chưa mở thực thi. Người dùng có thể bổ sung dữ liệu hoặc yêu cầu sửa. Sửa làm proposal thành revision mới; review và approval liên quan của revision cũ mất hiệu lực.

## 3. Duyệt, từ chối hoặc hủy

- **Duyệt:** qua approval route xác thực, cho đúng proposal đang hiển thị. Harness xác minh scope và thời hạn trước dispatch. Nhắn “OK” trong context agent không mặc định là approval.
- **Từ chối:** ghi quyết định, không dispatch operation nào của proposal đó; muốn làm lại phải qua proposal/review thích hợp.
- **Hủy:** ngừng action chưa dispatch. Nếu action đã gửi, harness vẫn phải read-back/reconcile và báo outcome; hủy không có nghĩa dữ liệu đã được hoàn tác.
- **Để hết hạn hoặc mất kết nối:** không tính là approve. Harness giữ trạng thái để tiếp tục/review lại theo policy.

Không nhập quyết định thay người khác. Reviewer và Planner không có quyền duyệt thay người dùng, kể cả khi cả hai đồng ý.

## 4. Theo dõi agent và run

Giao diện hoặc route đọc trạng thái tương lai phải cho xem run state/revision, agent identity và phase, input/output artifact refs, trạng thái review, approval reference/expiry, action receipts và verification. Hiện chưa có lệnh đọc log hoặc path store nào của harness được triển khai.

Một run tuần tự sẽ hiển thị Planner → Assurance review → chờ người dùng → Executor của harness → Assurance verify. Hàng chờ approval không phải lỗi agent. Không hiển thị Executor như một LLM agent nếu implementation là logic xác định.

Run state, audit log và artifact index phải liên kết qua run/operation/invocation IDs; quyền xem cần kiểm tra scope. Không ghi credential vào artifact. Người dùng chỉ nhận kết luận có evidence gắn với proposal đã duyệt.

## 5. Đọc kết quả

| Kết quả | Ý nghĩa và việc tiếp theo |
|---|---|
| Completed / verified | Mọi action yêu cầu có read-back phù hợp và evidence đầy đủ |
| Partial | Xem từng task thành công và từng action chưa thực hiện/thất bại; không chạy lại toàn run mù |
| Verification failed | Backend khác proposal; xem expected/actual; nếu sửa cần proposal/approval mới |
| Unverified | Có write receipt nhưng chưa đọc/đối chiếu đủ; chờ hoặc khởi lại verify, không lặp mutation |
| Unknown | Action có thể đã xảy ra; reconcile bằng ID/receipt/correlation hợp lệ; không tạo lại task |
| Rejected/cancelled/blocked | Xem quyết định hoặc lý do; action đã dispatch trước cancel vẫn có outcome riêng |

Nội dung giống nhau của một task chưa chứng minh đó là task do run tạo. Không dùng tên/title để tự xác nhận hoặc retry create.

## 6. Gián đoạn, stale và xung đột

Khi mở lại run bị gián đoạn, harness đọc state/evidence bền vững. Action đã dispatch nhưng chưa rõ outcome phải vào reconciliation trước. Approval hết hạn hoặc proposal stale yêu cầu refresh/review và approval mới; không tự áp lại quyết định cũ.

Nếu task đã được người khác sửa, CAS conflict chặn ghi đè. Nếu agent bất đồng, xem các finding và contract; harness không tự chọn cách mở quyền lớn hơn. Người dùng quyết định nội dung/scope qua proposal mới, không duyệt bằng lời của agent.

Các thao tác này phải được nghiệm thu bằng luồng thực trước khi tài liệu đổi trạng thái sang hướng dẫn vận hành đã xác minh. Xem [kế hoạch verification](verification-plan.md).
