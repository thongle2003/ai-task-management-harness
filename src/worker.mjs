// Shipped deterministic demonstration workers. No LLM, dynamic code or backend tools.
import { digest, knownSchema, requireThat, text, validateOperations } from './model.mjs';

try {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    requireThat(Buffer.byteLength(input) <= 100_000, 'Input too large');
  }
  const context = JSON.parse(input);
  let output;
  switch (process.argv[2]) {
    case 'plan': {
      text(context.request, 'request');
      requireThat(knownSchema(context.schema), 'Unsupported demo schema');
      const operations = context.operations ?? context.request.split(/[;\n]/u).map(s => s.trim()).filter(Boolean).map((s, i) => ({ id: `task-${i + 1}`, kind: 'create', payload: { title: s.slice(0, 300), description: s, status: 'todo' } }));
      output = { operations: validateOperations(operations, context.schema), missing: [] };
      break;
    }
    case 'review':
      validateOperations(context.content.operations, context.content.schema);
      output = { verdict: 'pass', contentDigest: digest(context.content), findings: [] };
      break;
    case 'verify':
      output = { evidenceDigest: digest(context.evidence), results: context.evidence.map(e => ({ id: e.id, status: !e.receipt ? (e.dispatchStatus === 'failed' ? 'failed' : 'unknown') : e.error || !e.actual ? 'unverified' : e.actual.revision === e.receipt.revision && digest(e.actual.payload) === digest(e.expected) ? 'verified' : 'mismatch' })) };
      break;
    default: throw new Error('Unsupported worker phase');
  }
  process.stdout.write(JSON.stringify(output));
} catch (error) { process.stderr.write(String(error.message)); process.exitCode = 1; }
