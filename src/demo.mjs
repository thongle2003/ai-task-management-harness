#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parseDocument } from 'yaml';
import { deepseekPreset, installDesktop } from './deepseek-config.mjs';
import { identifier, requireThat } from './model.mjs';
import { startReviewServer } from './review.mjs';

export function desktopSettings(profile, repo) {
  if (!existsSync(profile)) return null;
  const document = parseDocument(readFileSync(profile, 'utf8'), { strict: true });
  requireThat(document.errors.length === 0, 'Invalid Desktop profile YAML');
  const rows = document.toJS({ maxAliasCount: 100 });
  requireThat(Array.isArray(rows), 'Unsupported Desktop profile');
  const entries = rows.flatMap(row => [row, ...(Array.isArray(row?.insert) ? row.insert : [])]).filter(row => row?.id === 'task-harness-mcp');
  if (!entries.length) return null;
  requireThat(entries.length === 1, 'Duplicate Task harness integration; inspect profile');
  const preset = entries[0];
  requireThat(preset.name === '@deepseek-ai/dsh-agent-preset' && preset.config?.id === 'task-harness' && preset.config.plugins?.length === 1, 'Existing Task harness preset changed; inspect manually');
  const client = preset.config.plugins[0];
  requireThat(client.name === '@deepseek-ai/dsh-mcp-client' && client.config?.serverName === 'task_harness' && client.config.transport === 'stdio', 'Unexpected Task harness MCP client');
  const config = client.config;
  requireThat(resolve(config.cwd) === resolve(repo) && resolve(config.args?.[0] ?? '') === join(resolve(repo), 'src', 'mcp.mjs'), 'Installed preset points to a different checkout; use that checkout or review the profile');
  const { values } = parseArgs({ args: config.args.slice(1), options: { mode: { type: 'string' }, db: { type: 'string' }, scope: { type: 'string' } }, strict: true });
  requireThat(values.mode === 'demo' && values.db, 'Task harness must use explicit demo mode/database');
  identifier(values.scope);
  return { repo: config.cwd, node: config.command, db: resolve(config.cwd, values.db), scope: values.scope };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    requireThat(Number(process.versions.node.split('.')[0]) >= 26, 'Node.js 26+ required; reopen the terminal after installing Node');
    const { values, positionals } = parseArgs({ options: { profile: { type: 'string' }, db: { type: 'string' }, scope: { type: 'string' }, port: { type: 'string', default: '4317' } }, allowPositionals: true, strict: true });
    const command = positionals[0];
    requireThat(positionals.length === 1 && ['setup', 'info', 'review'].includes(command), 'Use setup, info or review');
    const repo = dirname(dirname(fileURLToPath(import.meta.url)));
    const profile = resolve(values.profile ?? join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'profiles', 'desktop', 'cordis.patch.yml'));
    const installed = desktopSettings(profile, repo);
    const settings = { repo: installed?.repo ?? repo, node: process.execPath, db: resolve(values.db ?? installed?.db ?? join(repo, '.harness', 'deepseek-demo.sqlite')), scope: identifier(values.scope ?? installed?.scope ?? 'deepseek-demo') };
    if (command === 'setup') {
      requireThat(existsSync(profile), 'Open DeepSeek Harness once to create its Desktop profile');
      const result = installDesktop(profile, deepseekPreset(settings));
      console.log(JSON.stringify({ ...result, ...settings, preset: 'Task harness', reviewCommand: 'npm.cmd run demo:review' }, null, 2));
    } else if (command === 'info') {
      console.log(JSON.stringify({ installed: Boolean(installed), profile, ...settings, preset: 'Task harness', reviewUrl: `http://127.0.0.1:${values.port}/` }, null, 2));
    } else {
      requireThat(/^\d+$/.test(values.port), 'Invalid review port');
      const review = await startReviewServer({ ...settings, port: Number(values.port) });
      console.log(JSON.stringify({ url: review.url, scope: settings.scope, db: settings.db, mode: 'demo', pid: process.pid, instructions: 'Keep this process open. Review and approve in the browser, then ask DeepSeek to execute and verify.' }, null, 2));
      let closing = false;
      const close = () => { if (!closing) { closing = true; review.close().catch(error => { console.error(error.message); process.exitCode = 1; }); } };
      process.on('SIGINT', close); process.on('SIGTERM', close);
    }
  } catch (error) { console.error(String(error.message).slice(0, 1000)); process.exitCode = 1; }
}
