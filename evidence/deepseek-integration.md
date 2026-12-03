# DeepSeek Harness integration evidence

Version: 0.3-integration | Owner: thongle2003 | Date: 2026-12-04 | Status: live MCP SDK and Web probes observed; real Agent Teams disabled

## Runtime identity and discovery

Installed Desktop launcher reported DSH 0.2.2-rc.5 with --version; --help, sdk --help, web --help and sdk --dump-default-config ran successfully. Launcher is bundled with the installed app and was absent from PATH. Node for local harness: 26.13.0.

Official source cloned read-only under work/, commit 841f76d3c51966375ebed9b25512ebce4ac02079, package version 0.2.3-alpha.3. Source is newer than installed runtime. Consulted [SDK protocol](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/sdk/protocol/README.md), [MCP client](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/mcp/mcp-client/README.md), [agent preset](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/preset/agent-preset/README.md), [Team tools](https://github.com/deepseek-ai/deepseek-harness/blob/841f76d3c51966375ebed9b25512ebce4ac02079/packages/team/tool-agent-team/README.md). No upstream source changed.

Actual rc.5 initialize returned serverInfo.name=deepseek-harness-sdk-runtime, version=0.0.1. Working-directory/get returned repository cwd. session/query with timeZone failed validation; removing that field succeeded. This confirms a version difference, not absence of the SDK.

## Live SDK probe

Launched installed dsh --profile sdk with a private startup overlay that loaded the existing configured model route, disabled 21 direct tool rows (including shell/fs/Team/subagent/plugin manager), and inserted MCP client. No provider secret or private overlay is committed. All SDK approval requests were rejected, questions cancelled; no grant was synthesized.

Observed:
1. Model called mcp__task_harness__harness_tasks, successful result [].
2. Model called mcp__task_harness__harness_plan with two smoke tasks.
3. Run b8c13ba1-de2f-4cf4-9f98-ab31d79eaf5b froze proposal revision 1, awaiting_approval.
4. Local CLI independently read run and confirmed task list still [].
5. DSH turn/end reason completed and session status idle; orderly SDK shutdown.

The configured route/model display was used as configured; this is evidence of DSH model execution, not independent certification of the upstream model vendor.

## Live UI / preset probe

Launched installed dsh --profile web bound 127.0.0.1:3083 with a separate Task harness preset containing only MCP client. Existing provider settings reused privately; default changed only for that test process overlay. UI displayed Task harness, Workspace Write and configured model.

Submitted a smoke request through the actual Web UI:
- Two local demo proposal operations created.
- Run 76d0cc34-51f6-4c27-8a6a-e718692643de, revision 1, awaiting_approval.
- UI response explicitly stated local demo and awaiting CLI user approval.
- A second turn asked model to call harness_execute before approval, then harness_tasks.
- UI reported approval-required tool error and empty task list [].

No CLI approve was issued for either live DSH run. Tests exercise the approved fake-backend path in isolated temporary databases; live user approval was not fabricated.

## Desktop installation

Added one dedicated Task harness preset entry to the actual Desktop cordis.patch.yml using installer. Exact install-time original content preserved as prefix and backed up before write; no credential included in the appended entry. Original profile had changed between first read and install, so validation used the install-time backup rather than earlier snapshot. No settings reset, permission widening or existing-session restart.

The running Desktop app subsequently reformatted YAML and moved the original comment markers around other settings. Repeated installer correctly refused its initial text-based check. Replaced comment ownership with YAML parsing and exact entry-id/content comparison; repeated installer against the actual reformatted profile now returns changed=false. No profile rewrite was needed for this fix.

Desktop CLI refuses --profile desktop --dump-default-config because Electron exclusively manages it. Web confirmed the same preset overlay loads and operates. Existing Desktop process has not been restarted or visually verified after reload; user can restart once saved to see the new preset.

## Automated checks and residual limits

MCP/config tests cover no approve/admin tools, unapproved execute denial, correct approved demo flow, scope isolation, strict arguments, initialization/error responses, split UTF-8, malformed JSON-RPC, backup/idempotence/conflict protection, preset composition and YAML validation.

Independent read-only review of commit 8678c1e found one Important bug: commented flow roots and YAML document-end boundaries could be appended into invalid profile syntax. Regression tests reproduced this before the fix. Installer now parses both original and candidate with pinned yaml 2.9.1, rejects unsupported input before write, and compares the exact semantic append. The DSH reformatting/idempotence issue was also reproduced and fixed with a regression. No approval bypass or other Important/Critical findings were reported.

Final full suite: **56 passed, 0 failed, 0 skipped**, npm.cmd test, exit 0. Clean local checkout at commit 216c77f12bf4e9cc67c3a3d3a391aa86bf1af0fa: npm ci --ignore-scripts --no-audit --no-fund installed the single pinned parser; full suite again 56/56; generator created a missing .harness directory/preset JSON; doctor --mode demo returned ready=true. Initial clone had been taken before the lockfile commit and was fast-forwarded to the intended revision before this successful verification. No existing node_modules or task DB were copied.

Actual Desktop installer repeated after runtime reformatting returned changed=false. CLI independently confirmed the UI smoke run remains awaiting_approval, approval=null, actions pending/pending, only plan/review artifacts; task list still []. No source changes followed clean-checkout verification; later edits are evidence only.

Not exercised: real Agent Teams create/update/read-back, native Team/subagent coordination in product, DSH task-bound human approval, Desktop reload, other DSH versions, distributed/OS sandbox. Internal Planner/Assurance remain deterministic worker processes. GitHub Settings were not changed.
