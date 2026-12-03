#!/usr/bin/env node
import { readFileSync, writeFileSync, openSync, fsyncSync, closeSync, renameSync, unlinkSync, mkdirSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';
import { parseDocument, isSeq } from 'yaml';
import { digest, identifier, requireThat } from './model.mjs';

export function deepseekOverlay({ repo, node, db, scope }) {
  identifier(scope);
  return [{ insert: [{ id: 'task-harness-mcp', name: '@deepseek-ai/dsh-mcp-client', config: {
    serverName: 'task_harness', transport: 'stdio', command: node,
    args: [join(repo, 'src', 'mcp.mjs'), '--mode', 'demo', '--scope', scope, '--db', db],
    cwd: repo, startupTimeoutMs: 15000, toolCallTimeoutMs: 30000
  } }] }];
}

export function deepseekPreset(options) {
  return [{ insert: [{ id: 'task-harness-mcp', name: '@deepseek-ai/dsh-agent-preset', config: {
    id: 'task-harness', name: 'Task harness',
    description: 'Local demo task proposals with human CLI approval; no shell or real Agent Teams writes.',
    plugins: deepseekOverlay(options)[0].insert
  } }] }];
}

export function installDesktop(path, overlay) {
  const before = readFileSync(path, 'utf8');
  const parse = source => {
    const document = parseDocument(source, { strict: true });
    requireThat(document.errors.length === 0 && isSeq(document.contents), 'Invalid/unsupported YAML profile; original unchanged');
    const rows = document.toJS({ maxAliasCount: 100 });
    requireThat(Array.isArray(rows), 'Profile root must be a sequence');
    return { document, rows };
  };
  const { document, rows } = parse(before);
  const expected = overlay[0]?.insert?.[0];
  requireThat(expected?.id === 'task-harness-mcp', 'Invalid integration entry');
  const existing = rows.flatMap(row => [row, ...(Array.isArray(row?.insert) ? row.insert : [])]).filter(row => row?.id === expected.id);
  if (existing.length) {
    requireThat(existing.length === 1 && digest(existing[0]) === digest(expected), 'Existing integration changed/conflicts; inspect manually');
    return { changed: false, path };
  }
  requireThat(!before.includes('# BEGIN task-harness-mcp'), 'Managed marker changed/conflicts; inspect manually');
  requireThat(!document.contents.flow, 'Flow-style patch root requires a manual merge; refusing to overwrite');
  // DSH rewrites comments and layout; ownership is the entry id, never a comment range.
  const candidate = `${before}${before.endsWith('\n') ? '' : '\n'}\n- ${JSON.stringify(overlay[0])}\n`;
  const parsedCandidate = parse(candidate).rows;
  requireThat(digest(parsedCandidate) === digest([...rows, overlay[0]]), 'Candidate profile differs from intended append');
  const backup = `${path}.task-harness-${randomUUID()}.bak`;
  const temp = `${path}.task-harness-${randomUUID()}.tmp`;
  writeFileSync(backup, before, { flag: 'wx', mode: 0o600 });
  let fd;
  try {
    fd = openSync(temp, 'wx', 0o600);
    writeFileSync(fd, candidate);
    fsyncSync(fd); closeSync(fd); fd = undefined;
    requireThat(readFileSync(path, 'utf8') === before, 'Profile changed concurrently; backup retained, retry after reviewing');
    renameSync(temp, path);
  } catch (error) {
    if (fd !== undefined) closeSync(fd);
    try { unlinkSync(temp); } catch (cleanup) { if (cleanup.code !== 'ENOENT') throw new AggregateError([error, cleanup]); }
    throw error;
  }
  return { changed: true, path, backup, restartRequired: true };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values: args } = parseArgs({ options: { scope: { type: 'string', default: 'deepseek-demo' }, db: { type: 'string' }, output: { type: 'string' }, 'install-desktop': { type: 'string' } }, strict: true });
    requireThat(Boolean(args.output) !== Boolean(args['install-desktop']), 'Choose --output FILE or --install-desktop PROFILE_PATCH');
    const repo = fileURLToPath(new URL('..', import.meta.url));
    const db = resolve(args.db ?? join(repo, '.harness', 'deepseek-demo.sqlite'));
    const overlay = deepseekPreset({ repo, node: process.execPath, db, scope: args.scope });
    if (args.output) { mkdirSync(dirname(resolve(args.output)), { recursive: true }); writeFileSync(resolve(args.output), `${JSON.stringify(overlay, null, 2)}\n`, { mode: 0o600 }); console.log(JSON.stringify({ output: resolve(args.output), scope: args.scope, db })); }
    else console.log(JSON.stringify(installDesktop(resolve(args['install-desktop']), overlay)));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
