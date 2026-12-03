import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const inject = ['agentPresets'];

export async function apply(ctx) {
  const brokerPreset = 'task-management-team';
  const workerPreset = 'task-management-reviewer';
  const pluginModule = new URL('./native.mjs', import.meta.url).href;
  const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : join(homedir(), '.dsh');
  const dbPath = join(home, 'task-management-harness', 'native.sqlite');
  const unregisterWorker = await ctx.agentPresets.register({
    id: workerPreset,
    name: 'Task Management Reviewer',
    description: 'Review-only preset for task proposals.',
    plugins: [{ id: workerPreset, name: pluginModule, config: { mode: 'worker' } }]
  });
  try {
    const unregisterBroker = await ctx.agentPresets.register({
      id: brokerPreset,
      name: 'Task Management (Agent Teams)',
      description: 'Review a task proposal, confirm it and verify tasks created in Agent Teams.',
      plugins: [{ id: brokerPreset, name: pluginModule, config: {
        mode: 'broker', brokerPreset, workerPreset, dbPath, review: true, enableTeam: true
      } }]
    });
    return async () => {
      try { await unregisterBroker(); }
      finally { await unregisterWorker(); }
    };
  } catch (error) {
    await unregisterWorker();
    throw error;
  }
}
