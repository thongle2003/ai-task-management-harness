# Bàn giao local harness

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local source/test handoff; real acceptance pending

Bổ sung tích hợp: src/mcp.mjs cung cấp tool plane giới hạn và src/deepseek-config.mjs tạo/cài preset riêng. [DeepSeek guide](deepseek-harness.md) và [evidence](../evidence/deepseek-integration.md) ghi SDK/UI calls thật; preset Desktop đã cài nhưng app chưa restart. Task backend/approval thật của Agent Teams và native multi-agent acceptance vẫn chưa được bật.

## Source và cách dùng

- src/model.mjs: schema demo, validation, canonical digest/binding.
- src/store.mjs: SQLite run CAS, snapshot read, atomic state/audit, integrity checks.
- src/harness.mjs: orchestration, proposal freeze, local human decision, dispatch, verification và recovery.
- src/runtime.mjs + worker.mjs: separate deterministic worker processes, bounded JSON, timeout, minimal environment và Node permissions; SQLite module bị tắt ở worker.
- src/adapters.mjs: fake SQLite task backend với scope/CAS/receipts; DisabledAgentTeams fail closed.
- src/cli.mjs: CLI operator; test/*.test.mjs: test source/CLI/runtime probes local; examples/operations.json: input mẫu.

Làm theo [setup](setup.md) và [user guide](user-guide.md). Xem [architecture](architecture.md) cho trách nhiệm/input/output/quyền và luồng; [local-build](../evidence/local-build.md) cho bằng chứng.

## Kiểm chứng và giới hạn

Test local kiểm tra schema/scope/CAS, proposal/approval binding, reject/cancel/expiry, role failure/conflict, partial/unknown, mismatch, persistence lỗi, fencing, stale verifier và deny probes. Fake backend/test double không thay evidence Agent Teams thật. Clean-checkout smoke được ghi riêng trong evidence.

Review độc lập phát hiện stale verification, read snapshot inconsistency, worker SQLite bypass và recovery trước commitment. Đã bổ sung regression RED→GREEN trước sửa. Review code không là user approval hoặc nghiệm thu runtime thật.

## Chưa là tính năng hoạt động

Agent Teams task adapter, DSH run/approval service, LLM agent runtime, member/workload/deadline/priority API; dashboard; parallel agents; OS sandbox; distributed recovery; bảo vệ khỏi operator cùng OS user sửa source/DB. Không có plugin mới hoặc tracker ngoài.

## Tiếp tục tích hợp thật

1. Discovery schema/CRUD/CAS/scoping/read-after-write và receipt/idempotency nếu có; lưu evidence phiên bản/API thật.
2. Discovery approval authority người dùng và run/proposal binding thật; không dùng demo decision.
3. Discovery agent runtime/task assignment/role enforcement; chứng minh deny paths/context isolation. Không có thì báo unsupported.
4. Viết adapter theo API đã xác minh, bật sau readiness/permission review; mutation probe cần approval và E2E người dùng.
5. Giữ unknown khi không thể reconcile; không invent SDK/field để lấp thiếu capability.

Yêu cầu cũ dừng trước materialize đã được người dùng điều chỉnh cho build local. Lịch sử design-only ở commit 7ba1f95 và evidence/document-check.md; không còn là trạng thái source hiện tại.
