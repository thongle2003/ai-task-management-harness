import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { fixture } from './helpers.mjs';
import { deepseekOverlay, deepseekPreset, installDesktop } from '../src/deepseek-config.mjs';
import { parse, stringify } from 'yaml';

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
test('documented generator creates a missing output directory in a clean checkout', t => {
  const { path } = fixture(t);
  const output = join(dirname(path), 'new-config', 'preset.json');
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/deepseek-config.mjs', import.meta.url)), '--output', output], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  const overlay = JSON.parse(readFileSync(output, 'utf8'));
  assert.equal(overlay[0].insert[0].config.id, 'task-harness');
});
test('commented empty flow root installs valid YAML or refuses before changing original', t => {
  const { path } = fixture(t);
  const config = join(dirname(path), 'cordis.patch.yml');
  const original = '# user configuration\n[]\n';
  writeFileSync(config, original);
  const overlay = deepseekPreset({ repo:'C:/repo',node:'C:/node.exe',db:'C:/demo.sqlite',scope:'demo' });
  try { installDesktop(config, overlay); }
  catch { assert.equal(readFileSync(config,'utf8'),original); return; }
  assert.equal(parse(readFileSync(config,'utf8'))[0].insert[0].config.id, 'task-harness');
});
test('DSH reformatted preset is recognized without rewriting unrelated user changes', t => {
  const { path } = fixture(t);
  const config = join(dirname(path), 'cordis.patch.yml');
  const overlay = deepseekPreset({ repo:'C:/repo',node:'C:/node.exe',db:'C:/demo.sqlite',scope:'demo' });
  writeFileSync(config,'# config\n- id: permission\n  config: { default: workspace-write }\n');
  installDesktop(config,overlay);
  const rows=parse(readFileSync(config,'utf8'));
  rows.push({id:'ui-theme',config:{preference:'system'}});
  const normalized=stringify(rows,{lineWidth:50});
  writeFileSync(config,normalized);
  assert.equal(installDesktop(config,overlay).changed,false);
  assert.equal(readFileSync(config,'utf8'),normalized);
});
test('invalid YAML or document-end refusal never replaces the user profile', t => {
  const { path }=fixture(t);
  const config=join(dirname(path),'cordis.patch.yml');
  const overlay=deepseekPreset({repo:'C:/repo',node:'C:/node.exe',db:'C:/demo.sqlite',scope:'demo'});
  for(const original of ['- id: x\n  broken: [','---\n[]\n','- id: x\n...\n']) {
    writeFileSync(config,original);
    assert.throws(()=>installDesktop(config,overlay));
    assert.equal(readFileSync(config,'utf8'),original);
  }
});

test('demo setup reuses an installed profile whose checkout path ends with a separator', t => {
  const { path } = fixture(t);
  const profile = join(dirname(path), 'cordis.patch.yml');
  const repo = fileURLToPath(new URL('../', import.meta.url));
  writeFileSync(profile, stringify(deepseekPreset({ repo, node: process.execPath, db: path, scope: 'existing-demo' })));
  const before = readFileSync(profile, 'utf8');
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../src/demo.mjs', import.meta.url)), 'setup', '--profile', profile], { encoding: 'utf8', windowsHide: true });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).changed, false);
  assert.equal(JSON.parse(result.stdout).scope, 'existing-demo');
  assert.equal(readFileSync(profile, 'utf8'), before);
});
