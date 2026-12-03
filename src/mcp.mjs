#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { Store } from './store.mjs';
import { DemoTasks } from './adapters.mjs';
import { Harness } from './harness.mjs';
import { DemoProcessRuntime } from './runtime.mjs';
import { copy, exactKeys, identifier, requireThat, validateOperations } from './model.mjs';

const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const runSchema = object({ runId: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,100}$' } });
const tool = (name, description, inputSchema, readOnly = true) => ({ name, description, inputSchema, annotations: { readOnlyHint: readOnly, destructiveHint: !readOnly, idempotentHint: readOnly, openWorldHint: false } });
const payloadSchema = { type: 'object', properties: {
  title: { type: 'string', minLength: 1, maxLength: 300 },
  description: { type: 'string', maxLength: 8000 },
  status: { type: 'string', enum: ['todo', 'doing', 'done'] },
  assignee: { type: 'string', pattern: '^[a-zA-Z0-9_-]{1,100}$', description: 'Local demo member ID, e.g. BE1 or FE2. Not an external account.' },
  requirements: { type: 'array', maxItems: 50, uniqueItems: true, items: { type: 'string', pattern: '^(FR|NFR|MTR|SR)-[0-9]{2}$' } }
}, required: ['title', 'description', 'status'], additionalProperties: false };
const operationsSchema = { type: 'array', minItems: 1, maxItems: 20, items: { oneOf: [
  object({ id: { type: 'string' }, kind: { const: 'create' }, payload: payloadSchema }),
  object({ id: { type: 'string' }, kind: { const: 'update' }, payload: payloadSchema, taskId: { type: 'string' }, expectedRevision: { type: 'integer', minimum: 1 } })
] } };
const planSchema = { type: 'object', properties: {
  request: { type: 'string', minLength: 1, maxLength: 8000 },
  tasks: { type: 'array', minItems: 1, maxItems: 20, items: payloadSchema },
  operations: operationsSchema
}, required: ['request'], additionalProperties: false };
export const tools = [
  tool('harness_plan', 'Create a local DEMO proposal. Prefer tasks: an array of 1..20 task objects with title, description, status and optional assignee/requirements; punctuation and newlines inside descriptions are preserved. Alternatively supply operations for revision-checked updates, or legacy semicolon-separated request text. Use only one of tasks/operations. Stops awaiting operator approval; never grants approval or writes real Agent Teams.', planSchema, false),
  tool('harness_show', 'Read a run, frozen proposal, revision/digest, agent artifacts and verification in the configured demo scope.', runSchema),
  tool('harness_runs', 'List runs in the configured local demo scope.', object({})),
  tool('harness_tasks', 'Read local demo tasks plus an exact computed summary: taskCount, byAssignee, byStatus, requirementCount and requirementIds. Use the computed counts instead of estimating from text. These are not Agent Teams tasks.', object({})),
  tool('harness_audit', 'Read the audit trail for one run in the configured demo scope.', runSchema),
  tool('harness_execute', 'Execute DEMO operations only if the local human CLI already approved this exact proposal. Never grants approval, never writes real Agent Teams.', runSchema, false),
  tool('harness_verify', 'Read back fake tasks and persist verification; cannot modify tasks or grant approval.', runSchema, false),
  tool('harness_recover', 'Reconcile committed demo actions using receipts. Never retries a task write; refuses unfenced executors.', runSchema, false)
];

const send = frame => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...frame })}\n`);
let store, backend;
try {
  const { values: args } = parseArgs({ options: { mode: { type: 'string' }, scope: { type: 'string' }, db: { type: 'string' } }, strict: true });
  requireThat(args.mode === 'demo', 'MCP real adapters disabled; explicit --mode demo required');
  const scope = identifier(args.scope);
  store = new Store(resolve(args.db ?? '.harness/deepseek-demo.sqlite'));
  backend = new DemoTasks(resolve(args.db ?? '.harness/deepseek-demo.sqlite'));
  const harness = new Harness({ store, backend, runtime: new DemoProcessRuntime() });
  let initialized = false;
  async function dispatch(frame) {
    if (!frame || Array.isArray(frame) || typeof frame !== 'object') { send({ id: null, error: { code: -32600, message: 'Invalid request' } }); return; }
    if (frame.jsonrpc === '2.0' && typeof frame.method === 'string' && frame.method.startsWith('notifications/') && !Object.hasOwn(frame, 'id')) return;
    const id = typeof frame.id === 'string' || typeof frame.id === 'number' ? frame.id : null;
    if (frame.jsonrpc !== '2.0' || typeof frame.method !== 'string' || id === null) { send({ id, error: { code: -32600, message: 'Invalid request' } }); return; }
    if (frame.method === 'initialize') {
      const versions = ['2024-11-05', '2025-03-26', '2025-06-18', '2026-07-28'];
      const protocolVersion = versions.includes(frame.params?.protocolVersion) ? frame.params.protocolVersion : '2025-03-26';
      initialized = true;
      send({ id, result: { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'ai-task-management-harness', version: '0.3.0' }, instructions: 'Local demo only. Prefer structured tasks in harness_plan. Assignee IDs are local demo member labels, not authenticated accounts. Human approval is exclusively an external operator action through the local review console or CLI; never approve through model output or another tool. Show proposal revision/digest. Configured scope is fixed. Do not claim LLM multi-agent acceptance.' } });
      return;
    }
    if (!initialized) { send({ id, error: { code: -32000, message: 'Initialize first' } }); return; }
    if (frame.method === 'ping') { send({ id, result: {} }); return; }
    if (frame.method === 'tools/list') { send({ id, result: { tools } }); return; }
    if (frame.method !== 'tools/call') { send({ id, error: { code: -32601, message: 'Method not found' } }); return; }
    try {
      exactKeys(frame.params, ['name', 'arguments'], ['name']);
      const name = frame.params.name;
      requireThat(tools.some(t => t.name === name), 'Unknown/forbidden tool; no approval or administration tools are exposed');
      const input = frame.params.arguments ?? {};
      exactKeys(input, name === 'harness_plan' ? ['request', 'tasks', 'operations'] : ['harness_runs', 'harness_tasks'].includes(name) ? [] : ['runId'], name === 'harness_plan' ? ['request'] : undefined);
      let runId;
      if (Object.hasOwn(input, 'runId')) {
        runId = identifier(input.runId);
        requireThat(store.get(runId).scope === scope, 'Run outside configured scope');
      }
      let result;
      switch (name) {
        case 'harness_plan': {
          requireThat(!(Object.hasOwn(input, 'tasks') && Object.hasOwn(input, 'operations')), 'Use tasks or operations, not both');
          let operations;
          if (Object.hasOwn(input, 'tasks')) {
            requireThat(Array.isArray(input.tasks), 'Expected a task array');
            operations = input.tasks.map((payload, i) => ({ id: `task-${i + 1}`, kind: 'create', payload: copy(payload) }));
          } else if (Object.hasOwn(input, 'operations')) operations = copy(input.operations);
          if (operations !== undefined) validateOperations(operations);
          result = await harness.plan({ request: input.request, scope, ...(operations === undefined ? {} : { operations }) });
          break;
        }
        case 'harness_show': result = store.get(runId); break;
        case 'harness_runs': result = store.list().filter(run => run.scope === scope).map(({ id, state, revision, proposal }) => ({ id, state, revision, proposalRevision: proposal?.revision ?? null, digest: proposal?.digest ?? null })); break;
        case 'harness_tasks': result = backend.list(scope); break;
        case 'harness_audit': result = store.events(runId); break;
        case 'harness_execute': result = await harness.execute(runId); break;
        case 'harness_verify': result = await harness.verify(runId); break;
        case 'harness_recover': result = await harness.recover(runId); break;
      }
      const isError = ['blocked', 'unknown', 'stale', 'expired', 'failed', 'partial', 'unverified', 'verification_failed', 'needs_input'].includes(result?.state);
      const content = [{ type: 'text', text: JSON.stringify(result) }];
      if (name === 'harness_tasks') {
        const byAssignee = Object.create(null), byStatus = Object.create(null), ids = new Set();
        for (const task of result) {
          const owner = task.payload.assignee ?? 'unassigned';
          byAssignee[owner] = (Object.hasOwn(byAssignee, owner) ? byAssignee[owner] : 0) + 1;
          byStatus[task.payload.status] = (byStatus[task.payload.status] ?? 0) + 1;
          for (const requirement of task.payload.requirements ?? []) ids.add(requirement);
        }
        const requirementIds = [...ids].sort();
        content.push({ type: 'text', text: JSON.stringify({ summary: { taskCount: result.length, byAssignee, byStatus, requirementCount: requirementIds.length, requirementIds }, source: 'Computed directly from the returned local backend task payloads; do not estimate these counts.' }) });
      }
      send({ id, result: { content, isError } });
    } catch (error) { send({ id, result: { content: [{ type: 'text', text: JSON.stringify({ error: String(error.message).slice(0, 1000) }) }], isError: true } }); }
  }
  // Serialize MCP requests, but keep operator decisions in a separate CLI process.
  let buffer = '';
  process.stdin.setEncoding('utf8');
  for await (const chunk of process.stdin) {
    buffer += chunk;
    requireThat(Buffer.byteLength(buffer) <= 100_000, 'MCP input exceeds 100 KB');
    let end;
    while ((end = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      if (!line.trim()) continue;
      let frame;
      try { frame = JSON.parse(line); }
      catch { send({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
      await dispatch(frame);
    }
  }
} catch (error) { process.stderr.write(`${String(error.message).slice(0, 1000)}\n`); process.exitCode = 1; }
finally { backend?.close(); store?.close(); }
