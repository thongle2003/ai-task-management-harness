import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, nativeRoot, verifyWorkerScope, requestNativeApproval, nativeTeamBackend } from '../src/native.mjs';

test('child callers are denied and each root gets its own project key', () => {
  const lead = { id: 'native-root-1' };
  const other = { id: 'native-root-2' };
  const ctx = { subagents: { rootOf: agent => agent.id === 'child' ? lead : agent } };
  assert.notEqual(nativeRoot(ctx, lead).project, nativeRoot(ctx, other).project);
  assert.throws(() => nativeRoot(ctx, { id: 'child' }), /root/i);
});

test('the worker scope is checked for callable tools before starting a child', async () => {
  let released = false;
  const ctx = {
    agentPresets: { acquireScope: async () => ({ key: 'worker', async [Symbol.asyncDispose]() { released = true; } }) },
    tools: { getAll: key => key === 'worker' ? [{ name: 'team_task_create' }] : [] }
  };
  await assert.rejects(() => verifyWorkerScope(ctx, 'worker'), /tools/i);
  assert.equal(released, true);
});

test('only an explicit native grant can approve the named revision and digest', async () => {
  const request = [];
  let answer = 'Approve this proposal';
  const ctx = { userQuestions: { async ask(data) {
    request.push(data);
    if (answer === undefined) throw new Error('No answerer available');
    return { answers: [{ id: data.questions[0].id, selected: [answer] }] };
  } } };
  const run = { id: 'run-1', project: 'team-login', state: 'awaiting_approval', proposal: {
    revision: 3, digest: 'abc', operations: [{ title: 'Task', description: 'Reviewed detail\n![remote image](https://example.com/logo.png)\n`' }]
  } };
  const exec = { agent: { id: 'root' }, callId: 'call-1', signal: new AbortController().signal };
  await assert.rejects(() => requestNativeApproval(ctx, exec, run, 2, 'abc'), /proposal/i);
  assert.equal(request.length, 0);
  assert.equal(await requestNativeApproval(ctx, exec, run, 3, 'abc'), 'approve');
  assert.match(request[0].questions[0].detail, /^ {4}Reviewed detail$/m);
  assert.match(request[0].questions[0].detail, /^ {4}!\[remote image\]/m);
  assert.match(request[0].questions[0].detail, /team-login/);
  answer = undefined;
  await assert.rejects(() => requestNativeApproval(ctx, exec, run, 3, 'abc'), /available/i);
  answer = 'Reject this proposal';
  assert.equal(await requestNativeApproval(ctx, exec, run, 3, 'abc'), 'reject');
  answer = 'Other';
  await assert.rejects(() => requestNativeApproval(ctx, exec, run, 3, 'abc'), /explicit/i);
});

test('the native backend is bound to the root and maps only verified task fields', async () => {
  const lead = { id: 'native-root-1' };
  const calls = [];
  const ctx = { subagents: { rootOf: agent => agent }, agentTeams: {
    isEnabled: agent => agent === lead,
    listTasks: agent => [{ id: 'task-1', subject: agent.id, description: 'Detail', status: 'in_progress', revision: 3 }],
    async createTask(agent, request) { calls.push({ agent, request }); return { id: 'task-1', ...request }; },
    getTask() { const error = new Error('Missing'); error.code = 'TEAM_TASK_NOT_FOUND'; throw error; }
  } };
  const { project } = nativeRoot(ctx, lead);
  const backend = nativeTeamBackend(ctx, { agent: lead }, project);
  assert.deepEqual(await backend.list(project), [{ id: 'task-1', title: 'native-root-1', description: 'Detail', status: 'in_progress', revision: 3 }]);
  assert.deepEqual(await backend.create(project, { title: 'Title', description: 'Detail', priority: 'ignored' }),
    { id: 'task-1', title: 'Title', description: 'Detail' });
  assert.deepEqual(calls, [{ agent: lead, request: { subject: 'Title', description: 'Detail' } }]);
  assert.equal(await backend.get(project, 'task-99'), null);
  await assert.rejects(() => backend.list('different-team'), /project/i);
});


test('broker advertises structured proposals and inspects the active agent tool scope', async () => {
  const root = { id: 'root-login' };
  let registered;
  let scopedTools;
  let onCreated;
  let activePreset = 'task-harness-native';
  const restricted = [];
  const ctx = {
    effect: configure => configure(),
    on(event, handler) { assert.equal(event, 'agent/created'); onCreated = handler; },
    agentPresets: { presetForSession: () => activePreset },
    tools: {
      restrict: () => assert.fail('Broker must restrict the agent scope, not the preset scope'),
      register: () => assert.fail('Broker must register in the agent scope'),
      definitions(scope) {
        assert.equal(scope, root);
        return scopedTools;
      }
    },
    subagents: { rootOf: agent => agent },
    agentTeams: { isEnabled: agent => agent === root }
  };
  root.session = { id: root.id };
  root.ctx = {
    tools: {
      restrict: filter => { restricted.push(filter); return () => {}; },
      register: (tool, options) => {
        assert.equal(options.when({ agent: root }), true);
        registered = tool;
        scopedTools = [tool];
        return () => {};
      }
    }
  };
  apply(ctx, { mode: 'broker', review: true });
  assert.equal(registered, undefined);
  await onCreated({ agent: root });
  assert.deepEqual(restricted, [{ allow: [] }]);
  const { project } = nativeRoot(ctx, root);
  assert.deepEqual(await registered.execute({ action: 'scope' }, { agent: root }), {
    project, teamSessionId: root.id, teamEnabled: true, reviewEnabled: true
  });
  assert.deepEqual(registered.parameters.properties.tasks.items.required, ['title', 'description']);
  await assert.rejects(() => registered.execute({ action: 'plan', project, request: 'Login' }, { agent: root }),
    /proposed tasks/i);
  await assert.rejects(() => registered.execute({ action: 'scope', project }, { agent: root }), /arguments/i);
  scopedTools = [registered, { name: 'team_task_create' }];
  await assert.rejects(() => registered.execute({ action: 'scope' }, { agent: root }), /tool scope/i);
  scopedTools = [registered];
  activePreset = 'standard';
  await assert.rejects(() => registered.execute({ action: 'scope' }, { agent: root }), /preset/i);
  activePreset = 'task-harness-native';
  scopedTools = [];
  await assert.rejects(() => registered.execute({ action: 'scope' }, { agent: root }), /tool scope/i);
});
