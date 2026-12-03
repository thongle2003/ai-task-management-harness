import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { copy, exactKeys, requireThat } from './model.mjs';

const worker = fileURLToPath(new URL('worker.mjs', import.meta.url));
const model = fileURLToPath(new URL('model.mjs', import.meta.url));
export function workerPolicy() {
  requireThat(Number(process.versions.node.split('.')[0]) >= 26, 'Node.js 26+ required for worker network permission controls');
  // Builtin SQLite can bypass Node filesystem grants; workers must not load it.
  return { args: ['--permission', '--no-experimental-sqlite', `--allow-fs-read=${worker}`, `--allow-fs-read=${model}`], env: { ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}) } };
}
export class DemoProcessRuntime {
  kind = 'demo-process-v1';
  async invoke(phase, context) {
    requireThat(['plan', 'review', 'verify'].includes(phase), 'Unsupported worker phase');
    exactKeys(context, phase === 'plan' ? ['request', 'schema', 'operations'] : phase === 'review' ? ['content'] : ['evidence'], phase === 'plan' ? ['request', 'schema'] : undefined);
    const input = JSON.stringify(copy(context));
    requireThat(Buffer.byteLength(input) <= 100_000, 'Worker input too large');
    const policy = workerPolicy();
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [...policy.args, worker, phase], { env: policy.env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '', stderr = '', settled = false;
      const fail = error => { if (!settled) { settled = true; clearTimeout(timer); child.kill(); reject(error); } };
      const timer = setTimeout(() => fail(new Error('Worker timeout')), 10_000);
      child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
      child.stdout.on('data', chunk => { stdout += chunk; if (Buffer.byteLength(stdout) > 200_000) fail(new Error('Worker output too large')); });
      child.stderr.on('data', chunk => { stderr += chunk; if (stderr.length > 8000) fail(new Error('Worker stderr too large')); });
      child.on('error', fail); child.stdin.on('error', fail);
      child.on('close', code => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        try {
          requireThat(code === 0, `Worker failed: ${stderr.slice(0, 1000)}`);
          const output = JSON.parse(stdout);
          resolve({ identity: { role: phase === 'plan' ? 'planner' : 'assurance', phase, pid: child.pid, runtime: this.kind, capabilities: ['source.read', 'stdio.json'] }, output });
        } catch (error) { reject(error); }
      });
      child.stdin.end(input);
    });
  }
}
