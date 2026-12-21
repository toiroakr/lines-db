import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonlReader } from './jsonl-reader.js';
import { jsonlRecordLines } from './jsonl-record-lines.js';
import { JsonlWriter } from './jsonl-writer.js';
import { unwrap } from './result.js';
import type { JsonObject } from './types.js';

const row = fc.dictionary(fc.string(), fc.jsonValue()).map((value) => JSON.parse(JSON.stringify(value)) as JsonObject);
const rows = fc.array(row, { maxLength: 15 });

describe('JSONL properties', () => {
  let directory: string;
  let file: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'lines-db-property-'));
    file = join(directory, 'rows.jsonl');
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('round-trips nested JSON rows through file serialization and parsing', async () => {
    await fc.assert(
      fc.asyncProperty(rows, async (data) => {
        await JsonlWriter.write(file, data);
        expect(unwrap(await JsonlReader.read(file))).toEqual(data);
      }),
      { numRuns: 100 },
    );
  });

  it('appends rows without changing existing values or ordering', async () => {
    await fc.assert(
      fc.asyncProperty(rows, rows, async (initial, additions) => {
        await JsonlWriter.write(file, initial);
        await JsonlWriter.append(file, additions);
        expect(unwrap(await JsonlReader.read(file))).toEqual([...initial, ...additions]);
      }),
      { numRuns: 100 },
    );
  });

  it('tracks physical lines across blank lines, BOM and CRLF', async () => {
    await fc.assert(
      fc.property(
        fc.array(fc.record({ row, blanks: fc.integer({ min: 0, max: 4 }) }), { maxLength: 20 }),
        fc.boolean(),
        fc.constantFrom('\n', '\r\n'),
        (entries, bom, newline) => {
          const physical: string[] = [];
          const expected: { text: string; line: number }[] = [];
          for (const entry of entries) {
            physical.push(...Array<string>(entry.blanks).fill(' \t'));
            const text = JSON.stringify(entry.row);
            physical.push(` \t${text}\t `);
            expected.push({ text, line: physical.length });
          }
          const content = (bom ? '\ufeff' : '') + physical.join(newline);
          expect(jsonlRecordLines(content)).toEqual(expected);
        },
      ),
      { numRuns: 300 },
    );
  });

  it('reports the physical line of malformed JSON after arbitrary valid and blank lines', async () => {
    await fc.assert(
      fc.asyncProperty(rows, fc.integer({ min: 0, max: 10 }), async (data, blanks) => {
        const prefix = [...Array<string>(blanks).fill(' \t'), ...data.map((value) => JSON.stringify(value))];
        await writeFile(file, [...prefix, '{'].join('\n'), 'utf8');
        const result = await JsonlReader.read(file);
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error).toMatchObject({ name: 'JsonlParseError', file, line: prefix.length + 1 });
        }
      }),
      { numRuns: 100 },
    );
  });
});
