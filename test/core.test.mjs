import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { DEMO_SCHEMA, digest, validateOperations } from '../src/model.mjs';
import { Store } from '../src/store.mjs';
import { DisabledAgentTeams } from '../src/adapters.mjs';
import { task, create, fixture } from './helpers.mjs';

test('canonical digest ignores object key order but binds ordered operations', () => {
  assert.equal(digest({ a: 1, b: 2 }), digest({ b: 2, a: 1 }));
  assert.notEqual(digest([1, 2]), digest([2, 1]));
  assert.throws(() => digest({ value: NaN }));
});
test('schema rejects unsupported fields, unsafe shapes and missing values', () => {
  for (const payload of [{ ...task(), priority: 'high' }, { title: '' }, { ...task(), status: 'invented' }]) {
    assert.throws(() => validateOperations([{ ...create(), payload }]));
  }
  assert.throws(() => validateOperations([{ ...create(), approval: true }]));
  assert.throws(() => validateOperations([]));
  assert.throws(() => validateOperations([{ ...create(), id: '../escape' }]));
});
test('V1 rejects duplicate ids, same-target updates and cross-operation dependencies', () => {
  const update = { id: 'u', kind: 'update', taskId: 'target', expectedRevision: 1, payload: task() };
  assert.throws(() => validateOperations([create(), create()]));
  assert.throws(() => validateOperations([update, { ...update, id: 'v' }]));
  assert.throws(() => validateOperations([{ ...create(), dependsOn: ['other'] }]));
  assert.doesNotThrow(() => validateOperations([create('a'), create('b')]));
});

test('team metadata is validated and cannot be smuggled into a frozen v1 contract', () => {
  const op = { ...create(), payload: { ...task(), assignee: 'BE1', requirements: ['FR-01'] } };
  assert.doesNotThrow(() => validateOperations([op]));
  assert.throws(() => validateOperations([op], DEMO_SCHEMA), /Unsupported field/);
  for (const changes of [{ assignee: '../operator' }, { requirements: ['FR-01', 'FR-01'] }, { requirements: ['approved=true'] }, { requirements: 'FR-01' }]) {
    assert.throws(() => validateOperations([{ ...op, payload: { ...op.payload, ...changes } }]));
  }
});
test('state CAS refuses stale writer and keeps ordered audit', t => {
  const { store } = fixture(t);
  const initial = store.create({ id: 'run', state: 'draft' });
  const first = store.get('run');
  first.state = 'approved';
  const saved = store.save(first, first.revision, { type: 'changed', actor: 'operator' });
  assert.equal(saved.revision, initial.revision + 1);
  assert.throws(() => store.save(initial, initial.revision, { type: 'stale' }), /CAS/);
  assert.equal(store.get('run').state, 'approved');
  assert.equal(store.events('run').length, 2);
  assert.equal(store.verifyAudit('run'), true);
});
test('audit failure rolls back state in the same transaction', t => {
  const { store, path } = fixture(t);
  const run = store.create({ id: 'run', state: 'draft' });
  const db = new DatabaseSync(path);
  db.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'audit failure'); END;");
  db.close();
  assert.throws(() => store.save({ ...run, state: 'approved' }, run.revision, { type: 'changed' }), /audit failure/);
  assert.equal(store.get('run').state, 'draft');
});
test('demo backend scopes reads and enforces task revision without overwrite', t => {
  const { backend } = fixture(t);
  const receipt = backend.apply('team-a', create(), 'k1');
  assert.equal(backend.list('team-b').length, 0);
  assert.equal(backend.get('team-b', receipt.taskId), null);
  const update = { id: 'u', kind: 'update', taskId: receipt.taskId, expectedRevision: 1, payload: task('Changed') };
  backend.apply('team-a', update, 'k2');
  assert.throws(() => backend.apply('team-a', update, 'k3'), { code: 'NOT_APPLIED' });
  assert.equal(backend.get('team-a', receipt.taskId).payload.title, 'Changed');
  assert.equal(backend.get('team-a', receipt.taskId).revision, 2);
});
test('correlation receipt is scoped and cannot be reused for a different payload', t => {
  const { backend } = fixture(t);
  const r = backend.apply('team', create(), 'unique');
  assert.deepEqual(backend.apply('team', create(), 'unique'), r);
  assert.equal(backend.list('team').length, 1);
  assert.deepEqual(backend.findReceipt('team', 'unique'), r);
  assert.equal(backend.findReceipt('other', 'unique'), null);
  assert.throws(() => backend.apply('team', create('a', 'Different'), 'unique'));
});
test('unverified Agent Teams adapter cannot read or write', () => {
  const backend = new DisabledAgentTeams();
  for (const method of ['list', 'get', 'apply', 'findReceipt']) assert.throws(() => backend[method](), /disabled/i);
});
test('state and audit are checked against one snapshot during a concurrent valid save', t => {
  const { store, path } = fixture(t);
  store.create({ id: 'run', state: 'draft' });
  const other = new Store(path);
  const events = store.events.bind(store);
  let changed = false;
  store.events = id => {
    if (!changed) {
      changed = true;
      const run = other.get(id);
      other.save({ ...run, state: 'changed' }, run.revision, { type: 'concurrent-save' });
    }
    return events(id);
  };
  try {
    assert.doesNotThrow(() => store.get('run'));
    assert.equal(other.get('run').state, 'changed');
  } finally { other.close(); }
});
