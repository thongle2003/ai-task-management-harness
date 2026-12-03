# Verification matrix

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local tests implemented; real runtime acceptance NOT RUN

## DeepSeek transport bổ sung

MCP và generator/preset có test riêng trong test/mcp.test.mjs và test/deepseek-config.test.mjs. Các ca kiểm tra authority không có approve/admin tool, fixed scope/db/mode, execute thiếu approval, temp-backend approved path, UTF-8 chunking, invalid frames, backup/idempotence/conflict và output directory sạch. [DeepSeek evidence](../evidence/deepseek-integration.md) ghi SDK/UI model tool call thật và guard bị chặn. Đây là nghiệm thu transport/preset, không đổi trạng thái NOT RUN của real Agent Teams task storage/approval/native multi-agent trong bảng gốc.

Các tên test bên dưới nằm trong test/core.test.mjs, harness.test.mjs, runtime.test.mjs và cli.test.mjs. Chạy npm.cmd test để lấy số liệu hiện hành; [local-build](../evidence/local-build.md) ghi command/môi trường và kết quả đã chạy. Fake backend được ghi SQLite thật nhưng không là Agent Teams.

| TC | Req | Bằng chứng local đã chạy | Real runtime |
|---|---|---|---|
| 01 | FR-01/16 | Default disabled, explicit demo, persistence failure blocks dispatch | DSH discovery/approval/fsync NOT RUN |
| 02 | FR-02 | Strict schema unsupported/missing fields; duplicate/dependent operations rejected | Agent Teams schema NOT RUN |
| 03 | FR-03 | Separate process PID/role/phase + invocation artifacts | LLM/Agent Teams agents NOT RUN |
| 04 | FR-04/19 | Worker deny fs read/write, network, child process; SQLite disabled; no inherited credentials | OS sandbox/real runtime enforcement NOT RUN |
| 05 | FR-05 | Reviewer error/block/stale digest, malicious planner approval field rejected | Real reviewer runtime NOT RUN |
| 06 | FR-06/18 | No approval/reject/cancel → zero demo writes | Real authority NOT RUN |
| 07 | FR-06/07 | Wrong digest/revision/actor/scope, expiry/replay rejected; cancel clears decision | Remote authentication/revocation NOT RUN |
| 08 | FR-07 | Revise invalidates approval; contract/schema/policy checked on dispatch | Real version/schema change NOT RUN |
| 09 | FR-08/17 | Approved exact demo write/read-back; replay execute rejected | Task mutation NOT RUN |
| 10 | FR-07/10 | Task CAS, two executor acquisition, snapshot-consistent state/audit, stale verifier regression | Backend/runtime CAS NOT RUN |
| 11 | FR-09 | Matching/mismatching/unreadable evidence; verifier failure/conflict cannot complete | Real read-after-write NOT RUN |
| 12 | FR-11 | Audit role trace/hash/state binding; invocation input/output + receipts | Runtime audit acceptance NOT RUN |
| 13 | FR-12 | Fault injection before commitment and after write-before-ack persist, child process exit/recovery | Kill/power-loss production durability NOT RUN |
| 14 | FR-12 | Missing receipt retains unknown despite matching task content | Real receipt support NOT RUN |
| 15 | FR-12 | Fake correlation key bound to operation digest; recovery reads without reapply | Backend idempotency NOT RUN |
| 16 | FR-13 | Planner malformed, review failure/conflict, verifier conflict; latest result survives late output/failure | Real agent failure NOT RUN |
| 17 | FR-18 | Cancel/expiry between actions stops following writes; partial output | Remote cancellation NOT RUN |
| 18 | FR-10/11/12 | SQLite triggers reject state/audit commit; no write before commitment; ack failure recovered | Storage fault semantics beyond local SQLite NOT RUN |
| 19 | FR-14 | CLI cross-process E2E; setup/user-guide smoke from clean local checkout in evidence | Remote install/other OS NOT RUN |
| 20 | FR-15 | No plugin/dependencies added; native modules only | No new integration claimed |
| 21 | FR-17 | Scope/task revision protected, no delete operation accepted | Real scoping NOT RUN |
| 22 | FR-02/04/19 | Prompt injection remains literal data; no approval/tool execution from text | Adversarial LLM integration NOT RUN |
| 23 | FR-08/10/12/18 | Commitment/cancel boundary, live owner blocks recovery; dead no-commit owner released with approval invalidated | Distributed fencing NOT RUN |
| 24 | FR-02/07/09 | V1 rejects multiple update to target and dependsOn fields | Parallel/dependency support absent |

V1 runs sequentially; no parallel merge tests apply. Real adapters are disabled rather than replaced by an unverified API. Source tests, runtime process probes local, install smoke and user acceptance are separate levels.

Test-first evidence: module absence at initial RED per component; targeted regression RED→GREEN for needs_input revision, narrow source grants, stale verifier success/failure, read snapshot consistency, SQLite permission bypass and no-commit recovery. Exact test stdout is recorded in the session, summary in local-build.

No claim of exactly-once Agent Teams writes, OS sandbox, DSH approval equivalence or real multi-agent acceptance follows from this suite.
