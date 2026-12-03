import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { hostname } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { digest } from '../src/model.mjs';
import { NotAppliedError, DisabledAgentTeams } from '../src/adapters.mjs';
import { Harness } from '../src/harness.mjs';
import { task, create, fixture } from './helpers.mjs';

// A deterministic boundary double, not a real LLM or Agent Teams runtime.
const runtime = {
  kind: 'demo-process-v1',
  async invoke(phase, context) {
    const output = phase === 'plan' ? { operations: context.operations ?? [create()], missing: [] }
      : phase === 'review' ? { verdict: 'pass', contentDigest: digest(context.content), findings: [] }
      : { evidenceDigest: digest(context.evidence), results: context.evidence.map(e => ({ id: e.id, status: !e.receipt ? (e.dispatchStatus === 'failed' ? 'failed' : 'unknown') : e.error || !e.actual ? 'unverified' : e.actual.revision === e.receipt.revision && digest(e.actual.payload) === digest(e.expected) ? 'verified' : 'mismatch' })) };
    return { identity: { role: phase === 'plan' ? 'planner' : 'assurance', phase, pid: 123, runtime: 'test-double' }, output };
  }
};
function setup(t, options = {}) {
  const f = fixture(t);
  const h = new Harness({ ...f, runtime, ...options });
  return { ...f, h };
}
const plan = h => h.plan({ request: 'Implement login', scope: 'team', operations: [create()] });
function approve(h, run, extras = {}) {
  return h.decide(run.id, { decision: 'approve', revision: run.proposal.revision, digest: run.proposal.digest, ...extras });
}

test('no approval means no dispatch, even when reviewer passed', async t => {
  const { h, backend } = setup(t);
  const run = await plan(h);
  assert.equal(run.state, 'awaiting_approval');
  await assert.rejects(h.execute(run.id), /approval/i);
  assert.equal(backend.list('team').length, 0);
});
test('approved proposal executes once, reads back and traces each role', async t => {
  const { h, store, backend } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const done = await h.execute(run.id);
  assert.equal(done.state, 'completed');
  assert.equal(done.actions[0].status, 'verified');
  assert.equal(backend.list('team').length, 1);
  assert.deepEqual(done.artifacts.map(a => a.phase), ['plan', 'review', 'verify']);
  assert.ok(store.events(run.id).some(e => e.type === 'action.committed'));
  assert.ok(store.events(run.id).some(e => e.actor.startsWith('local-os:')));
  await assert.rejects(h.execute(run.id));
  assert.equal(backend.list('team').length, 1);
});
test('stale, forged and wrong-scope approval cannot enter the local authority route', async t => {
  const { h, backend } = setup(t);
  const run = await plan(h);
  for (const extras of [{ digest: 'forged' }, { revision: 0 }, { actor: 'agent' }, { scope: 'other' }, { approved: true }]) {
    assert.throws(() => approve(h, run, extras));
  }
  await assert.rejects(h.execute(run.id));
  assert.equal(backend.list('team').length, 0);
});
test('revision invalidates prior decision and stale response', async t => {
  const { h } = setup(t);
  const old = await plan(h);
  approve(h, old);
  const revised = await h.revise(old.id, { request: 'New requirement', operations: [create('b', 'New')] });
  assert.equal(revised.proposal.revision, 2);
  assert.equal(revised.approval, null);
  assert.throws(() => approve(h, old));
  await assert.rejects(h.execute(old.id));
});
test('expired approval cannot dispatch', async t => {
  let now = 1000;
  const { h, backend } = setup(t, { clock: () => now });
  const run = await plan(h);
  approve(h, run, { expiresIn: 1 });
  now = 2000;
  const stopped = await h.execute(run.id);
  assert.equal(stopped.state, 'expired');
  assert.equal(backend.list('team').length, 0);
});
test('reject and cancel revoke permission without mutation', async t => {
  const { h, backend } = setup(t);
  const rejected = await plan(h);
  h.decide(rejected.id, { decision: 'reject', revision: 1, digest: rejected.proposal.digest });
  await assert.rejects(h.execute(rejected.id));
  const cancelled = await plan(h);
  approve(h, cancelled);
  h.cancel(cancelled.id);
  await assert.rejects(h.execute(cancelled.id));
  assert.equal(backend.list('team').length, 0);
});
test('malicious planner output cannot grant approval or invent payload fields', async t => {
  const bad = { ...runtime, invoke: async () => ({ identity: { role: 'planner' }, output: { operations: [{ ...create(), payload: { ...task(), priority: 1 } }], missing: [], approval: true } }) };
  const { h, backend } = setup(t, { runtime: bad });
  const run = await plan(h);
  assert.equal(run.state, 'blocked');
  assert.equal(run.proposal, null);
  assert.equal(backend.list('team').length, 0);
});
test('agent failure, reviewer block and stale review digest all block freeze', async t => {
  for (const result of [new Error('agent failed'), { verdict: 'block', findings: ['conflict'] }, { verdict: 'pass', contentDigest: 'stale', findings: [] }]) {
    const custom = { ...runtime, async invoke(phase, input) {
      if (phase !== 'review') return runtime.invoke(phase, input);
      if (result instanceof Error) throw result;
      return { identity: { role: 'assurance' }, output: result };
    } };
    const { h, backend } = setup(t, { runtime: custom });
    const run = await plan(h);
    assert.equal(run.state, 'blocked');
    assert.equal(backend.list('team').length, 0);
  }
});
test('changed task revision after approval never overwrites newer data', async t => {
  const { h, backend } = setup(t);
  const r = backend.apply('team', create(), 'seed');
  const update = { id: 'u', kind: 'update', taskId: r.taskId, expectedRevision: 1, payload: task('Approved') };
  const run = await h.plan({ request: 'Update', scope: 'team', operations: [update] });
  approve(h, run);
  backend.apply('team', { ...update, payload: task('Someone else') }, 'external');
  const stopped = await h.execute(run.id);
  assert.equal(stopped.state, 'stale');
  assert.equal(backend.get('team', r.taskId).payload.title, 'Someone else');
});
test('cancellation after commitment stops remaining operations and verifies in-flight write', async t => {
  const { h, backend } = setup(t);
  const run = await h.plan({ request: 'Two tasks', scope: 'team', operations: [create('a'), create('b')] });
  approve(h, run);
  const apply = backend.apply.bind(backend);
  backend.apply = (...args) => { h.cancel(run.id); return apply(...args); };
  const result = await h.execute(run.id);
  assert.equal(backend.list('team').length, 1);
  assert.equal(result.state, 'partial');
  assert.equal(result.actions[0].status, 'verified');
  assert.equal(result.cancelled, true);
});
test('timeout after commit remains unknown; recovery uses receipt without another write', async t => {
  const { h, backend } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const apply = backend.apply.bind(backend);
  backend.apply = (...args) => { apply(...args); throw new Error('transport timeout'); };
  const unknown = await h.execute(run.id);
  assert.equal(unknown.state, 'unknown');
  assert.equal(backend.list('team').length, 1);
  const recovered = await h.recover(run.id);
  assert.equal(recovered.state, 'completed');
  assert.equal(backend.list('team').length, 1);
});
test('missing correlation stays unknown even if matching task content exists', async t => {
  const { h, backend } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const apply = backend.apply.bind(backend);
  backend.apply = (...args) => { apply(...args); throw new Error('timeout'); };
  await h.execute(run.id);
  backend.findReceipt = () => null;
  assert.equal((await h.recover(run.id)).state, 'unknown');
  assert.equal(backend.list('team').length, 1);
});
test('read-back mismatch prevents completed even when verifier says verified', async t => {
  const liar = { ...runtime, async invoke(phase, input) {
    if (phase !== 'verify') return runtime.invoke(phase, input);
    return { identity: { role: 'assurance' }, output: { evidenceDigest: digest(input.evidence), results: input.evidence.map(e => ({ id: e.id, status: 'verified' })) } };
  } };
  const { h, backend } = setup(t, { runtime: liar });
  const run = await plan(h);
  approve(h, run);
  const get = backend.get.bind(backend);
  backend.get = (scope, id) => { const value = get(scope, id); return value ? { ...value, payload: task('Different') } : null; };
  const result = await h.execute(run.id);
  assert.equal(result.state, 'verification_failed');
  assert.equal(result.actions[0].status, 'mismatch');
});
test('partial failure stops following actions without rollback', async t => {
  const { h, backend } = setup(t);
  const run = await h.plan({ request: 'Three tasks', scope: 'team', operations: [create('a'), create('b'), create('c')] });
  approve(h, run);
  const apply = backend.apply.bind(backend);
  backend.apply = (scope, op, key) => { if (op.id === 'b') throw new NotAppliedError('Rejected'); return apply(scope, op, key); };
  const result = await h.execute(run.id);
  assert.equal(result.state, 'partial');
  assert.equal(backend.list('team').length, 1);
  assert.equal(result.actions[1].status, 'failed');
  assert.equal(result.actions[2].status, 'pending');
});
test('live old coordinator prevents recovery takeover', async t => {
  const { h, store, backend } = setup(t);
  let run = await plan(h);
  approve(h, run);
  run = store.get(run.id);
  run.state = 'executing';
  run.owner = { token: 'old', pid: process.pid, host: hostname() };
  store.save(run, run.revision, { type: 'interrupted', actor: 'test' });
  await assert.rejects(h.recover(run.id), /alive|fenc/i);
  assert.equal(backend.list('team').length, 0);
});
test('two executors cannot both acquire dispatch authority', async t => {
  const { h, backend } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const other = new Harness({ store: h.store, backend, runtime });
  const results = await Promise.allSettled([h.execute(run.id), other.execute(run.id)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal(backend.list('team').length, 1);
});
test('persistence failure at dispatch commitment prevents task write', async t => {
  const { h, path, backend } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const db = new DatabaseSync(path);
  db.exec(`CREATE TRIGGER fail_commit BEFORE INSERT ON events WHEN json_extract(NEW.data,'$.type')='action.committed' BEGIN SELECT RAISE(ABORT,'durability failure'); END;`);
  db.close();
  await assert.rejects(h.execute(run.id), /durability failure/);
  assert.equal(backend.list('team').length, 0);
});
test('disabled adapter refuses demo approval as authorization for real task writes', async t => {
  const { h, store } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const real = new Harness({ store, backend: new DisabledAgentTeams(), runtime });
  await assert.rejects(real.execute(run.id), /disabled/i);
});
test('ack audit failure survives actual coordinator exit and recovers without replay', async t => {
  const { h, path, backend, store } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const db = new DatabaseSync(path);
  db.exec(`CREATE TRIGGER fail_ack BEFORE INSERT ON events WHEN json_extract(NEW.data,'$.type')='action.acknowledged' BEGIN SELECT RAISE(ABORT,'ack persistence failed'); END;`);
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  const child = spawnSync(process.execPath, [cli, 'execute', '--mode', 'demo', '--db', path, '--run', run.id], { encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 1);
  assert.equal(store.get(run.id).actions[0].status, 'committed');
  assert.equal(backend.list('team').length, 1);
  db.exec('DROP TRIGGER fail_ack'); db.close();
  const recovered = await h.recover(run.id);
  assert.equal(recovered.state, 'completed');
  assert.equal(backend.list('team').length, 1);
});
test('verifier failure leaves write unverified and allows read-only verification retry', async t => {
  const broken = { ...runtime, async invoke(phase, input) { if (phase === 'verify') throw new Error('verifier unavailable'); return runtime.invoke(phase, input); } };
  const { h, backend, store } = setup(t, { runtime: broken });
  const run = await plan(h);
  approve(h, run);
  assert.equal((await h.execute(run.id)).state, 'unverified');
  const working = new Harness({ store, backend, runtime });
  assert.equal((await working.verify(run.id)).state, 'completed');
  assert.equal(backend.list('team').length, 1);
});
test('approval expiry between operations yields partial and stops next write', async t => {
  let now = 1000;
  const { h, backend } = setup(t, { clock: () => now });
  const run = await h.plan({ request: 'Two', scope: 'team', operations: [create('a'), create('b')] });
  approve(h, run, { expiresIn: 1 });
  const apply = backend.apply.bind(backend);
  backend.apply = (...args) => { const receipt = apply(...args); now = 2000; return receipt; };
  const result = await h.execute(run.id);
  assert.equal(result.state, 'partial');
  assert.equal(result.approval, null);
  assert.equal(backend.list('team').length, 1);
});
test('missing information can be supplied by revising without inheriting approval', async t => {
  const missingRuntime = { ...runtime, async invoke(phase, input) {
    if (phase === 'plan' && input.request === 'Ambiguous') return { identity: { role: 'planner' }, output: { operations: [], missing: ['Which task?'] } };
    return runtime.invoke(phase, input);
  } };
  const { h } = setup(t, { runtime: missingRuntime });
  const incomplete = await h.plan({ request: 'Ambiguous', scope: 'team' });
  assert.equal(incomplete.state, 'needs_input');
  const revised = await h.revise(incomplete.id, { request: 'Clarified', operations: [create()] });
  assert.equal(revised.state, 'awaiting_approval');
  assert.equal(revised.approval, null);
});
test('late verifier cannot overwrite a newer mismatch with older read-back evidence', async t => {
  let resume, reached;
  const gate = new Promise(resolve => { resume = resolve; });
  const atVerify = new Promise(resolve => { reached = resolve; });
  const slow = { ...runtime, async invoke(phase, context) {
    if (phase === 'verify') { reached(); await gate; }
    return runtime.invoke(phase, context);
  } };
  const { h, backend, store } = setup(t, { runtime: slow });
  const run = await plan(h);
  approve(h, run);
  const first = h.execute(run.id);
  await atVerify;
  const current = backend.list('team')[0];
  backend.apply('team', { id: 'external', kind: 'update', taskId: current.id, expectedRevision: 1, payload: task('Changed externally') }, 'external-change');
  const latest = new Harness({ store, backend, runtime });
  assert.equal((await latest.verify(run.id)).state, 'verification_failed');
  resume();
  await assert.rejects(first, /stale/i);
  assert.equal(store.get(run.id).state, 'verification_failed');
});
test('a late failing verifier cannot replace a newer verification with stale evidence', async t => {
  let resume, reached;
  const gate = new Promise(resolve => { resume = resolve; });
  const atVerify = new Promise(resolve => { reached = resolve; });
  const slowFailure = { ...runtime, async invoke(phase, context) {
    if (phase === 'verify') { reached(); await gate; throw new Error('late verifier failure'); }
    return runtime.invoke(phase, context);
  } };
  const { h, backend, store } = setup(t, { runtime: slowFailure });
  const run = await plan(h);
  approve(h, run);
  const first = h.execute(run.id);
  await atVerify;
  const current = backend.list('team')[0];
  backend.apply('team', { id: 'external', kind: 'update', taskId: current.id, expectedRevision: 1, payload: task('Newer data') }, 'newer-write');
  const latest = new Harness({ store, backend, runtime });
  assert.equal((await latest.verify(run.id)).state, 'verification_failed');
  const latestEvidence = store.get(run.id).actions[0].verification.actual.payload.title;
  resume();
  await assert.rejects(first, /stale/i);
  assert.equal(store.get(run.id).actions[0].verification.actual.payload.title, latestEvidence);
});
test('recovery releases dead coordinator with no commitment and requires new approval', async t => {
  const { h, store, backend, path } = setup(t);
  const run = await plan(h);
  approve(h, run);
  const db = new DatabaseSync(path);
  db.exec(`CREATE TRIGGER fail_intent BEFORE INSERT ON events WHEN json_extract(NEW.data,'$.type')='action.committed' BEGIN SELECT RAISE(ABORT,'intent failed'); END;`);
  const child = spawnSync(process.execPath, [fileURLToPath(new URL('../src/cli.mjs', import.meta.url)), 'execute', '--mode', 'demo', '--db', path, '--run', run.id], { encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 1);
  assert.equal(backend.list('team').length, 0);
  db.exec('DROP TRIGGER fail_intent'); db.close();
  const recovered = await h.recover(run.id);
  assert.equal(recovered.owner, null);
  assert.equal(recovered.state, 'blocked');
  assert.equal(recovered.approval, null);
  assert.equal((await h.revise(run.id, { request: 'Retry as a new revision', operations: [create()] })).state, 'awaiting_approval');
  assert.equal(store.get(run.id).proposal.revision, 2);
});
