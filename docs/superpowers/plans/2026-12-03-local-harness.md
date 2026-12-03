# Local task harness implementation plan

**Goal:** Build a runnable local harness and test its controls using an explicitly fake task backend. Real Agent Teams and its approval/runtime adapters remain disabled.

**Architecture:** SQLite stores run state and append-only audit atomically. A coordinator alone changes state and dispatches approved operations. Separate permission-restricted Node processes simulate Planner and Assurance; they receive bounded JSON and return data, with no backend credentials or mutation route.

**Tech stack:** Node.js 26+, built-in SQLite, child_process and node:test; no third-party packages. Verified development runtime: Node 26.13.0 / SQLite 3.54.0 on Windows.

**Spec:** ../../contract.md and ../../architecture.md, amended by the user's explicit permission to build/test in Codex without DSH build protocol. This amendment does not authorize real task writes or establish a real multi-agent integration.

## Constraints and implementation calls

- Reuse the current dedicated checkout; work on `build/local-harness` and publish verified source to the existing repo.
- Demo schema is independent of unknown Agent Teams schema: title/description/status, scoped task ID and integer revision.
- Default backend is disabled. Demo requires explicit selection. No network-capable real adapter is provided.
- Local OS operator is the demo approval authority; an agent response cannot create approval. Same-user hostile processes or database tampering are outside this local trust boundary.
- No automatic takeover while an old coordinator is alive or cannot be proven stopped. Unknown actions reconcile using backend receipts only; never retry a task mutation.
- V1 operations are independent; at most one update per task, no cross-operation references or dynamic payload substitutions.
- Node permissions limit shipped demo workers; they are not an OS sandbox or proof that arbitrary hostile plugins are safe.

## Task 1 — durable core and demo backend

Files: `src/model.mjs`, `src/store.mjs`, `src/adapters.mjs`, `test/core.test.mjs`, `package.json`, `.gitignore`.

Interfaces: `validateOperations(operations)`, `digest(value)`, `Store.create/get/save/events/list`, `DemoTasks.list/get/apply/findReceipt`, `DisabledAgentTeams`.

- [ ] Write tests for strict schema, duplicate/dependent update rejection, CAS state/audit atomicity, backend scope/CAS and correlation receipts.
- [ ] Run `node --test test/core.test.mjs`; observe missing behavior (RED).
- [ ] Implement SQLite transactions with FULL synchronous mode, run CAS and chained audit; demo writes have unique operation keys and receipts.
- [ ] Run the core tests (GREEN), inspect output and commit.

Example independent expectation: an update with expectedRevision 1 after revision has become 2 throws `NOT_APPLIED` and leaves the stored title unchanged.

## Task 2 — coordinator, approval and recovery

Files: `src/harness.mjs`, `test/harness.test.mjs`.

Interfaces: `Harness.plan/revise/decide/cancel/execute/verify/recover`; dependencies are Store, backend and data-only `runtime.invoke(phase, context)`.

- [ ] Write tests for approved success, no approval, forged/stale/expired/revoked decisions, review errors/conflicts, schema changes, partial writes, cancellation, uncertainty, read-back mismatch, fencing and persistence failure.
- [ ] Run `node --test test/harness.test.mjs` (RED).
- [ ] Implement bounded phase artifacts, frozen proposal binding, local human decision route, dispatch commitment and conservative reconciliation. Gate every dispatch; only the coordinator obtains backend write capability.
- [ ] Run all tests (GREEN), inspect output and commit.

Concrete checks: missing approval produces zero stored tasks; timeout after a real fake-backend commit gives unknown, then recovery proves exactly one task via its receipt; stale task revision prevents overwrite.

## Task 3 — worker runtime, CLI and verified guides

Files: `src/runtime.mjs`, `src/worker.mjs`, `src/cli.mjs`, `test/runtime.test.mjs`, `test/cli.test.mjs`, README and docs.

Interfaces: `DemoProcessRuntime.invoke(phase, context)` returns runtime-stamped identity and output; CLI invokes Harness and never trusts an approval inside worker output.

- [ ] Write process tests for identity, narrow contexts, filesystem/network/subprocess denial, malformed/oversized data and CLI end-to-end approval.
- [ ] Run those tests (RED); implement static demo workers with `--permission`, read permission limited to source, stripped environment, bounded output and timeout.
- [ ] Provide `doctor`, `plan`, `show`, `runs`, `approve`, `reject`, `cancel`, `execute`, `verify`, `recover`, `audit`, `tasks` commands. All real adapter calls fail closed.
- [ ] Run all tests, follow setup/user guide in a clean checkout using demo only, and record exact evidence.
- [ ] Obtain an independent code review, fix material findings with regression tests, verify, commit and push. Do not claim Agent Teams runtime acceptance.

## Progress

Task 1 complete: core RED then GREEN 8/8. Task 2 complete: coordinator and recovery tests pass. Task 3 complete: process/CLI tests, documentation and clean-local-clone smoke executed. Final full suite 42/42, 0 skipped/failed. Independent review findings fixed with RED→GREEN regressions for stale verifier success/failure, snapshot state/audit read, SQLite worker bypass and no-commit recovery. No pending minor findings; real adapters remain disabled.

Implementation calls: current checkout reused on a feature branch, no redundant worktree; deterministic demo processes used without claiming LLM/Agent Teams support. Four review findings fixed; post-commit cancellation completion, conservative live-owner blocking and missing-receipt unknown match contract. Same-user tampering, arbitrary plugin sandboxing and real integration remain out of local scope and are explicit limitations in the guides.

Review focus: approval/cancel race at dispatch, old coordinator fencing, state/audit failure after backend write, false verification after uncertain updates, role context/permission leakage and overclaims in docs.
