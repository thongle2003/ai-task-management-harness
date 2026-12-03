import { createHash } from 'node:crypto';

export const DEMO_SCHEMA = Object.freeze({ id: 'demo-task-v1', fields: ['title', 'description', 'status'], statuses: ['todo', 'doing', 'done'] });
export const TEAM_SCHEMA = Object.freeze({ id: 'demo-task-v2', fields: ['title', 'description', 'status', 'assignee', 'requirements'], required: ['title', 'description', 'status'], statuses: ['todo', 'doing', 'done'] });
export const knownSchema = schema => [DEMO_SCHEMA, TEAM_SCHEMA].some(candidate => digest(candidate) === digest(schema));
export const operationSchema = operations => operations?.some(op => Object.hasOwn(op?.payload ?? {}, 'assignee') || Object.hasOwn(op?.payload ?? {}, 'requirements')) ? TEAM_SCHEMA : DEMO_SCHEMA;
export function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}
export function exactKeys(value, allowed, required = allowed) {
  requireThat(value && Object.getPrototypeOf(value) === Object.prototype, 'Expected plain object');
  requireThat(Object.keys(value).every(k => allowed.includes(k)), 'Unsupported field');
  requireThat(required.every(k => Object.hasOwn(value, k)), 'Missing field');
}
export function text(value, name, max = 8000) {
  requireThat(typeof value === 'string' && value.trim().length > 0 && value.length <= max, `Invalid ${name}`);
  return value;
}
export function identifier(value) {
  requireThat(typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value), 'Invalid identifier/scope');
  return value;
}
export function canonical(value) {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  requireThat(value && Object.getPrototypeOf(value) === Object.prototype, 'Non-JSON value');
  return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}
export const digest = value => createHash('sha256').update(canonical(value)).digest('hex');
export const copy = value => JSON.parse(canonical(value));
export function validateOperations(operations, schema = operationSchema(operations)) {
  requireThat(knownSchema(schema), 'Unsupported demo schema');
  requireThat(Array.isArray(operations) && operations.length > 0 && operations.length <= 20, 'Expected 1..20 operations');
  const ids = new Set(), targets = new Set();
  for (const op of operations) {
    requireThat(['create', 'update'].includes(op?.kind), 'Unsupported operation');
    exactKeys(op, op.kind === 'create' ? ['id', 'kind', 'payload'] : ['id', 'kind', 'payload', 'taskId', 'expectedRevision']);
    identifier(op.id);
    requireThat(!ids.has(op.id), 'Duplicate operation ID');
    ids.add(op.id);
    exactKeys(op.payload, schema.fields, schema.required ?? schema.fields);
    text(op.payload.title, 'title', 300);
    requireThat(typeof op.payload.description === 'string' && op.payload.description.length <= 8000, 'Invalid description');
    requireThat(DEMO_SCHEMA.statuses.includes(op.payload.status), 'Invalid status');
    if (Object.hasOwn(op.payload, 'assignee')) identifier(op.payload.assignee);
    if (Object.hasOwn(op.payload, 'requirements')) {
      const ids = op.payload.requirements;
      requireThat(Array.isArray(ids) && ids.length <= 50 && ids.every(id => typeof id === 'string' && /^(?:FR|NFR|MTR|SR)-\d{2}$/.test(id)) && new Set(ids).size === ids.length, 'Invalid requirement IDs');
    }
    if (op.kind === 'update') {
      identifier(op.taskId);
      requireThat(Number.isSafeInteger(op.expectedRevision) && op.expectedRevision > 0, 'Invalid task revision');
      requireThat(!targets.has(op.taskId), 'Dependent updates to the same task are unsupported');
      targets.add(op.taskId);
    }
  }
  requireThat(canonical(operations).length <= 100_000, 'Operations too large');
  return copy(operations);
}
export function frozenDigest(proposal) {
  const { digest: ignored, ...body } = proposal;
  return digest(body);
}
