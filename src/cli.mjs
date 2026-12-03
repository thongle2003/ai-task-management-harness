#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { Store } from './store.mjs';
import { DemoTasks } from './adapters.mjs';
import { DemoProcessRuntime } from './runtime.mjs';
import { Harness } from './harness.mjs';
import { DEMO_SCHEMA, TEAM_SCHEMA, identifier, requireThat } from './model.mjs';

let store, backend;
const print = value => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
try {
  const options = Object.fromEntries(['mode', 'db', 'scope', 'request', 'operations', 'run', 'revision', 'digest', 'expires-in'].map(k => [k, { type: 'string' }]));
  const { values: args, positionals } = parseArgs({ options, allowPositionals: true, strict: true });
  requireThat(positionals.length === 1, 'Usage: node src/cli.mjs <doctor|plan|revise|show|runs|approve|reject|cancel|execute|verify|recover|audit|tasks> --mode demo [options]');
  const command = positionals[0];
  requireThat(['doctor', 'plan', 'revise', 'show', 'runs', 'approve', 'reject', 'cancel', 'execute', 'verify', 'recover', 'audit', 'tasks'].includes(command), 'Unknown command');
  requireThat(args.mode === undefined || ['demo', 'real'].includes(args.mode), 'Invalid mode');
  if (args.mode !== 'demo') {
    print({ ready: false, mode: 'real-disabled', reason: 'Agent Teams task/schema, real approval authority and agent runtime are not verified. Explicit --mode demo is required for the local simulation.' });
    process.exitCode = 2;
  } else {
    const runtime = new DemoProcessRuntime();
    const path = resolve(args.db ?? '.harness/state.sqlite');
    store = new Store(path); backend = new DemoTasks(path);
    const harness = new Harness({ store, backend, runtime });
    const runId = () => identifier(args.run);
    const number = (value, name) => { requireThat(typeof value === 'string' && /^\d+$/.test(value) && Number.isSafeInteger(Number(value)), `Invalid ${name}`); return Number(value); };
    const request = () => {
      let operations;
      if (args.operations) {
        requireThat(statSync(args.operations).size <= 100_000, 'Operations file too large');
        operations = JSON.parse(readFileSync(args.operations, 'utf8'));
      }
      return { request: args.request, ...(operations === undefined ? {} : { operations }) };
    };
    let result;
    switch (command) {
      case 'doctor': {
        const probe = await runtime.invoke('plan', { request: 'Readiness probe', schema: DEMO_SCHEMA });
        result = { ready: true, mode: 'demo', node: process.versions.node, sqlite: 'built-in, FULL synchronous', workerProbe: probe.identity, schema: DEMO_SCHEMA, supportedSchemas: [DEMO_SCHEMA, TEAM_SCHEMA], realAdapters: 'disabled', database: path };
        break;
      }
      case 'plan': result = await harness.plan({ ...request(), scope: args.scope }); break;
      case 'revise': result = await harness.revise(runId(), request()); break;
      case 'show': result = store.get(runId()); break;
      case 'runs': result = store.list().map(({ id, scope, state, revision, proposal }) => ({ id, scope, state, stateRevision: revision, proposalRevision: proposal?.revision ?? null, digest: proposal?.digest ?? null })); break;
      case 'audit': result = store.events(runId()); break;
      case 'tasks': result = backend.list(identifier(args.scope)); break;
      case 'approve': case 'reject':
        result = harness.decide(runId(), { decision: command === 'approve' ? 'approve' : 'reject', revision: number(args.revision, 'proposal revision'), digest: args.digest, ...(args['expires-in'] ? { expiresIn: number(args['expires-in'], 'expiry') } : {}) });
        break;
      case 'cancel': result = harness.cancel(runId()); break;
      case 'execute': result = await harness.execute(runId()); break;
      case 'verify': result = await harness.verify(runId()); break;
      case 'recover': result = await harness.recover(runId()); break;
    }
    print(result);
    if (result?.state && ['blocked', 'unknown', 'stale', 'expired', 'failed', 'partial', 'unverified', 'verification_failed', 'needs_input'].includes(result.state)) process.exitCode = 1;
  }
} catch (error) {
  print({ error: String(error.message).slice(0, 1000), success: false });
  process.exitCode = 1;
} finally { backend?.close(); store?.close(); }
