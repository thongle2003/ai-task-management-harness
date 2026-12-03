import { createServer } from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Store } from './store.mjs';
import { DemoTasks } from './adapters.mjs';
import { Harness } from './harness.mjs';
import { DemoProcessRuntime } from './runtime.mjs';
import { identifier, requireThat } from './model.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const style = `body{margin:0;background:#f3f5fa;color:#172237;font:16px/1.55 system-ui,sans-serif}main{max-width:1100px;margin:auto;padding:30px 24px 60px}h1{font-size:32px;line-height:1.2}h2{font-size:22px;margin-top:32px}a{color:#2652b5}article,.panel{background:white;border:1px solid #dce2ec;border-radius:12px;padding:20px;margin:14px 0}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;border-bottom:1px solid #dce2ec;padding:10px 8px}code{overflow-wrap:anywhere;font-size:13px}.description{white-space:pre-wrap}.muted{color:#5a687e}.badge{display:inline-block;padding:5px 12px;border-radius:6px;background:#e9effe;color:#244caa}.actions{display:flex;gap:12px;flex-wrap:wrap}button{font:inherit;border:0;border-radius:8px;padding:12px 20px;color:white;background:#2458bd;cursor:pointer}.reject{background:#8a3140}.counts{display:flex;gap:10px;flex-wrap:wrap}.counts span{background:white;border:1px solid #dce2ec;border-radius:8px;padding:12px 18px}.warning{background:#fff1cf;padding:12px 16px;border-radius:8px}small{display:block}.wrap{overflow:auto}@media(max-width:650px){main{padding:18px 12px}th,td{padding:8px 4px;font-size:14px}}`;
const page = (title, content) => `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · AI Task Management</title><style>${style}</style><main><a href="/">AI Task Management</a> <span class="badge">LOCAL DEMO</span><h1>${esc(title)}</h1>${content}<p class="muted">AI lập đề xuất và thực thi qua MCP. Người vận hành duyệt tại màn hình riêng này. Task lưu trong SQLite local; chưa liên kết tài khoản hoặc Agent Teams thật.</p></main></html>`;

export async function startReviewServer({ db, scope, port = 4317 }) {
  identifier(scope);
  requireThat(Number.isInteger(port) && port >= 0 && port <= 65535, 'Invalid review port');
  const store = new Store(db), backend = new DemoTasks(db);
  const harness = new Harness({ store, backend, runtime: new DemoProcessRuntime() });
  const secret = randomBytes(32);
  const token = (runId, revision, digest, decision) => createHmac('sha256', secret).update(JSON.stringify([runId, String(revision), digest, decision])).digest('hex');
  let base;
  const scopedRun = id => { identifier(id); const run = store.get(id); if (run.scope !== scope) fail(404, 'Run outside configured scope'); return run; };
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    // A no-referrer document can submit forms with Origin: null. Preserve the
    // same-origin operator POST while still suppressing cross-origin referrers.
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    const reply = (status, body, type = 'text/html; charset=utf-8') => { res.writeHead(status, { 'Content-Type': type }); res.end(body); };
    try {
      if (req.headers.host !== new URL(base).host) fail(403, 'Invalid Host');
      if (req.headers.origin && req.headers.origin !== base) fail(403, 'Cross-origin request denied');
      const url = new URL(req.url, base);
      if (req.method === 'GET' && url.pathname === '/health') return reply(200, JSON.stringify({ ready: true, mode: 'demo', scope }), 'application/json');
      if (req.method === 'GET' && url.pathname === '/') {
        const tasks = backend.list(scope);
        const runs = store.list().filter(run => run.scope === scope);
        const counts = new Map();
        for (const task of tasks) { const member = task.payload.assignee ?? 'Chưa giao'; counts.set(member, (counts.get(member) ?? 0) + 1); }
        const cards = [...counts].map(([member, count]) => `<span><b>${esc(member)}</b>: ${count} task</span>`).join('');
        const runRows = runs.map(run => `<tr><td><a href="/runs/${esc(run.id)}">${esc(run.id)}</a></td><td>${esc(run.state)}</td><td>${run.proposal?.content.operations.length ?? 0}</td></tr>`).join('');
        const taskRows = tasks.map(task => `<tr><td>${esc(task.payload.title)}<small class="muted">${esc(task.id)}</small></td><td>${esc(task.payload.assignee ?? 'Chưa giao')}</td><td>${esc(task.payload.status)}</td><td>${esc((task.payload.requirements ?? []).join(', '))}</td></tr>`).join('');
        return reply(200, page('Theo dõi và duyệt task', `<p>Scope: <code>${esc(scope)}</code> · <a href="/">Làm mới kết quả</a></p><div class="counts"><span><b>${tasks.length}</b> task đã ghi</span>${cards}</div><h2>Đề xuất và lần chạy</h2><div class="panel wrap"><table><tr><th>Run</th><th>Trạng thái</th><th>Số thao tác</th></tr>${runRows || '<tr><td colspan="3">Chưa có proposal. Yêu cầu AI gọi harness_plan trong DeepSeek.</td></tr>'}</table></div><h2>Task đã được ghi và đọc lại</h2><div class="panel wrap"><table><tr><th>Task</th><th>Người phụ trách</th><th>Trạng thái</th><th>Mã yêu cầu</th></tr>${taskRows || '<tr><td colspan="4">Chưa có task được ghi. Proposal chờ duyệt chưa phải task backend.</td></tr>'}</table></div>`));
      }
      if (req.method === 'GET' && /^\/runs\/[a-zA-Z0-9_-]{1,100}$/.test(url.pathname)) {
        const run = scopedRun(url.pathname.slice(6)), proposal = run.proposal;
        const rows = (proposal?.content.operations ?? []).map(op => `<article><h3>${esc(op.payload.title)}</h3><p><b>${esc(op.kind)}</b> · Người phụ trách: <b>${esc(op.payload.assignee ?? 'Chưa có trường assignee')}</b> · ${esc(op.payload.status)}</p><p>${esc((op.payload.requirements ?? []).join(', '))}</p><p class="description">${esc(op.payload.description)}</p>${op.kind === 'update' ? `<p>Target: <code>${esc(op.taskId)}</code> · Expected revision: ${op.expectedRevision}</p>` : ''}<small>Action: ${esc(run.actions.find(a => a.id === op.id)?.status ?? '')}</small></article>`).join('');
        const form = decision => `<form method="post" action="/decision"><input type="hidden" name="runId" value="${esc(run.id)}"><input type="hidden" name="revision" value="${proposal.revision}"><input type="hidden" name="digest" value="${esc(proposal.digest)}"><input type="hidden" name="decision" value="${decision}"><input type="hidden" name="csrf" value="${token(run.id, proposal.revision, proposal.digest, decision)}"><button ${decision === 'reject' ? 'class="reject"' : ''} type="submit">${decision === 'approve' ? 'Duyệt đúng proposal này' : 'Từ chối proposal'}</button></form>`;
        const decision = run.state === 'awaiting_approval' && proposal ? `<p class="warning">Đọc nội dung bên dưới trước khi duyệt. Duyệt cho phép AI ghi đúng các thay đổi này vào backend demo trong 15 phút, không tự thực thi.</p><div class="actions">${form('approve')}${form('reject')}</div>` : `<p class="badge">${esc(run.state)}</p>${run.state === 'approved' ? '<p>Đã ghi quyết định người vận hành. Quay lại DeepSeek và yêu cầu harness_execute, sau đó harness_verify và harness_tasks.</p>' : ''}`;
        return reply(200, page('Xem proposal trước khi duyệt', `<p><code>${esc(run.id)}</code> · scope <code>${esc(scope)}</code></p><p>Revision: ${proposal?.revision ?? 'chưa có'} · Schema: ${esc(proposal?.content.schema.id)}</p><p>Digest: <code>${esc(proposal?.digest)}</code></p>${run.error ? `<p>${esc(run.error)}</p>` : ''}${decision}${rows}<div class="panel"><b>Audit:</b> ${store.verifyAudit(run.id) ? 'hash chain hợp lệ' : 'không hợp lệ'} · ${store.events(run.id).length} events · ${run.actions.filter(a => a.status === 'verified').length}/${run.actions.length} actions verified</div>`));
      }
      if (req.method === 'POST' && url.pathname === '/decision') {
        if (req.headers.origin !== base || (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))) fail(403, 'Operator decision requires a same-origin form');
        if (req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded') fail(415, 'Expected a form');
        if (Number(req.headers['content-length'] ?? 0) > 8192) fail(413, 'Form too large');
        let body = '';
        for await (const chunk of req) { body += chunk; if (Buffer.byteLength(body) > 8192) fail(413, 'Form too large'); }
        const fields = new URLSearchParams(body);
        const names = ['runId', 'revision', 'digest', 'decision', 'csrf'];
        if ([...fields.keys()].some(name => !names.includes(name)) || names.some(name => fields.getAll(name).length !== 1)) fail(400, 'Invalid decision form');
        const input = Object.fromEntries(fields);
        if (!/^\d+$/.test(input.revision) || !/^[a-f0-9]{64}$/.test(input.digest) || !/^[a-f0-9]{64}$/.test(input.csrf) || !['approve', 'reject'].includes(input.decision)) fail(400, 'Invalid decision values');
        const expected = token(input.runId, input.revision, input.digest, input.decision);
        if (!timingSafeEqual(Buffer.from(input.csrf), Buffer.from(expected))) fail(403, 'Invalid or stale decision token');
        scopedRun(input.runId);
        harness.decide(input.runId, { decision: input.decision, revision: Number(input.revision), digest: input.digest });
        res.writeHead(303, { Location: `/runs/${input.runId}` }); return res.end();
      }
      fail(404, 'Not found');
    } catch (error) {
      if (!res.headersSent) reply(error.status ?? 409, page('Chưa thể thực hiện', `<p>${esc(String(error.message).slice(0, 1000))}</p><p><a href="/">Xem lại dữ liệu hiện tại</a></p>`));
      else res.end();
    }
  });
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
    base = `http://127.0.0.1:${server.address().port}`;
  } catch (error) { backend.close(); store.close(); throw error; }
  return { server, url: base, close: () => new Promise((resolve, reject) => server.close(error => { backend.close(); store.close(); error ? reject(error) : resolve(); })) };
}
