# DeepSeek integration execution record

Goal: run the existing harness from installed DeepSeek Harness using a supported capability, retaining task approval and truthful runtime evidence.

Baseline: commit 567c820, dedicated checkout on integrate/deepseek-mcp. User authorized running/testing and configuring use for DeepSeek; no GitHub settings/permissions change requested. Original task-write approval gate retained.

1. Discovery complete: installed DSH 0.2.2-rc.5 launcher/SDK/MCP/preset confirmed; official source inspected read-only. Native Team tools exist in source but were not inferred to be an external SDK task API.
2. MCP adapter complete: strict fixed scope/db/demo mode, eight tools, no approve/admin route; delegated execution to existing harness. Tests written first; unapproved/scope/approved-temp-backend cases passed. Split UTF-8 and malformed JSON-RPC regressions RED→GREEN.
3. Dedicated preset complete: only MCP client, no shell/fs/admin plugins; installer backup/idempotence/conflict tests and missing-output-directory regression passed. Desktop config added, exact install-time prefix retained, restart deferred to user after saving sessions.
4. Runtime probes complete: SDK model called tasks+plan; scoped Web preset model did the same and negative execute returned approval-required with task list empty. No live approval synthesized.
5. Docs/evidence/review complete: guide and sanitized summary written; independent review's invalid-YAML finding reproduced/fixed, reformatting/idempotence handled through parsed entry identity. Full suite 56/56 on worktree and clean local checkout; npm ci, preset generator and doctor succeeded. GitHub publication follows this evidence commit.

Implementation choices: MCP reuses existing DSH client rather than creating a plugin; dedicated preset protects local approval from agent shell access. Real Agent Teams backend/approval and internal LLM multi-agent orchestration remain disabled/unverified. Desktop app not forcibly restarted; Web preview uses the same installed runtime and preset definition.
