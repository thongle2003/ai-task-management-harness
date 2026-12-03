# Local build evidence

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local verification; real integrations NOT RUN

Historical baseline: this report describes commit e142395 and the earlier 42-test dependency-free local build. Current DeepSeek integration adds a pinned YAML parser and transport tests; see [deepseek-integration.md](deepseek-integration.md) for current verification. Baseline claims below apply to that earlier source only.

## Authorization and scope

User explicitly allowed source/test builds in Codex without DSH build protocol, fake adapters for tests, and required unverified real adapters stay disabled. Real task mutations still require valid approval. All writes in this verification are fake task data in temporary/local SQLite.

## Environment

Windows / PowerShell, Node 26.13.0, builtin SQLite 3.54.0. No third-party dependencies or package install. Network unavailable for official web docs in this session (documentation tool returned service error); Node flags were verified by local --help and runtime probes.

## Tests

Source suite command: npm.cmd test. Initial phases reached GREEN at 8 core tests, 26 core/coordinator tests, then 37 process/CLI tests. Final regression suite: **42 tests passed, 0 failed, 0 skipped**, exit code 0. Repeated on clean local clone at commit e1423956f78f295ecb9bf9ac4b58f157439b2e80 with the same result. No source changes followed that run; subsequent edits update evidence/docs only.

Fault probes use real SQLite transactions/triggers and child process exit. Permission probes spawn with the same worker launch policy. Test doubles inject deterministic agent/backend failures; no external LLM/Agent Teams calls.

## Independent review and corrections

Reviewer inspected pinned implementation bf4dffa read-only. Three Important findings and one recovery gap were reproduced with failing regression tests:
- Stale verifier success or failure could overwrite newer evidence → bind invocation/result to state revision and reject stale finalization.
- State/audit read inconsistency under concurrent save → one SQLite read snapshot and one event-list validation.
- Builtin SQLite bypassed Node fs grants → disable SQLite in worker launch policy; regression confirms module unavailable and no DB mutation.
- Dead coordinator with no committed action could not recover → release owner, invalidate approval and block until revise/reapprove.

Review set aside same-user hostile processes/arbitrary plugin sandboxing and real integration; these remain explicit non-goals/limitations. Post-commit cancel completion, conservative live-owner block and missing-receipt unknown behavior match contract. No real approval or runtime acceptance was inferred.

## Installation/workflow verification

Executed git clone --no-hardlinks --branch build/local-harness from the local repository into a new work/clean-install checkout, without copying untracked files or an existing database. Ran node --version, npm.cmd test and the documented CLI with a fresh default database; no package install.

| Command/workflow | Observed result |
|---|---|
| doctor --mode demo | ready=true, real worker PID; exit 0 |
| doctor (default) | real-disabled; exit 2 |
| plan/show request separated by semicolon | awaiting_approval, two operations |
| execute before approval | refused, exit 1 |
| approve exact revision/digest then execute | completed; two tasks read back |
| plan from update.json, approve, execute | completed; scoped target revision advanced |
| revise before dispatch | proposal revision 2, old approval absent |
| reject / cancel on separate runs | rejected / cancelled |
| plan --operations examples/operations.json | awaiting_approval |
| runs / audit | five runs, 17 original-run audit events at inspection |
| verify original run after another run updated its task | verification_failed, exit 1, expected/actual retained |

Clean-checkout test also includes subprocess CLI E2E, fault injection/recovery, worker denial and concurrent-verifier regressions. This was a clean **local** clone; fresh remote authentication, installation on another machine/OS, and interactive user acceptance were not exercised. Guide text uses the actual CLI entrypoint/options and matches these steps.

## Not verified

Agent Teams schema/CRUD/CAS, DSH run/approval route, LLM/Agent Teams runtime enforcement, remote user authentication, distributed failover, OS sandbox or power-loss testing. The original DSH fsync failure was not reproduced or fixed.
