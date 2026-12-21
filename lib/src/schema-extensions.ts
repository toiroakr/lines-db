import { access } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Supported schema file extensions, in priority order.
 * The first match wins when discovering schema files.
 */
export const SCHEMA_EXTENSIONS = ['.schema.ts', '.schema.mts'] as const;
export type SchemaExtension = (typeof SCHEMA_EXTENSIONS)[number];

/**
 * Map from schema extensions to their JavaScript import counterparts.
 */
const SCHEMA_TO_JS_IMPORT_MAP: Record<string, string> = {
  '.schema.ts': '.schema.js',
  '.schema.mts': '.schema.mjs',
};

// Probe the old name last so a project cannot silently lose validation during an upgrade.
const lookupExtensions = [...SCHEMA_EXTENSIONS, '.schema.cts'];

export class UnsupportedSchemaError extends Error {
  override name = 'UnsupportedSchemaError';

  constructor(file: string) {
    super(`Unsupported CommonJS schema file "${file}". Convert it to ESM and use .ts or .mts instead of .cts.`);
  }
}

function schemaPath(file: string): string {
  if (file.endsWith('.cts')) throw new UnsupportedSchemaError(file);
  return file;
}

/**
 * Try each supported schema extension and return the full path of the first
 * one that exists on disk. Returns undefined if none is found.
 */
export async function findSchemaFile(dir: string, tableName: string): Promise<string | undefined> {
  const file = await locateSchemaFile(dir, tableName);
  return file && schemaPath(file);
}

// Track legacy files for reloads even when only a different table is being initialized.
export async function locateSchemaFile(dir: string, tableName: string): Promise<string | undefined> {
  for (const ext of lookupExtensions) {
    const candidate = join(dir, `${tableName}${ext}`);
    try {
      await access(candidate);
    } catch {
      continue;
    }
    return candidate;
  }
  return undefined;
}

/**
 * Synchronously find a schema file among directory entries.
 * Returns the full path of the first match, or undefined.
 */
export function findSchemaFileInEntries(
  dataDirPath: string,
  tableName: string,
  entries: { isFile(): boolean; name: string }[],
): string | undefined {
  for (const ext of lookupExtensions) {
    const candidateName = `${tableName}${ext}`;
    if (entries.some((e) => e.isFile() && e.name === candidateName)) {
      return schemaPath(join(dataDirPath, candidateName));
    }
  }
  return undefined;
}

/**
 * Check if a filename matches any supported schema file pattern.
 */
export function isSchemaFile(fileName: string): boolean {
  return SCHEMA_EXTENSIONS.some((ext) => fileName.endsWith(ext));
}

/**
 * Extract table name from a schema filename.
 * e.g., "users.schema.ts" -> "users", "users.schema.mts" -> "users"
 */
export function extractTableNameFromSchemaFile(fileName: string): string | null {
  for (const ext of SCHEMA_EXTENSIONS) {
    if (fileName.endsWith(ext)) {
      return fileName.slice(0, -ext.length);
    }
  }
  return null;
}

/**
 * Rewrite a TypeScript path to its JavaScript counterpart for ESM imports.
 * ".schema.ts" -> ".schema.js", ".schema.mts" -> ".schema.mjs"
 */
export function rewriteExtensionForImport(filePath: string): string {
  for (const [tsExt, jsExt] of Object.entries(SCHEMA_TO_JS_IMPORT_MAP)) {
    if (filePath.endsWith(tsExt)) {
      return filePath.slice(0, -tsExt.length) + jsExt;
    }
  }
  return filePath;
}
