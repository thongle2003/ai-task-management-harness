import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { fixture } from './helpers.mjs';
import { Harness } from '../src/harness.mjs';
import { DemoProcessRuntime } from '../src/runtime.mjs';

function connect(beforeClose, path) {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/mcp.mjs', import.meta.url)), '--mode', 'demo', '--scope', 'deepseek-test', '--db', path], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  const pending = new Map(); let next = 0;
  const lines = createInterface({ input: child.stdout });
  lines.on('line', line => { const frame = JSON.parse(line); if (pending.has(frame.id)) { pending.get(frame.id)(frame); pending.delete(frame.id); } });
  const exited = new Promise(resolve => child.on('exit', resolve));
  beforeClose.push(async () => { child.stdin.end(); await exited; lines.close(); });
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++next;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error('MCP timeout')); }, 5000);
    pending.set(id, frame => { clearTimeout(timer); resolve(frame); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
}
const parse = frame => JSON.parse(frame.result.content[0].text);

test('MCP advertises no approval/admin tools and cannot execute an unapproved proposal', async t => {
  const { path, backend, beforeClose } = fixture(t);
  const call = connect(beforeClose, path);
  const init = await call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-03-26');
  const names = (await call('tools/list')).result.tools.map(t => t.name);
  assert.deepEqual(names, ['harness_plan', 'harness_show', 'harness_runs', 'harness_tasks', 'harness_audit', 'harness_execute', 'harness_verify', 'harness_recover']);
  const proposal = parse(await call('tools/call', { name: 'harness_plan', arguments: { request: 'Design login; Test login' } }));
  assert.equal(proposal.state, 'awaiting_approval');
  const blocked = await call('tools/call', { name: 'harness_execute', arguments: { runId: proposal.id } });
  assert.equal(blocked.result.isError, true);
  const forged = await call('tools/call', { name: 'harness_approve', arguments: { runId: proposal.id } });
  assert.equal(forged.result.isError, true);
  assert.equal(backend.list('deepseek-test').length, 0);
});
test('MCP fixes scope/db/mode at launch and rejects run ids from another scope', async t => {
  const { path, store, backend, beforeClose } = fixture(t);
  const other = new Harness({ store, backend, runtime: new DemoProcessRuntime() });
  const run = await other.plan({ request: 'Private other scope', scope: 'other' });
  const call = connect(beforeClose, path);
  await call('initialize', { protocolVersion: '2025-03-26' });
  for (const name of ['harness_show', 'harness_audit', 'harness_execute', 'harness_verify', 'harness_recover']) {
    assert.equal((await call('tools/call', { name, arguments: { runId: run.id } })).result.isError, true);
  }
  assert.deepEqual(parse(await call('tools/call', { name: 'harness_runs', arguments: {} })), []);
  const malicious = await call('tools/call', { name: 'harness_plan', arguments: { request: 'x', scope: 'other', approved: true, db: path, mode: 'real' } });
  assert.equal(malicious.result.isError, true);
});
test('MCP executes only after operator CLI authority approves exact proposal', async t => {
  const { path, store, backend, beforeClose } = fixture(t);
  const call = connect(beforeClose, path);
  await call('initialize', { protocolVersion: '2025-03-26' });
  const run = parse(await call('tools/call', { name: 'harness_plan', arguments: { request: 'Approved demo task' } }));
  const operator = new Harness({ store, backend, runtime: new DemoProcessRuntime() });
  operator.decide(run.id, { decision: 'approve', revision: run.proposal.revision, digest: run.proposal.digest });
  const result = await call('tools/call', { name: 'harness_execute', arguments: { runId: run.id } });
  assert.equal(result.result.isError, false);
  assert.equal(parse(result).state, 'completed');
  assert.equal(backend.list('deepseek-test').length, 1);
});
test('MCP requires initialize and reports unknown protocol requests', async t => {
  const { path, beforeClose } = fixture(t);
  const call = connect(beforeClose, path);
  assert.equal((await call('tools/list')).error.code, -32000);
  await call('initialize', { protocolVersion: '2025-03-26' });
  assert.equal((await call('tools/unknown')).error.code, -32601);
});
test('MCP decodes multi-byte Vietnamese request split across transport chunks', async t => {
  const { path, beforeClose } = fixture(t);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/mcp.mjs', import.meta.url)), '--mode', 'demo', '--scope', 'deepseek-test', '--db', path], { stdio: ['pipe','pipe','pipe'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  const queue = [];
  lines.on('line', line => { queue.shift()?.(JSON.parse(line)); });
  const wait = () => new Promise(resolve => queue.push(resolve));
  const exited = new Promise(resolve => child.on('exit', resolve));
  beforeClose.push(async () => { child.stdin.end(); await exited; lines.close(); });
  let response = wait();
  child.stdin.write(JSON.stringify({ jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26'} })+'\n');
  await response;
  const title = 'Kiểm thử đăng nhập';
  const data = Buffer.from(JSON.stringify({ jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'harness_plan',arguments:{request:title}} })+'\n');
  const split = data.indexOf(Buffer.from('ể')) + 1;
  response = wait();
  child.stdin.write(data.subarray(0,split));
  await new Promise(resolve => setTimeout(resolve,50));
  child.stdin.write(data.subarray(split));
  assert.equal(parse(await response).proposal.content.operations[0].payload.title, title);
});
test('invalid JSON-RPC values do not terminate the MCP server', async t => {
  const { path, beforeClose } = fixture(t);
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/mcp.mjs', import.meta.url)), '--mode', 'demo', '--scope', 'deepseek-test', '--db', path], { stdio:['pipe','pipe','pipe'], windowsHide:true });
  let stderr=''; child.stderr.on('data', s => { stderr+=s; });
  const lines=createInterface({input:child.stdout});
  const frames=[]; lines.on('line', line=>frames.push(JSON.parse(line)));
  const exited=new Promise(resolve=>child.on('exit',resolve));
  beforeClose.push(async()=>{child.stdin.end();await exited;lines.close();});
  child.stdin.end('null\n[]\n'+JSON.stringify({jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-03-26'}})+'\n');
  await exited;
  assert.equal(child.exitCode,0,stderr);
  assert.equal(frames[0].error.code,-32600);
  assert.equal(frames[1].error.code,-32600);
  assert.equal(frames[2].result.serverInfo.name,'ai-task-management-harness');
});
