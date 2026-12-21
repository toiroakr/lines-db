import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TypeGenerator } from 'lines-db';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('infers generated table types from default and named schema exports', async () => {
  const dir = await mkdtemp(join(import.meta.dirname, '.generate-'));
  try {
    await writeFile(join(dir, 'users.jsonl'), '');
    await writeFile(join(dir, 'orders.jsonl'), '');
    await writeFile(
      join(dir, 'users.schema.mts'),
      "import * as v from 'valibot'; export default v.object({ name: v.string() });",
    );
    await writeFile(
      join(dir, 'orders.schema.ts'),
      "import * as v from 'valibot'; export const schema = v.object({ id: v.number() });",
    );
    await new TypeGenerator({ dataDir: dir }).generate();
    const check = join(dir, 'check.ts');
    await writeFile(
      check,
      `import type { Tables } from './db.js';
const users: Tables['users'] = { name: 'Alice' };
const orders: Tables['orders'] = { id: 1 };
// @ts-expect-error A default export must retain the required name field.
const invalid: Tables['users'] = { id: 1 };
`,
    );
    const program = ts.createProgram([check], {
      module: ts.ModuleKind.NodeNext,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ['node'],
    });
    expect(ts.getPreEmitDiagnostics(program).map((d) => d.messageText)).toEqual([]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 15000);
