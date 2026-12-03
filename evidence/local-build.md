# Local build evidence

Version: 0.2-local | Owner: thongle2003 | Date: 2026-12-04 | Status: Local verification; real integrations NOT RUN

## Authorization and scope

User explicitly allowed source/test builds in Codex without DSH build protocol, fake adapters for tests, and required unverified real adapters stay disabled. Real task mutations still require valid approval. All writes in this verification are fake task data in temporary/local SQLite.

## Environment

Windows / PowerShell, Node 26.13.0, builtin SQLite 3.54.0. No third-party dependencies or package install. Network unavailable for official web docs in this session (documentation tool returned service error); Node flags were verified by local --help and runtime probes.

## Tests

Source suite command: npm.cmd test. Initial phases reached GREEN at 8 core tests, 26 core/coordinator tests, then 37 process/CLI tests. Final regression suite result will be recorded after the full final run below.

Fault probes use real SQLite transactions/triggers and child process exit. Permission probes spawn with the same worker launch policy. Test doubles inject deterministic agent/backend failures; no external LLM/Agent Teams calls.

## Independent review and corrections

Reviewer inspected pinned implementation bf4dffa read-only. Three Important findings and one recovery gap were reproduced with failing regression tests:
- Stale verifier success or failure could overwrite newer evidence → bind invocation/result to state revision and reject stale finalization.
- State/audit read inconsistency under concurrent save → one SQLite read snapshot and one event-list validation.
- Builtin SQLite bypassed Node fs grants → disable SQLite in worker launch policy; regression confirms module unavailable and no DB mutation.
- Dead coordinator with no committed action could not recover → release owner, invalidate approval and block until revise/reapprove.

Review set aside same-user hostile processes/arbitrary plugin sandboxing and real integration; these remain explicit non-goals/limitations. Post-commit cancel completion, conservative live-owner block and missing-receipt unknown behavior match contract. No real approval or runtime acceptance was inferred.

## Installation/workflow verification

Clean checkout commands/results and final test count will be appended after execution. A clean local clone is distinct from fresh remote auth or installation on another machine.

## Not verified

Agent Teams schema/CRUD/CAS, DSH run/approval route, LLM/Agent Teams runtime enforcement, remote user authentication, distributed failover, OS sandbox or power-loss testing. The original DSH fsync failure was not reproduced or fixed.
