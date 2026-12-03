import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Harness, Store } from '../src/harness.mjs';

const specs = [
  { title: 'Thiết kế đăng nhập', description: 'Mô tả luồng và quy tắc mật khẩu' },
  { title: 'Kiểm thử đăng nhập', description: 'Ghi lại kết quả các ca kiểm thử' }
];

function setup(t, outputs = {}, clock = () => Date.now()) {
  const store = new Store(':memory:', { clock });
  store.addProject('login');
  store.addProject('other');
  t.after(() => store.close());
  const calls = [];
  const agents = { async run({ role, input }) {
    calls.push({ role, input });
    const defaults = {
      planner: { tasks: specs },
      reviewer: { approved: true, feedback: '' },
      executor: { operationIds: input.operations?.map(row => row.id) },
      verifier: { verifiedIds: input.tasks?.map(row => row.id) }
    };
    const output = outputs[role] ? await outputs[role](input) : defaults[role];
    return { id: `execution-${calls.length}`, output };
  } };
  return { store, calls, harness: new Harness(store, agents) };
}
const plan = harness => harness.plan('login', 'Chia việc hoàn thành chức năng đăng nhập');
const decide = (harness, run, decision = 'approve') => harness.decide(
  run.id, run.proposal.revision, run.proposal.digest, decision
);

test('requires explicit project and stores no tasks before exact approval', async t => {
  const { harness, store, calls } = setup(t);
  await assert.rejects(() => harness.plan(undefined, 'Chia task'), /project/i);
  await assert.rejects(() => harness.plan('unknown', 'Chia task'), /project/i);
  const run = await plan(harness);
  assert.equal(run.state, 'awaiting_approval');
  assert.deepEqual(calls.map(call => call.role), ['planner', 'reviewer']);
  await assert.rejects(() => harness.execute(run.id), /approval/i);
  assert.throws(() => harness.decide(run.id, 1, 'wrong', 'approve'), /proposal/i);
  assert.deepEqual(store.tasks('login'), []);
});

test('a revision revokes approval and rejects the old digest', async t => {
  const { harness, store } = setup(t);
  const run = await plan(harness);
  decide(harness, run);
  const next = await harness.revise(run.id, 'Bổ sung yêu cầu xác thực');
  assert.equal(next.proposal.revision, 2);
  assert.notEqual(next.proposal.digest, run.proposal.digest);
  assert.throws(() => decide(harness, run), /proposal/i);
  await assert.rejects(() => harness.execute(run.id), /approval/i);
  assert.equal(store.tasks('login').length, 0);
});

test('approval enables exactly the frozen operations, followed by independent read-back', async t => {
  const { harness, store, calls } = setup(t);
  const run = await plan(harness);
  decide(harness, run);
  const result = await harness.execute(run.id);
  assert.equal(result.state, 'completed');
  assert.deepEqual(calls.map(call => call.role), ['planner', 'reviewer', 'executor', 'verifier']);
  assert.equal(new Set(result.agents.map(row => row.executionId)).size, 4);
  assert.deepEqual(store.tasks('login').map(row => row.title), specs.map(row => row.title));
  assert.deepEqual(store.tasks('other'), []);
  assert.ok(result.actions.every(row => row.status === 'verified' && row.taskId));
  assert.ok(store.audit(run.id).some(row => row.event === 'action.committed'));
  await assert.rejects(() => harness.execute(run.id), /approval|completed/i);
  assert.equal(store.tasks('login').length, 2);
});

test('rejection, cancel and expiry block writes', async t => {
  let now = Date.now();
  const { harness, store } = setup(t, {}, () => now);
  const rejected = await plan(harness);
  decide(harness, rejected, 'reject');
  await assert.rejects(() => harness.execute(rejected.id), /approval/i);
  const cancelled = await plan(harness);
  decide(harness, cancelled);
  assert.equal(harness.cancel(cancelled.id).state, 'cancelled');
  await assert.rejects(() => harness.execute(cancelled.id), /approval/i);
  const expired = await plan(harness);
  decide(harness, expired);
  now += 3_600_001;
  await assert.rejects(() => harness.execute(expired.id), /expiry|expired/i);
  assert.equal(store.tasks('login').length, 0);
});

test('review feedback reaches planner and a failed review stops after the configured bound', async t => {
  const { harness, calls } = setup(t, { reviewer: () => ({ approved: false, feedback: 'Thêm tiêu chí' }) });
  const run = await plan(harness);
  assert.equal(run.state, 'blocked');
  const planner = calls.filter(call => call.role === 'planner');
  assert.equal(planner.length, 3);
  assert.equal(planner[1].input.feedback, 'Thêm tiêu chí');
  assert.equal(run.proposal, null);
});

test('malformed agent output and invented executor operations fail closed', async t => {
  const { harness, store } = setup(t, { executor: () => ({ operationIds: ['unapproved'] }) });
  const run = await plan(harness);
  decide(harness, run);
  const result = await harness.execute(run.id);
  assert.equal(result.state, 'blocked');
  assert.equal(store.tasks('login').length, 0);
  const broken = setup(t, { planner: () => ({ tasks: [{ ...specs[0], priority: 'high' }] }) });
  assert.equal((await plan(broken.harness)).state, 'blocked');
});

test('partial uncertainty stops later writes and recovery does not replay', async t => {
  const { harness, store } = setup(t);
  const run = await plan(harness);
  decide(harness, run);
  const original = store.writeTask.bind(store);
  store.writeTask = (...args) => {
    if (args[2] === 'task-2') throw new Error('simulated lost outcome');
    return original(...args);
  };
  const result = await harness.execute(run.id);
  assert.equal(result.state, 'partial');
  assert.deepEqual(result.actions.map(row => row.status), ['verified', 'uncertain']);
  assert.equal(store.tasks('login').length, 1);
  assert.equal((await harness.recover(run.id)).state, 'partial');
  assert.equal(store.tasks('login').length, 1);
});

test('verification refusal leaves written tasks unverified and can recover read-only', async t => {
  let canVerify = false;
  const { harness, store } = setup(t, { verifier: input => ({
    verifiedIds: canVerify ? input.tasks.map(row => row.id) : []
  }) });
  const run = await plan(harness);
  decide(harness, run);
  assert.equal((await harness.execute(run.id)).state, 'unverified');
  canVerify = true;
  assert.equal((await harness.recover(run.id)).state, 'completed');
  assert.equal(store.tasks('login').length, 2);
});

test('transient receipt failure releases ownership for read-only recovery', async t => {
  const { harness, store } = setup(t);
  const run = await plan(harness);
  decide(harness, run);
  const original = store.receipt.bind(store);
  let offline = true;
  store.receipt = (...args) => {
    if (offline) throw new Error('offline');
    return original(...args);
  };
  assert.equal((await harness.execute(run.id)).state, 'unverified');
  assert.equal(store.show(run.id).owner, null);
  offline = false;
  assert.equal((await harness.recover(run.id)).state, 'completed');
  assert.equal(store.tasks('login').length, 2);
});

test('native backend rejects local approvals and does not replay a lost create response', async t => {
  const { store, harness: local } = setup(t);
  const requests = [];
  const native = new Harness(store, local.agents, {
    approvalActor: () => 'dsh-user:simulated',
    backend: {
      list: async () => [],
      create: async (project, operation) => {
        requests.push([project, operation.id]);
        throw new Error('Remote result was lost');
      },
      get: async () => null
    }
  });
  const run = await native.plan('login', 'Đăng nhập', specs);
  assert.throws(() => decide(local, run), /mode/);
  await assert.rejects(() => native.execute(run.id), /approval/i);
  decide(native, run);
  assert.equal((await native.execute(run.id)).state, 'uncertain');
  assert.equal((await native.recover(run.id)).state, 'uncertain');
  assert.deepEqual(requests, [['login', 'task-1']]);
});

test('two executors cannot claim the same proposal', async t => {
  const { harness, store } = setup(t);
  const run = await plan(harness);
  decide(harness, run);
  const results = await Promise.allSettled([harness.execute(run.id), harness.execute(run.id)]);
  assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
  assert.equal(store.tasks('login').length, 2);
});

test('native uses parent proposal and deterministic read-back, and invalidates changed Team context', async t => {
  const { store } = setup(t);
  const rows = [{ id: 'old', title: 'Existing', description: 'Original', status: 'pending' }];
  const writes = [];
  const harness = new Harness(store, null, {
    backend: {
      list: async () => rows,
      create: async (_scope, task) => {
        const row = { ...task, id: 'remote-' + task.id };
        writes.push(row);
        rows.push(row);
        return row;
      },
      get: async (_scope, id) => rows.find(row => row.id === id)
    }
  });
  const run = await harness.plan('login', 'Đăng nhập', specs);
  assert.equal(run.state, 'awaiting_approval');
  assert.equal(run.agents.length, 0);
  assert.ok(run.proposal.snapshotDigest);
  decide(harness, run);
  rows[0].status = 'completed';
  const stale = await harness.execute(run.id);
  assert.equal(stale.state, 'stale');
  assert.equal(stale.approval, null);
  assert.deepEqual(writes, []);
  const revised = await harness.revise(run.id, 'Đăng nhập', specs);
  decide(harness, revised);
  const done = await harness.execute(run.id);
  assert.equal(done.state, 'completed');
  assert.deepEqual(done.actions.map(row => row.taskId), ['remote-task-1','remote-task-2']);
  assert.equal(done.agents.length, 0);
});

test('native invalid input fails before start, reviewer feedback needs an explicit new draft', async t => {
  const { store } = setup(t);
  const calls = [];
  const agents = { async run({ role, input }) {
    calls.push({ role, input });
    return { id: 'review-' + calls.length, output: { approved: false, feedback: 'Bổ sung ca kiểm tra' } };
  } };
  const harness = new Harness(store, agents, { review: true, backend: { list: async () => [] } });
  await assert.rejects(() => harness.plan('login', 'Đăng nhập', [{ title: 'Only title' }]), /description/i);
  assert.deepEqual(store.runs('login'), []);
  const run = await harness.plan('login', 'Đăng nhập', specs);
  assert.equal(run.state, 'needs_revision');
  assert.equal(run.error, 'Bổ sung ca kiểm tra');
  assert.equal(run.proposal, null);
  const second = await harness.revise(run.id, 'Đăng nhập', specs);
  assert.equal(second.state, 'blocked');
  await assert.rejects(() => harness.revise(run.id, 'Đăng nhập', specs), /limit/i);
  assert.deepEqual(calls.map(call => call.role), ['reviewer','reviewer']);
});

test('native detects a duplicate title already present in the Team', async t => {
  const { store } = setup(t);
  const harness = new Harness(store, null, {
    backend: { list: async () => [{ id: 'x', title: 'Thiết kế đăng nhập', description: 'Existing' }] }
  });
  const run = await harness.plan('login', 'Đăng nhập', specs);
  assert.equal(run.state, 'blocked');
  assert.match(run.error, /already exists/i);
  assert.equal(run.proposal, null);
});

test('a Team has only one dispatch owner and a deleted receipt cannot verify', async t => {
  const { store } = setup(t);
  const rows = [];
  let release;
  let entered;
  const writing = new Promise(resolve => { entered = resolve; });
  const resume = new Promise(resolve => { release = resolve; });
  const harness = new Harness(store, null, { backend: {
    list: async () => rows,
    create: async (_project, operation) => {
      entered();
      await resume;
      const record = { ...operation, id: 'remote-receipt', status: 'deleted' };
      rows.push(record);
      return record;
    },
    get: async (_project, id) => rows.find(row => row.id === id)
  } });
  const first = await harness.plan('login', 'Đăng nhập', [specs[0]]);
  const second = await harness.plan('login', 'Kiểm thử', [specs[1]]);
  decide(harness, first);
  decide(harness, second);
  const execute = harness.execute(first.id);
  try {
    await writing;
    await assert.rejects(() => harness.execute(second.id), /another run/i);
  } finally { release(); }
  const result = await execute;
  assert.equal(result.state, 'unverified');
  assert.equal(result.actions[0].status, 'mismatch');
  assert.equal(result.verification[0].observed.status, 'deleted');
  assert.equal((await harness.execute(second.id)).state, 'stale');
  assert.equal(rows.length, 1);
});