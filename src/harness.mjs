import { randomUUID } from 'node:crypto';
import { hostname, userInfo } from 'node:os';
import { DEMO_SCHEMA, copy, digest, exactKeys, frozenDigest, identifier, knownSchema, operationSchema, requireThat, text, validateOperations } from './model.mjs';
import { DisabledAgentTeams, NotAppliedError } from './adapters.mjs';

const CONTRACT = 'codex-demo-v1', POLICY = 'scoped-demo-v1';
const message = error => String(error?.message ?? error).slice(0, 1000);
const human = () => `local-os:${userInfo().username}`;

export class Harness {
  constructor({ store, backend = new DisabledAgentTeams(), runtime, clock = Date.now }) {
    this.store = store;
    this.backend = backend;
    this.runtime = runtime;
    this.clock = clock;
  }
  #ready() {
    requireThat(this.backend.kind === 'demo-sqlite-v1' && this.backend.verified && this.runtime?.kind === 'demo-process-v1', 'Real adapters disabled; select verified local demo explicitly');
  }
  #save(run, type, actor = 'harness', details = {}) {
    return this.store.save(run, run.revision, { type, actor, ...details });
  }
  #binding(run) {
    const p = run.proposal;
    requireThat(p && frozenDigest(p) === p.digest, 'Proposal digest invalid');
    requireThat(p.review.contentDigest === digest(p.content), 'Review binding invalid');
    requireThat(p.content.contract === CONTRACT && p.content.policy === POLICY && knownSchema(p.content.schema), 'Contract/schema/policy stale');
    requireThat(p.content.backend === this.backend.kind && p.content.runtime === this.runtime.kind && p.content.scope === run.scope, 'Capability/scope stale');
    validateOperations(p.content.operations, p.content.schema);
  }
  #approval(run) {
    this.#binding(run);
    const a = run.approval;
    requireThat(a && a.decision === 'approve' && a.authority === 'demo-local-os' && a.actor.startsWith('local-os:') && a.runId === run.id && a.digest === run.proposal.digest && a.proposalRevision === run.proposal.revision && a.scope === run.scope && a.issuedAt <= this.clock() && a.expiresAt > this.clock() && !run.cancelled, 'Valid unexpired human approval required');
  }
  async #invoke(id, phase, context, expectedRevision = null) {
    let run = this.store.get(id);
    requireThat(expectedRevision === null || run.revision === expectedRevision, 'Stale agent input revision');
    const artifact = { id: randomUUID(), phase, role: phase === 'plan' ? 'planner' : 'assurance', input: copy(context), inputDigest: digest(context), status: 'started' };
    run.artifacts.push(artifact);
    run = this.#save(run, 'agent.started', artifact.role, { artifactId: artifact.id, inputDigest: artifact.inputDigest });
    const originRevision = run.revision;
    try {
      const result = copy(await this.runtime.invoke(phase, copy(context)));
      requireThat(result.identity && result.output && result.identity.role === artifact.role, 'Invalid worker identity/output');
      run = this.store.get(id);
      requireThat(run.revision === originRevision, 'Stale agent result; run changed during invocation');
      Object.assign(run.artifacts.find(a => a.id === artifact.id), { ...result, status: 'finished', outputDigest: digest(result.output) });
      run = this.#save(run, 'agent.finished', artifact.role, { artifactId: artifact.id, outputDigest: digest(result.output), identity: result.identity });
      return { ...result, artifactId: artifact.id, stateRevision: run.revision };
    } catch (error) {
      run = this.store.get(id);
      const stale = run.revision !== originRevision;
      Object.assign(run.artifacts.find(a => a.id === artifact.id), { status: 'failed', error: message(error) });
      this.#save(run, 'agent.failed', artifact.role, { artifactId: artifact.id, error: message(error) });
      if (stale) throw new Error('Stale agent result/failure; newer state retained');
      throw error;
    }
  }
  async plan({ request, scope, operations }) {
    this.#ready();
    text(request, 'request'); identifier(scope);
    const run = this.store.create({ id: randomUUID(), state: 'planning', mode: 'demo', scope, request, proposal: null, proposalRevision: 0, approval: null, owner: null, cancelled: false, artifacts: [], actions: [] });
    return this.#prepare(run.id, request, operations);
  }
  async revise(id, { request, operations }) {
    this.#ready(); text(request, 'request');
    let run = this.store.get(id);
    requireThat(!run.owner && run.actions.every(a => a.status === 'pending') && ['needs_input', 'awaiting_approval', 'approved', 'blocked', 'stale', 'expired', 'rejected'].includes(run.state), 'Cannot revise dispatched or active run; create a new proposal/run');
    run = { ...run, state: 'planning', request, approval: null, proposal: null, cancelled: false, actions: [] };
    this.#save(run, 'proposal.invalidated', human());
    return this.#prepare(id, request, operations);
  }
  async #prepare(id, request, operations) {
    try {
      if (operations !== undefined) validateOperations(operations);
      const schema = operations === undefined ? DEMO_SCHEMA : operationSchema(operations);
      const input = { request, schema, ...(operations === undefined ? {} : { operations }) };
      const planner = await this.#invoke(id, 'plan', input);
      exactKeys(planner.output, ['operations', 'missing']);
      requireThat(Array.isArray(planner.output.missing) && planner.output.missing.every(v => typeof v === 'string'), 'Invalid missing information');
      let run = this.store.get(id);
      requireThat(!run.cancelled && run.state === 'planning', 'Planning cancelled/stale');
      if (planner.output.missing.length) {
        run.state = 'needs_input'; run.missing = planner.output.missing;
        return this.#save(run, 'proposal.needs_input');
      }
      const ops = validateOperations(planner.output.operations, schema);
      const preconditions = ops.filter(o => o.kind === 'update').map(o => {
        const current = this.backend.get(run.scope, o.taskId);
        requireThat(current && current.revision === o.expectedRevision, 'Update target revision missing/stale/outside scope');
        return { taskId: o.taskId, revision: current.revision, payloadDigest: digest(current.payload) };
      });
      const content = { contract: CONTRACT, policy: POLICY, schema, backend: this.backend.kind, runtime: this.runtime.kind, scope: run.scope, request, operations: ops, preconditions };
      run.state = 'reviewing'; this.#save(run, 'review.started');
      const review = await this.#invoke(id, 'review', { content });
      exactKeys(review.output, ['verdict', 'contentDigest', 'findings']);
      requireThat(review.output.verdict === 'pass' && review.output.contentDigest === digest(content) && Array.isArray(review.output.findings) && review.output.findings.length === 0, 'Review blocked, conflicting or stale');
      run = this.store.get(id);
      requireThat(!run.cancelled && run.state === 'reviewing', 'Review cancelled/stale');
      const proposal = { revision: run.proposalRevision + 1, content, review: { artifactId: review.artifactId, contentDigest: review.output.contentDigest, outputDigest: digest(review.output) } };
      proposal.digest = frozenDigest(proposal);
      run.proposalRevision = proposal.revision;
      run.proposal = proposal;
      run.actions = ops.map(op => ({ id: op.id, status: 'pending', key: `${run.id}:${proposal.digest}:${op.id}` }));
      run.state = 'awaiting_approval';
      return this.#save(run, 'proposal.frozen', 'harness', { proposalRevision: proposal.revision, digest: proposal.digest });
    } catch (error) {
      const run = this.store.get(id);
      run.error = message(error);
      if (!run.cancelled) run.state = 'blocked';
      return this.#save(run, 'proposal.blocked', 'harness', { error: run.error });
    }
  }
  decide(id, decision) {
    this.#ready();
    exactKeys(decision, ['decision', 'revision', 'digest', 'expiresIn'], ['decision', 'revision', 'digest']);
    const run = this.store.get(id);
    this.#binding(run);
    requireThat(run.state === 'awaiting_approval' && ['approve', 'reject'].includes(decision.decision), 'Human decision not permitted in current state');
    requireThat(decision.revision === run.proposal.revision && decision.digest === run.proposal.digest, 'Stale approval revision/digest');
    const expiresIn = decision.expiresIn ?? 900;
    requireThat(Number.isSafeInteger(expiresIn) && expiresIn >= 1 && expiresIn <= 3600, 'Invalid approval lifetime (1..3600 seconds)');
    run.approval = { id: randomUUID(), authority: 'demo-local-os', actor: human(), runId: run.id, proposalRevision: decision.revision, digest: decision.digest, scope: run.scope, decision: decision.decision, issuedAt: this.clock(), expiresAt: this.clock() + expiresIn * 1000 };
    run.state = decision.decision === 'approve' ? 'approved' : 'rejected';
    return this.#save(run, `human.${decision.decision}`, human(), { approval: run.approval });
  }
  cancel(id) {
    const run = this.store.get(id);
    requireThat(!['completed', 'rejected', 'cancelled'].includes(run.state), 'Run already finished');
    run.cancelled = true;
    run.approval = null;
    if (run.state !== 'unknown') run.state = 'cancelled';
    return this.#save(run, 'human.cancel', human());
  }
  #preconditions(run) {
    for (const p of run.proposal.content.preconditions) {
      const pending = run.proposal.content.operations.some(op => op.taskId === p.taskId && run.actions.find(a => a.id === op.id).status === 'pending');
      if (!pending) continue;
      const current = this.backend.get(run.scope, p.taskId);
      requireThat(current && current.revision === p.revision && digest(current.payload) === p.payloadDigest, 'Task precondition stale');
    }
  }
  #receipt(run, operation, action, receipt) {
    exactKeys(receipt, ['taskId', 'revision', 'key', 'scope', 'operationDigest']);
    identifier(receipt.taskId);
    requireThat(receipt.key === action.key && receipt.scope === run.scope && receipt.operationDigest === digest(operation) && receipt.revision === (operation.kind === 'create' ? 1 : operation.expectedRevision + 1) && (operation.kind === 'create' || receipt.taskId === operation.taskId), 'Invalid action receipt');
    return copy(receipt);
  }
  async execute(id) {
    this.#ready();
    let run = this.store.get(id);
    requireThat(run.state === 'approved' && !run.owner, 'Human approval required; run already active or finished');
    this.#binding(run);
    if (run.approval?.expiresAt <= this.clock()) { run.state = 'expired'; run.approval = null; return this.#save(run, 'approval.expired'); }
    this.#approval(run);
    const token = randomUUID();
    run.owner = { token, pid: process.pid, host: hostname() }; run.state = 'executing';
    this.#save(run, 'executor.acquired', 'executor', { owner: run.owner });
    for (const operation of run.proposal.content.operations) {
      run = this.store.get(id);
      requireThat(run.owner?.token === token, 'Executor fenced');
      if (run.cancelled) break;
      if (run.approval?.expiresAt <= this.clock()) { run.state = 'expired'; run.approval = null; this.#save(run, 'approval.expired'); break; }
      this.#approval(run);
      try { this.#preconditions(run); }
      catch (error) { run.state = 'stale'; run.approval = null; run.error = message(error); this.#save(run, 'precondition.stale'); break; }
      const action = run.actions.find(a => a.id === operation.id);
      requireThat(action.status === 'pending', 'Action already committed; reconciliation required');
      action.status = 'committed';
      // This durable commitment is the cancellation boundary, before any side effect.
      this.#save(run, 'action.committed', 'executor', { operationId: operation.id, key: action.key, approvalId: run.approval.id, ownerToken: token });
      let receipt, failure;
      try { receipt = this.#receipt(run, operation, action, await this.backend.apply(run.scope, copy(operation), action.key)); }
      catch (error) { failure = error; }
      run = this.store.get(id);
      requireThat(run.owner?.token === token, 'Executor fenced after dispatch; reconcile outcome');
      const savedAction = run.actions.find(a => a.id === operation.id);
      if (failure) {
        savedAction.status = failure instanceof NotAppliedError ? 'failed' : 'unknown';
        savedAction.error = message(failure);
        run.state = savedAction.status === 'unknown' ? 'unknown' : 'failed';
      } else { savedAction.status = 'acknowledged'; savedAction.receipt = receipt; }
      this.#save(run, failure ? 'action.error' : 'action.acknowledged', 'executor', { operationId: operation.id, outcome: savedAction.status, ...(receipt ? { receipt } : { error: message(failure) }) });
      if (failure) break;
    }
    run = this.store.get(id);
    requireThat(run.owner?.token === token, 'Executor fenced');
    run.owner = null;
    if (run.state === 'executing') run.state = 'verifying';
    this.#save(run, 'executor.released', 'executor');
    return this.verify(id);
  }
  async verify(id) {
    this.#ready();
    let run = this.store.get(id);
    this.#binding(run);
    requireThat(!run.owner, 'Executor alive/unfenced; verification cannot take over');
    if (run.actions.every(a => ['pending', 'failed'].includes(a.status))) return run;
    const evidence = run.actions.filter(a => a.status !== 'pending').map(action => {
      const op = run.proposal.content.operations.find(o => o.id === action.id);
      let actual = null, expectedStatus = action.status === 'failed' ? 'failed' : 'unknown', error = null;
      if (action.receipt) {
        try {
          this.#receipt(run, op, action, action.receipt);
          actual = this.backend.get(run.scope, action.receipt.taskId);
          expectedStatus = actual ? (actual.revision === action.receipt.revision && digest(actual.payload) === digest(op.payload) ? 'verified' : 'mismatch') : 'unverified';
        } catch (failure) { expectedStatus = 'unverified'; error = message(failure); }
      }
      return { id: action.id, expected: op.payload, receipt: action.receipt ?? null, actual, expectedStatus, dispatchStatus: action.status, error };
    });
    let verifierError = null, verifiedStateRevision = null;
    try {
      const workerEvidence = evidence.map(({ expectedStatus, ...value }) => value);
      const verification = await this.#invoke(id, 'verify', { evidence: workerEvidence }, run.revision);
      verifiedStateRevision = verification.stateRevision;
      exactKeys(verification.output, ['evidenceDigest', 'results']);
      requireThat(verification.output.evidenceDigest === digest(workerEvidence) && Array.isArray(verification.output.results) && verification.output.results.length === evidence.length, 'Verification evidence stale/incomplete');
      const seen = new Set();
      for (const result of verification.output.results) {
        exactKeys(result, ['id', 'status']);
        requireThat(!seen.has(result.id) && evidence.some(e => e.id === result.id && e.expectedStatus === result.status), 'Verifier conflict with deterministic read-back');
        seen.add(result.id);
      }
    } catch (error) {
      if (/Stale agent|CAS conflict/.test(message(error))) throw error;
      verifierError = message(error);
    }
    run = this.store.get(id);
    requireThat(verifiedStateRevision === null || run.revision === verifiedStateRevision, 'Stale verification result');
    requireThat(!run.owner, 'Executor acquired during verification');
    for (const e of evidence) {
      const action = run.actions.find(a => a.id === e.id);
      action.status = verifierError && e.expectedStatus === 'verified' ? 'unverified' : e.expectedStatus;
      action.verification = e;
    }
    run.verifierError = verifierError;
    const statuses = run.actions.map(a => a.status);
    if (statuses.includes('unknown') || statuses.includes('committed')) run.state = 'unknown';
    else if (statuses.includes('mismatch')) run.state = 'verification_failed';
    else if (verifierError || statuses.includes('unverified')) run.state = 'unverified';
    else if (statuses.every(s => s === 'verified')) run.state = 'completed';
    else if (statuses.includes('verified')) run.state = 'partial';
    return this.#save(run, 'verification.finished', 'assurance', { state: run.state, verifierError });
  }
  async recover(id) {
    this.#ready();
    let run = this.store.get(id);
    this.#binding(run);
    if (run.owner) {
      requireThat(run.owner.host === hostname() && Number.isSafeInteger(run.owner.pid) && run.owner.pid > 0, 'Cannot prove old executor fenced');
      try { process.kill(run.owner.pid, 0); throw new Error('Old executor still alive; no takeover'); }
      catch (error) { requireThat(error.code === 'ESRCH', 'Old executor alive or cannot be proven fenced'); }
      run.owner = null;
    }
    if (run.actions.every(a => a.status === 'pending')) {
      run.owner = null; run.approval = null; run.state = 'blocked';
      run.error = 'Recovered before dispatch commitment; revise and obtain fresh approval';
      return this.#save(run, 'recovery.no_commitment', 'harness');
    }
    for (const action of run.actions.filter(a => ['committed', 'unknown'].includes(a.status))) {
      const op = run.proposal.content.operations.find(o => o.id === action.id);
      try {
        const receipt = this.backend.findReceipt(run.scope, action.key);
        requireThat(receipt, 'No authoritative correlation receipt');
        action.receipt = this.#receipt(run, op, action, receipt);
        action.status = 'acknowledged';
      } catch (error) { action.status = 'unknown'; action.error = message(error); }
    }
    this.#save(run, 'recovery.reconciled', 'harness');
    return this.verify(id);
  }
}
