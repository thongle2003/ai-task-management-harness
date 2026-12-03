import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const cliPath = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
test('documented CLI workflow persists across processes and requires exact local human decision', t => {
  const dir = mkdtempSync(join(tmpdir(), 'harness-cli-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function cli(args, status = 0) {
    const r = spawnSync(process.execPath, [cliPath, ...args, '--mode', 'demo', '--db', join(dir, 'state.sqlite')], { encoding: 'utf8', windowsHide: true });
    assert.equal(r.status, status, r.stderr || r.stdout);
    return JSON.parse(r.stdout);
  }
  assert.equal(cli(['doctor']).ready, true);
  const run = cli(['plan', '--scope', 'team', '--request', 'Design login; Test login']);
  assert.equal(run.state, 'awaiting_approval');
  cli(['execute', '--run', run.id], 1);
  assert.equal(cli(['tasks', '--scope', 'team']).length, 0);
  cli(['approve', '--run', run.id, '--revision', '1', '--digest', 'wrong'], 1);
  cli(['approve', '--run', run.id, '--revision', '1', '--digest', run.proposal.digest]);
  const done = cli(['execute', '--run', run.id]);
  assert.equal(done.state, 'completed');
  assert.equal(cli(['tasks', '--scope', 'team']).length, 2);
  assert.equal(cli(['show', '--run', run.id]).artifacts.length, 3);
  assert.ok(cli(['audit', '--run', run.id]).some(e => e.type === 'human.approve'));
  cli(['execute', '--run', run.id], 1);
  assert.equal(cli(['runs']).length, 1);
});
test('CLI defaults to disabled real adapter and cannot accept an actor supplied by an agent', () => {
  const result = spawnSync(process.execPath, [cliPath, 'doctor'], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 2);
  assert.equal(JSON.parse(result.stdout).ready, false);
  const forged = spawnSync(process.execPath, [cliPath, 'approve', '--actor', 'agent'], { encoding: 'utf8', windowsHide: true });
  assert.notEqual(forged.status, 0);
});
