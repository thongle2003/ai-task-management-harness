import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fixture } from './helpers.mjs';
import { deepseekOverlay, deepseekPreset, installDesktop } from '../src/deepseek-config.mjs';

test('DeepSeek overlay selects exact executable, local demo scope and database without secrets', () => {
  const overlay = deepseekOverlay({ repo: 'C:/repo', node: 'C:/node.exe', db: 'C:/data/demo.sqlite', scope: 'demo-team' });
  const entry = overlay[0].insert[0];
  assert.equal(entry.name, '@deepseek-ai/dsh-mcp-client');
  assert.equal(entry.config.serverName, 'task_harness');
  assert.equal(entry.config.command, 'C:/node.exe');
  assert.equal(entry.config.args[1], '--mode');
  assert.equal(entry.config.args[2], 'demo');
  assert.equal(entry.config.args.includes('--approve'), false);
  assert.equal(entry.config.env, undefined);
});
test('Desktop preset scopes MCP to its own agent without shell/filesystem/admin tools', () => {
  const preset = deepseekPreset({ repo: 'C:/repo', node: 'C:/node.exe', db: 'C:/demo.sqlite', scope: 'demo' });
  assert.equal(preset[0].insert.length, 1);
  const row = preset[0].insert[0];
  assert.equal(row.name, '@deepseek-ai/dsh-agent-preset');
  assert.equal(row.config.id, 'task-harness');
  assert.equal(row.config.plugins.length, 1);
  assert.equal(row.config.plugins[0].name, '@deepseek-ai/dsh-mcp-client');
  assert.equal(JSON.stringify(preset).includes('dsh-tool-pwsh'), false);
  assert.equal(JSON.stringify(preset).includes('dsh-tool-fs'), false);
});
test('Desktop installation backs up exact bytes and preserves unrelated settings', t => {
  const { path } = fixture(t);
  const config = join(dirname(path), 'cordis.patch.yml');
  const original = '# user config\r\n- id: permission\r\n  config:\r\n    default: workspace-write\r\n';
  writeFileSync(config, original);
  const overlay = deepseekOverlay({ repo: 'C:/repo', node: 'C:/node.exe', db: 'C:/data/demo.sqlite', scope: 'demo-team' });
  const result = installDesktop(config, overlay);
  assert.equal(readFileSync(result.backup, 'utf8'), original);
  assert.ok(readFileSync(config, 'utf8').startsWith(original));
  assert.match(readFileSync(config, 'utf8'), /task_harness/);
  assert.equal(installDesktop(config, overlay).changed, false);
  assert.equal(readdirSync(dirname(config)).filter(n => n.endsWith('.bak')).length, 1);
});
test('installer refuses to overwrite an existing unmanaged integration or a changed managed block', t => {
  const { path } = fixture(t);
  const config = join(dirname(path), 'cordis.patch.yml');
  const overlay = deepseekOverlay({ repo: 'C:/repo', node: 'C:/node.exe', db: 'C:/demo.sqlite', scope: 'demo' });
  writeFileSync(config, '- id: task-harness-mcp\n  config: {}\n');
  assert.throws(() => installDesktop(config, overlay), /already|conflict/i);
  writeFileSync(config, '# BEGIN task-harness-mcp\nuser edits\n# END task-harness-mcp\n');
  assert.throws(() => installDesktop(config, overlay), /changed|conflict/i);
});
