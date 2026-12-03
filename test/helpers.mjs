import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/store.mjs';
import { DemoTasks } from '../src/adapters.mjs';

export const task = (title = 'Login') => ({ title, description: '', status: 'todo' });
export const create = (id = 'a', title) => ({ id, kind: 'create', payload: task(title) });
export function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'task-harness-'));
  const path = join(dir, 'state.sqlite');
  const store = new Store(path);
  const backend = new DemoTasks(path);
  const beforeClose = [];
  t.after(async () => { for (const close of beforeClose) await close(); backend.close(); store.close(); rmSync(dir, { recursive: true, force: true }); });
  return { store, backend, path, beforeClose };
}
