import { randomUUID } from 'node:crypto';
import { openDatabase } from './store.mjs';
import { digest, identifier, validateOperations } from './model.mjs';

export class NotAppliedError extends Error {
  code = 'NOT_APPLIED';
}
export class DisabledAgentTeams {
  kind = 'agent-teams-disabled';
  verified = false;
  list() { throw new Error('Agent Teams adapter disabled: API/schema/approval/runtime not verified'); }
  get() { return this.list(); }
  apply() { return this.list(); }
  findReceipt() { return this.list(); }
  close() {}
}
export class DemoTasks {
  kind = 'demo-sqlite-v1';
  verified = true;
  #db;
  constructor(path) {
    this.#db = openDatabase(path);
    this.#db.exec(`CREATE TABLE IF NOT EXISTS demo_tasks(id TEXT PRIMARY KEY, scope TEXT NOT NULL, revision INTEGER NOT NULL, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS demo_receipts(scope TEXT NOT NULL, key TEXT NOT NULL, operation_digest TEXT NOT NULL, receipt TEXT NOT NULL, PRIMARY KEY(scope,key));`);
  }
  close() { this.#db.close(); }
  list(scope) {
    identifier(scope);
    return this.#db.prepare('SELECT id,revision,payload FROM demo_tasks WHERE scope=? ORDER BY id').all(scope).map(row => ({ ...row, payload: JSON.parse(row.payload) }));
  }
  get(scope, id) { return this.list(scope).find(row => row.id === id) ?? null; }
  findReceipt(scope, key) {
    const row = this.#db.prepare('SELECT receipt FROM demo_receipts WHERE scope=? AND key=?').get(scope, key);
    return row ? JSON.parse(row.receipt) : null;
  }
  apply(scope, operation, key) {
    identifier(scope);
    validateOperations([operation]);
    if (typeof key !== 'string' || !key) throw new NotAppliedError('Missing correlation key');
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.#db.prepare('SELECT operation_digest,receipt FROM demo_receipts WHERE scope=? AND key=?').get(scope, key);
      if (existing) {
        if (existing.operation_digest !== digest(operation)) throw new NotAppliedError('Correlation key payload conflict');
        this.#db.exec('COMMIT');
        return JSON.parse(existing.receipt);
      }
      const taskId = operation.kind === 'create' ? randomUUID() : operation.taskId;
      let revision = 1;
      if (operation.kind === 'update') {
        const current = this.get(scope, taskId);
        if (!current || current.revision !== operation.expectedRevision) throw new NotAppliedError('Task CAS conflict or outside scope');
        revision = current.revision + 1;
        this.#db.prepare('UPDATE demo_tasks SET revision=?,payload=? WHERE id=? AND scope=?').run(revision, JSON.stringify(operation.payload), taskId, scope);
      } else {
        this.#db.prepare('INSERT INTO demo_tasks(id,scope,revision,payload) VALUES(?,?,?,?)').run(taskId, scope, revision, JSON.stringify(operation.payload));
      }
      const receipt = { taskId, revision, key, scope, operationDigest: digest(operation) };
      this.#db.prepare('INSERT INTO demo_receipts(scope,key,operation_digest,receipt) VALUES(?,?,?,?)').run(scope, key, digest(operation), JSON.stringify(receipt));
      this.#db.exec('COMMIT');
      return receipt;
    } catch (error) { this.#db.exec('ROLLBACK'); throw error; }
  }
}
