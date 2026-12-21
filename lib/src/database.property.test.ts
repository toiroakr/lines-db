import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { LinesDB } from './database.js';
import { fillFields } from './fill.js';
import { JsonlReader } from './jsonl-reader.js';
import { unwrap } from './result.js';
import { isReadOnlyStatement, splitStatements } from './sql-statements.js';
import type { JsonValue, TableDefs } from './types.js';

const json = fc.jsonValue().map((value) => JSON.parse(JSON.stringify(value)) as JsonValue);
const schema = `export const schema = { primaryKey: 'id', '~standard': { version: 1, vendor: 'property', validate: data => ({ value: data }) } };`;

describe('database boundary properties', () => {
  it('keeps committed edits and rolls back failed edits in memory and on disk', async () => {
    const operation = fc.record({
      kind: fc.constantFrom('put', 'delete'),
      id: fc.integer({ min: 1, max: 5 }),
      data: json.map((value) => ({ value })),
      rollback: fc.boolean(),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(operation, { maxLength: 12 }), async (operations) => {
        const dataDir = await mkdtemp(join(tmpdir(), 'lines-db-model-'));
        const file = join(dataDir, 'notes.jsonl');
        let db: LinesDB<TableDefs> | undefined;
        try {
          await writeFile(file, '{"id":0,"data":{}}\n');
          await writeFile(join(dataDir, 'notes.schema.ts'), schema);
          db = LinesDB.create<TableDefs>({ dataDir });
          unwrap(await db.initialize());
          const model = new Map<number, JsonValue>([[0, {}]]);
          const expected = () => [...model].sort(([a], [b]) => a - b).map(([id, data]) => ({ id, data }));
          for (const operation of operations) {
            const before = await readFile(file, 'utf8');
            const result = await db.transaction((tx) => {
              if (operation.kind === 'delete') unwrap(tx.delete('notes', { id: operation.id }));
              else if (model.has(operation.id))
                unwrap(tx.update('notes', { data: operation.data }, { id: operation.id }));
              else unwrap(tx.insert('notes', { id: operation.id, data: operation.data }));
              if (operation.rollback) throw new Error('property rollback');
            });
            expect(result.ok).toBe(!operation.rollback);
            if (operation.rollback) expect(await readFile(file, 'utf8')).toBe(before);
            else if (operation.kind === 'delete') model.delete(operation.id);
            else model.set(operation.id, operation.data);
            const sort = (rows: Array<Record<string, unknown>>) => rows.sort((a, b) => Number(a.id) - Number(b.id));
            expect(sort(unwrap(db.find('notes')))).toEqual(expected());
            expect(sort(unwrap(await JsonlReader.read(file)))).toEqual(expected());
          }
          await db.close();
          db = LinesDB.create<TableDefs>({ dataDir });
          unwrap(await db.initialize());
          expect(unwrap(db.find('notes')).sort((a, b) => Number(a.id) - Number(b.id))).toEqual(expected());
        } finally {
          await db?.close();
          await rm(dataDir, { recursive: true, force: true });
        }
      }),
      { numRuns: 30 },
    );
  });

  it('fills only absent values, preserves untouched lines, and is idempotent', async () => {
    const row = fc.record({ id: fc.option(fc.integer(), { nil: null }), note: fc.string() });
    await fc.assert(
      fc.asyncProperty(
        fc.array(row, { minLength: 1, maxLength: 10 }),
        fc.constantFrom('\n', '\r\n'),
        fc.boolean(),
        async (rows, eol, bom) => {
          const dataDir = await mkdtemp(join(tmpdir(), 'lines-db-fill-property-'));
          try {
            const file = join(dataDir, 'notes.jsonl');
            const lines = rows.map((row) => `  ${JSON.stringify(row)}  `);
            await writeFile(file, (bom ? '\ufeff' : '') + lines.join(eol) + eol);
            await writeFile(join(dataDir, 'notes.schema.ts'), schema);
            const options = { path: file, fields: ['id'], loadFiller: () => () => ({ id: 42 }) };
            unwrap(await fillFields(options));
            expect(unwrap(await JsonlReader.read(file))).toEqual(rows.map((row) => ({ ...row, id: row.id ?? 42 })));
            const first = await readFile(file, 'utf8');
            expect(first.startsWith('\ufeff')).toBe(bom);
            const written = first.replace(/^\ufeff/, '').split(eol);
            rows.forEach((row, index) => {
              if (row.id !== null) expect(written[index]).toBe(lines[index]);
            });
            unwrap(await fillFields(options));
            expect(await readFile(file, 'utf8')).toBe(first);
          } finally {
            await rm(dataDir, { recursive: true, force: true });
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it('splits generated SQL statements without splitting quoted semicolons', async () => {
    await fc.assert(
      fc.property(fc.array(fc.string(), { minLength: 1, maxLength: 20 }), (values) => {
        const statements = values.map((value) => `SELECT '${value.replaceAll("'", "''")}'`);
        expect(splitStatements(statements.join(';\n') + ';')).toEqual(statements);
      }),
      { numRuns: 300 },
    );
  });

  it('keeps trigger bodies together and strips inter-statement comments', async () => {
    await fc.assert(
      fc.property(fc.string(), (value) => {
        const quoted = `'${value.replaceAll("'", "''")}'`;
        const trigger = `CREATE TRIGGER property_trigger AFTER INSERT ON notes BEGIN SELECT ${quoted}; SELECT CASE WHEN 1 THEN 'END' END; END`;
        expect(splitStatements(`${trigger}; /* separator; */ SELECT 1; -- trailing;\n`)).toEqual([trigger, 'SELECT 1']);
      }),
      { numRuns: 300 },
    );
  });

  it('refuses pragma assignments while permitting known read-only pragma arguments', async () => {
    await fc.assert(
      fc.property(fc.nat(), (value) => {
        expect(isReadOnlyStatement(`PRAGMA user_version = ${value}`)).toBe(false);
        expect(isReadOnlyStatement(`PRAGMA user_version(${value})`)).toBe(false);
        expect(isReadOnlyStatement(`PRAGMA table_info('table_${value}')`)).toBe(true);
        expect(isReadOnlyStatement('PRAGMA user_version')).toBe(true);
      }),
      { numRuns: 300 },
    );
  });
});
