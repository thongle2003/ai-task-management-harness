import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { copy, digest, requireThat } from './model.mjs';

export function openDatabase(path) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');
  return db;
}
export class Store {
  #db;
  constructor(path) {
    this.#db = openDatabase(path);
    this.#db.exec(`CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, revision INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events(run_id TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(run_id,seq));`);
  }
  close() { this.#db.close(); }
  create(value) { return this.save({ ...copy(value), revision: 0 }, 0, { type: 'run.created', actor: 'harness' }); }
  get(id) {
    this.#db.exec('BEGIN');
    try {
      const row = this.#db.prepare('SELECT data FROM runs WHERE id=?').get(id);
      requireThat(row, 'Run not found');
      const run = JSON.parse(row.data);
      const events = this.events(id);
      requireThat(this.#validEvents(events) && events.at(-1)?.stateDigest === digest(run), 'State/audit integrity failure');
      this.#db.exec('COMMIT');
      return run;
    } catch (error) { this.#db.exec('ROLLBACK'); throw error; }
  }
  list() { return this.#db.prepare('SELECT id FROM runs ORDER BY rowid DESC').all().map(row => this.get(row.id)); }
  save(value, expectedRevision, event) {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.#db.prepare('SELECT revision FROM runs WHERE id=?').get(value.id);
      requireThat((previous?.revision ?? 0) === expectedRevision, 'Run CAS conflict');
      const run = { ...copy(value), revision: expectedRevision + 1 };
      const last = this.#db.prepare('SELECT seq,data FROM events WHERE run_id=? ORDER BY seq DESC LIMIT 1').get(run.id);
      const record = { ...copy(event), runId: run.id, seq: (last?.seq ?? 0) + 1, timestamp: new Date().toISOString(), previousHash: last ? JSON.parse(last.data).hash : null, stateDigest: digest(run) };
      record.hash = digest(record);
      this.#db.prepare('INSERT INTO runs(id,revision,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,data=excluded.data').run(run.id, run.revision, JSON.stringify(run));
      this.#db.prepare('INSERT INTO events(run_id,seq,data) VALUES(?,?,?)').run(run.id, record.seq, JSON.stringify(record));
      this.#db.exec('COMMIT');
      return copy(run);
    } catch (error) { this.#db.exec('ROLLBACK'); throw error; }
  }
  events(id) { return this.#db.prepare('SELECT data FROM events WHERE run_id=? ORDER BY seq').all(id).map(row => JSON.parse(row.data)); }
  verifyAudit(id) { return this.#validEvents(this.events(id)); }
  #validEvents(events) {
    let previous = null, seq = 0;
    for (const event of events) {
      const { hash, ...body } = event;
      if (event.seq !== ++seq || event.previousHash !== previous || digest(body) !== hash) return false;
      previous = hash;
    }
    return true;
  }
}
