import { createHash, randomUUID } from 'node:crypto';
import { hostname, userInfo } from 'node:os';
import { DatabaseSync } from 'node:sqlite';

const must = (condition, message) => { if (!condition) throw new Error(message); };
const json = JSON.stringify;
const clone = structuredClone;
const hash = value => createHash('sha256').update(json(value)).digest('hex');
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const keys = (value, names) => value && Object.getPrototypeOf(value) === Object.prototype
  && Object.keys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
const owner = () => ({ pid: process.pid, host: hostname(), token: randomUUID() });
const operator = () => 'local-os:' + userInfo().username;
const proposalDigest = ({ project, request, revision, operations, snapshotDigest }) =>
  hash({ project, request, revision, operations, snapshotDigest });
const normalizedTitle = title => title.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
function teamSnapshot(tasks) {
  return tasks.map(({ id, title, description, status, revision }) => ({ id, title, description, status, revision }))
    .sort((left, right) => left.id.localeCompare(right.id));
}

function approved(run, now) {
  must(run.approval?.decision === 'approve' && run.approval.runId === run.id
    && run.approval.project === run.project && run.approval.revision === run.proposal.revision
    && run.approval.digest === run.proposal.digest && proposalDigest(run.proposal) === run.proposal.digest,
  'Human approval for the exact proposal is required');
  must(run.approval.expiresAt > now, 'Human approval expired');
}

export class Store {
  #db;
  constructor(path, { clock = Date.now } = {}) {
    this.clock = clock;
    this.#db = new DatabaseSync(path);
    this.#db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY) STRICT;
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        revision INTEGER NOT NULL, body TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS events (
        seq INTEGER PRIMARY KEY, run TEXT NOT NULL REFERENCES runs(id), revision INTEGER NOT NULL,
        event TEXT NOT NULL, at INTEGER NOT NULL, detail TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id),
        run TEXT NOT NULL REFERENCES runs(id), operation TEXT NOT NULL, title TEXT NOT NULL,
        description TEXT NOT NULL, UNIQUE(run, operation)
      ) STRICT;
    `);
  }
  close() { this.#db.close(); }
  #transaction(fn) {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.#db.exec('COMMIT');
      return result;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }
  #event(run, event, detail) {
    this.#db.prepare('INSERT INTO events(run, revision, event, at, detail) VALUES (?, ?, ?, ?, ?)')
      .run(run.id, run.revision, event, this.clock(), json(detail));
  }
  addProject(id) {
    must(isId(id), 'Invalid project ID');
    this.#db.prepare('INSERT INTO projects(id) VALUES (?) ON CONFLICT DO NOTHING').run(id);
    return { id };
  }
  projects() { return this.#db.prepare('SELECT id FROM projects ORDER BY id').all(); }
  project(id) {
    must(isId(id) && this.#db.prepare('SELECT 1 FROM projects WHERE id = ?').get(id), 'Select an existing project');
    return id;
  }
  tasks(project) {
    return this.#db.prepare('SELECT id, title, description FROM tasks WHERE project = ? ORDER BY rowid')
      .all(this.project(project)).map(row => ({ ...row }));
  }
  receipt(runId, project, operation) {
    const row = this.#db.prepare('SELECT id, title, description FROM tasks WHERE run = ? AND project = ? AND operation = ?')
      .get(runId, project, operation);
    return row ? { ...row } : null;
  }
  show(id) {
    const row = this.#db.prepare('SELECT body FROM runs WHERE id = ?').get(id ?? '');
    must(row, 'Unknown run');
    return JSON.parse(row.body);
  }
  runs(project) {
    return this.#db.prepare('SELECT body FROM runs WHERE project = ? ORDER BY rowid DESC').all(this.project(project))
      .map(({ body }) => { const { id, revision, state, proposal } = JSON.parse(body); return { id, revision, state, proposalRevision: proposal?.revision }; });
  }
  audit(id) {
    this.show(id);
    return this.#db.prepare('SELECT seq, revision, event, at, detail FROM events WHERE run = ? ORDER BY seq')
      .all(id).map(row => ({ ...row, detail: JSON.parse(row.detail) }));
  }
  start(project, request, backend = 'local') {
    const run = {
      id: randomUUID(), project: this.project(project), backend, request, revision: 1, proposalRevision: 1,
      state: 'planning', proposal: null, approval: null, owner: owner(), agents: [], actions: []
    };
    return this.#transaction(() => {
      this.#db.prepare('INSERT INTO runs VALUES (?, ?, ?, ?)').run(run.id, run.project, run.revision, json(run));
      this.#event(run, 'run.started', { project, actor: operator() });
      return run;
    });
  }
  save(run, event, detail = {}) {
    return this.#transaction(() => this.#save(run, event, detail));
  }
  #save(run, event, detail) {

    if (run.backend === 'native-team' && ['execute.claimed', 'recovery.claimed'].includes(event)) {
      const active = this.#db.prepare(`
        SELECT 1 FROM runs WHERE project = ? AND id <> ?
          AND json_extract(body, '$.owner.token') IS NOT NULL
          AND json_extract(body, '$.state') IN ('executing', 'verifying')
      `).get(run.project, run.id);
      must(!active, 'Another run is writing or verifying tasks in this Team');
    }
    const next = { ...run, revision: run.revision + 1 };
    const result = this.#db.prepare('UPDATE runs SET revision = ?, body = ? WHERE id = ? AND revision = ?')
      .run(next.revision, json(next), run.id, run.revision);
    must(result.changes === 1, 'Stale run revision');
    this.#event(next, event, detail);
    return next;
  }
  writeTask(id, token, operationId) {
    return this.#transaction(() => {
      const run = this.show(id);
      must(run.state === 'executing' && run.owner?.token === token, 'Execution ownership changed');
      approved(run, this.clock());
      const action = run.actions.find(row => row.id === operationId);
      const operation = run.proposal.operations.find(row => row.id === operationId);
      must(action?.status === 'committed' && operation, 'Operation has no active dispatch commitment');
      const taskId = randomUUID();
      this.#db.prepare('INSERT INTO tasks(id, project, run, operation, title, description) VALUES (?, ?, ?, ?, ?, ?)')
        .run(taskId, run.project, id, operationId, operation.title, operation.description);
      action.taskId = taskId;
      action.status = 'written';
      return this.#save(run, 'action.written', { operationId, taskId });
    });
  }
}

function plannedOperations(output) {
  must(keys(output, ['tasks']) && Array.isArray(output.tasks) && output.tasks.length > 0 && output.tasks.length <= 20,
    'Planner must return 1 to 20 tasks');
  const operations = output.tasks.map((task, index) => {
    must(keys(task, ['title', 'description']) && isText(task.title, 200) && isText(task.description, 1500),
      'Invalid planner task. Only title and description are supported');
    return { id: 'task-' + (index + 1), title: task.title.trim(), description: task.description.trim() };
  });
  must(new Set(operations.map(row => normalizedTitle(row.title))).size === operations.length, 'Duplicate task title');
  return operations;
}
const exactIds = (actual, expected) => Array.isArray(actual) && actual.length === expected.length
  && new Set(actual).size === expected.length && expected.every(id => actual.includes(id));

function canRecover(currentOwner) {
  must(currentOwner.host === hostname(), 'Cannot verify the owner on another host');
  try {
    process.kill(currentOwner.pid, 0);
  } catch (error) {
    if (error.code === 'ESRCH') return;
    throw new Error('Run owner liveness is unknown');
  }
  throw new Error('Run owner is still active');
}

export class Harness {
  constructor(store, agents, { backend, approvalActor = operator, review = false } = {}) {
    this.store = store;
    this.agents = agents;
    this.backend = backend;
    this.backendKind = backend ? 'native-team' : 'local';
    this.approvalActor = approvalActor;
    this.review = review;
  }
  #show(id) {
    const run = this.store.show(id);
    must((run.backend ?? 'local') === this.backendKind, 'Use the harness mode that owns this run');
    return run;
  }
  async #agent(run, role, input) {
    const entry = { role, id: randomUUID(), status: 'running', startedAt: this.store.clock() };
    run = this.store.save({ ...run, agents: [...run.agents, entry] }, 'agent.started', { role, id: entry.id });
    let output;
    try {
      const result = await this.agents.run({ role, input: clone(input) });
      must(isText(result?.id, 200) && !run.agents.some(row => row.executionId === result.id), 'Invalid or repeated execution ID');
      must(result.output && json(result.output)?.length <= 65_536, 'Invalid agent output');
      output = clone(result.output);
      Object.assign(entry, { status: 'received', executionId: result.id, output });
    } catch (error) {
      entry.status = 'failed';
      entry.error = error?.code === 'MISSING_DSH_CREDENTIAL'
        ? 'DeepSeek SDK requires DEEPSEEK_API_KEY in the launching environment'
        : 'Agent execution failed';
    }
    entry.finishedAt = this.store.clock();
    run = this.store.save(run, 'agent.' + entry.status, {
      role, id: entry.id, executionId: entry.executionId, error: entry.error
    });
    return { run, output };
  }

  async plan(project, request, tasks) {
    must(isText(request, 6000), 'Enter a request up to 6000 characters');
    const operations = this.backend ? plannedOperations({ tasks }) : undefined;
    const run = this.store.start(project, request.trim(), this.backendKind);
    return this.backend ? this.#submit(run, operations) : this.#makeProposal(run);
  }
  async revise(id, request, tasks) {
    const run = this.#show(id);
    must(!run.owner && run.actions.every(row => row.status === 'pending')
      && ['awaiting_approval', 'approved', 'rejected', 'cancelled', 'blocked', 'stale', 'needs_revision'].includes(run.state), 'Run cannot be revised');
    must(isText(request, 6000), 'Enter a revised request up to 6000 characters');

    const reviewCount = (run.reviewCount ?? 0);
    const newCycle = ['awaiting_approval', 'approved', 'rejected', 'cancelled', 'stale'].includes(run.state);
    if (this.backend && this.review && !newCycle) must(reviewCount < 2, 'Review limit reached. Start a new run.');
    const operations = this.backend ? plannedOperations({ tasks }) : undefined;
    const revised = this.store.save({
      ...run, reviewCount: newCycle ? 0 : reviewCount, state: 'planning', owner: owner(), request: request.trim(), proposalRevision: run.proposalRevision + 1,
      approval: null, proposal: null, actions: [], error: null

    }, 'proposal.revised', { actor: this.approvalActor() });
    return this.backend ? this.#submit(revised, operations) : this.#makeProposal(revised);
  }
  async #submit(run, operations) {
    try {
      const snapshot = teamSnapshot(await this.backend.list(run.project));
      const existing = new Set(snapshot.map(row => normalizedTitle(row.title)));
      must(!operations.some(row => existing.has(normalizedTitle(row.title))), 'A proposed task title already exists in this Team');
      if (this.review) {
        const reviewCount = (run.reviewCount ?? 0) + 1;
        run = this.store.save({ ...run, state: 'reviewing', reviewCount }, 'review.started', { round: reviewCount });
        const review = await this.#agent(run, 'reviewer', {
          request: run.request, operations, tasks: snapshot.slice(-50)
        });
        run = review.run;
        if (!review.output) return this.#block(run, 'Native reviewer unavailable. Use the baseline Team preset or start a new run.');
        must(keys(review.output, ['approved', 'feedback']) && typeof review.output.approved === 'boolean'
          && typeof review.output.feedback === 'string' && review.output.feedback.length <= 1500
          && (review.output.approved || review.output.feedback.trim()), 'Invalid reviewer response');
        if (!review.output.approved) {
          const { feedback } = review.output;
          const state = reviewCount < 2 ? 'needs_revision' : 'blocked';
          return this.store.save({ ...run, state, owner: null, error: feedback }, 'review.requested_revision', { feedback, reviewCount });
        }
      }
      const proposal = { project: run.project, request: run.request, revision: run.proposalRevision,
        operations, snapshotDigest: hash(snapshot) };
      proposal.digest = proposalDigest(proposal);
      return this.store.save({ ...run, snapshot, proposal, owner: null, state: 'awaiting_approval',
        actions: operations.map(({ id }) => ({ id, status: 'pending' })) },
      'proposal.frozen', { revision: proposal.revision, digest: proposal.digest, snapshotDigest: proposal.snapshotDigest });
    } catch (error) {
      if (error.message === 'Stale run revision') throw error;
      return this.#block(run, error.message);
    }
  }
  async #makeProposal(run) {
    let feedback = '';
    try {
      const tasks = (this.backend ? await this.backend.list(run.project) : this.store.tasks(run.project)).slice(-50);
      for (let round = 1; round <= 3; round++) {
        const planner = await this.#agent(run, 'planner', { project: run.project, request: run.request, tasks, feedback });
        run = planner.run;
        must(planner.output, run.agents.at(-1).error);
        const operations = plannedOperations(planner.output);
        run = this.store.save({ ...run, state: 'reviewing' }, 'review.started', { round });
        const reviewer = await this.#agent(run, 'reviewer', { request: run.request, operations, tasks });
        run = reviewer.run;
        must(reviewer.output, run.agents.at(-1).error);
        const result = reviewer.output;
        must(keys(result, ['approved', 'feedback']) && typeof result.approved === 'boolean'
          && typeof result.feedback === 'string' && result.feedback.length <= 1500
          && (result.approved || result.feedback.trim()), 'Invalid reviewer response');
        if (result.approved) {
          const proposal = { project: run.project, request: run.request, revision: run.proposalRevision, operations };
          proposal.digest = proposalDigest(proposal);
          return this.store.save({
            ...run, state: 'awaiting_approval', owner: null, proposal, actions: operations.map(({ id }) => ({ id, status: 'pending' }))
          }, 'proposal.frozen', { round, digest: proposal.digest, revision: proposal.revision });
        }
        feedback = result.feedback;
        run = this.store.save({ ...run, state: 'planning' }, 'review.requested_revision', { round, feedback });
      }
      return this.#block(run, 'Reviewer did not accept within three rounds');
    } catch (error) {
      if (error.message === 'Stale run revision') throw error;
      return this.#block(run, error.message);
    }
  }
  #block(run, error) {
    return this.store.save({ ...run, state: 'blocked', owner: null, error }, 'run.blocked', { error });
  }
  decide(id, revision, digest, decision) {
    const run = this.#show(id);
    must(run.state === 'awaiting_approval' && ['approve', 'reject'].includes(decision), 'Proposal does not await a human decision');
    must(revision === run.proposal.revision && digest === run.proposal.digest, 'Proposal revision or digest changed');
    const issuedAt = this.store.clock();
    const approval = { id: randomUUID(), runId: id, project: run.project, revision, digest, decision,
      actor: this.approvalActor(), issuedAt, expiresAt: issuedAt + 3_600_000 };
    return this.store.save({ ...run, approval, state: decision === 'approve' ? 'approved' : 'rejected' },
      'human.' + decision, approval);
  }
  cancel(id) {
    const run = this.#show(id);
    must(!run.owner && ['awaiting_approval', 'approved', 'blocked', 'rejected', 'needs_revision', 'stale'].includes(run.state)
      && run.actions.every(row => row.status === 'pending'), 'Run cannot be cancelled after dispatch or while active');
    return this.store.save({ ...run, approval: null, state: 'cancelled' }, 'human.cancel', { actor: this.approvalActor() });
  }
  async execute(id) {
    let run = this.#show(id);
    must(run.state === 'approved' && !run.owner, 'Human approval required or run already active');
    approved(run, this.store.clock());
    run = this.store.save({ ...run, state: 'executing', owner: owner() }, 'execute.claimed');
    const operations = run.proposal.operations;
    if (this.backend) {
      let snapshot;
      try {
        snapshot = teamSnapshot(await this.backend.list(run.project));
      } catch {
        return this.#block({ ...run, approval: null }, 'Cannot confirm current Team context. Revise before retrying.');
      }
      if (hash(snapshot) !== run.proposal.snapshotDigest) {
        return this.store.save({ ...run, state: 'stale', owner: null, approval: null,
          error: 'Team context changed. Revise and request approval again.' }, 'proposal.context_changed');
      }
    } else {
      const execution = await this.#agent(run, 'executor', { operations, digest: run.proposal.digest });
      run = execution.run;
      if (!execution.output) return this.#block(run, run.agents.at(-1).error);
      if (!keys(execution.output, ['operationIds']) || !exactIds(execution.output.operationIds, operations.map(row => row.id))) {
        return this.#block(run, 'Executor did not confirm the exact approved operations');
      }
    }
    for (const operation of operations) {
      const actions = clone(run.actions);
      const action = actions.find(row => row.id === operation.id);
      if (run.approval.expiresAt <= this.store.clock()) {
        return this.#verify(this.store.save({ ...run, error: 'Human approval expired' }, 'approval.expired'));
      }
      action.status = 'committed';
      run = this.store.save({ ...run, actions }, 'action.committed', { operationId: action.id, approvalId: run.approval.id });
      try {
        if (this.backend) {
          const current = this.#show(id);
          must(current.owner?.token === run.owner.token && current.state === 'executing'
            && current.actions.some(row => row.id === action.id && row.status === 'committed'), 'Dispatch commitment changed');
          approved(current, this.store.clock());
          const task = await this.backend.create(current.project, operation);
          must(isText(task?.id, 200) && !current.actions.some(row => row.taskId === task.id),
            'Task backend did not return a distinct receipt ID');
          const written = current.actions.find(row => row.id === action.id);
          written.status = 'written';
          written.taskId = task.id;
          run = this.store.save(current, 'action.written', { operationId: action.id, taskId: task.id });
        } else {
          run = this.store.writeTask(id, run.owner.token, action.id);
        }
      } catch {
        const persisted = this.store.show(id);
        if (persisted.owner?.token !== run.owner.token) throw new Error('Execution ownership changed');
        const pending = persisted.actions.find(row => row.id === action.id);
        if (pending.status === 'committed') pending.status = 'uncertain';
        run = this.store.save({ ...persisted, error: 'Task write did not return a confirmed outcome' },
          'action.uncertain', { operationId: action.id });
        break;
      }
    }
    return this.#verify(run);
  }
  async #verify(run) {
    run = this.store.save({ ...run, state: 'verifying' }, 'verification.started');
    const expected = run.proposal.operations;
    const actions = clone(run.actions);
    const tasks = [];
    const observations = new Map();
    for (const action of actions) {
      if (action.status === 'pending') continue;
      let task;
      try {
        task = this.backend
          ? action.taskId ? await this.backend.get(run.project, action.taskId) : null
          : this.store.receipt(run.id, run.project, action.id);
      } catch {
        return this.store.save({ ...run, owner: null, state: 'unverified', error: 'Receipt read failed' },
          'verification.read_failed', { operationId: action.id });
      }
      if (task) observations.set(action.id, task);
      const operation = expected.find(row => row.id === action.id);
      if (!task) {
        action.status = 'uncertain';
      } else {
        const matches = (!this.backend || (task.id === action.taskId && task.status !== 'deleted'))
          && task.title === operation.title && task.description === operation.description;
        action.status = matches ? (this.backend ? 'verified' : 'written') : 'mismatch';
        if (!this.backend) action.taskId = task.id;
        if (action.status === 'written') tasks.push({ id: action.id, observed: task, expected: operation });
      }
    }
    if (tasks.length) {
      const verification = await this.#agent(run, 'verifier', { project: run.project, tasks });
      run = verification.run;
      if (keys(verification.output, ['verifiedIds']) && exactIds(verification.output.verifiedIds, tasks.map(row => row.id))) {
        for (const action of actions) if (action.status === 'written') action.status = 'verified';
      }
    }
    const status = name => actions.some(row => row.status === name);
    const evidence = actions.map(({ id, taskId, status }) => ({ id, taskId, status, observed: observations.get(id) }));
    let state = 'blocked';
    if (actions.every(row => row.status === 'verified')) state = 'completed';
    else if (status('written') || status('mismatch')) state = 'unverified';
    else if (status('verified')) state = 'partial';
    else if (status('uncertain')) state = 'uncertain';
    return this.store.save({ ...run, actions, state, owner: null, verification: evidence },
      'verification.finished', { state, evidence });
  }
  async recover(id) {
    let run = this.#show(id);
    if (run.owner) {
      canRecover(run.owner);
      run.agents = run.agents.map(row => row.status === 'running'
        ? { ...row, status: 'interrupted', finishedAt: this.store.clock() } : row);
    }
    if (!run.proposal) {
      return run.owner ? this.#block(run, 'Interrupted before proposal. Revise to continue.') : run;
    }
    const hasDispatch = run.actions.some(row => row.status !== 'pending');
    if (!hasDispatch) {
      return run.owner ? this.#block({ ...run, approval: null }, 'Interrupted before dispatch. Revise to continue.') : run;
    }
    if (run.state === 'completed') return run;
    run = this.store.save({ ...run, state: 'verifying', owner: owner() }, 'recovery.claimed');
    return this.#verify(run);
  }
}
