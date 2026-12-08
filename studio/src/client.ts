export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export interface Column {
  name: string;
  type: 'TEXT' | 'INTEGER' | 'REAL' | 'BLOB' | 'NULL' | 'JSON' | string;
  primaryKey?: boolean;
  notNull?: boolean;
  valueType?: 'boolean';
  /** A field the schema refuses as a key, in a table with failing rows: a fix can only remove it */
  unknown?: boolean;
  /** Whether the schema lets the field be null; unknown when not given */
  nullable?: boolean;
  /** Whether the schema lets the key be left out of a row, its value then left to the schema; unknown when not given */
  optional?: boolean;
  /**
   * What the schema takes of each object inside a JSON value, by its path there with list indexes as
   * `*`: `''` for the value itself, `items.*.name` for a key of each item, and `%`, `.` and `*` in a key
   * as `%25`, `%2E` and `%2A`
   */
  nested?: Record<string, NestedLeeway>;
  /** In the Input view: a field only the lines hold, which the schema renames or removes; shown, not edited */
  inputOnly?: boolean;
  /** In the Input view: a field no line holds and the schema does not fill in, as it makes it from others; not edited */
  outputOnly?: boolean;
}

/** What the schema takes of an object inside a JSON value: keys it does not name, and leaving a key out */
export interface NestedLeeway {
  open?: boolean;
  optional?: boolean;
}

export interface TableInfo {
  name: string;
  columns: Column[];
  primaryKey: string | null;
  rowCount: number;
  /**
   * How many rows fail validation. Such a table is not loaded, and its rows are edited in the file by
   * their index there, with adding and deleting rows off until they pass
   */
  invalidRows: number;
  readOnlyReason: string | null;
  /** The name of the table's schema file in the data directory, or null when it has none */
  schemaFile: string | null;
  /** The foreign keys of the table: which column refers to which column of which table */
  references: Reference[];
}

export interface Reference {
  column: string;
  table: string;
  referencedColumn: string;
}

export interface Issue {
  message: string;
  path?: Array<PropertyKey | { key: PropertyKey }>;
}

export interface FailedChange {
  kind: 'insert' | 'update' | 'delete';
  index: number;
  key?: JsonValue;
}

export interface WriteError {
  status: number;
  message: string;
  issues?: Issue[];
  change?: FailedChange;
}

export interface TablesResponse {
  dataDir: string;
  dataDirs?: string[];
  tables: TableInfo[];
  problems: string[];
}

export interface RowsResponse {
  rows: JsonObject[];
  defaulted: string[][];
  /** Each row as its line holds it, before the schema transformed its values; absent for a table with failing rows */
  inputs?: JsonObject[];
  /** The issues of each row that fails validation, by its index */
  issues?: Record<string, Issue[]>;
  /** For a table with failing rows: the file its rows were read from, sent back with changes to it */
  revision?: string;
}

export interface ForeignKeyDefinition {
  column: string;
  references: { table: string; column: string };
  onDelete?: string;
  onUpdate?: string;
}

export interface IndexDefinition {
  name?: string;
  columns: string[];
  unique?: boolean;
}

/** What the schema file declares, as the server read it from the loaded table */
export interface DefinitionColumn {
  name: string;
  type: string;
  primaryKey?: boolean;
  unique?: boolean;
  /** Declared: the field may be left out of a row */
  optional?: boolean;
  /** Declared: the value may be null */
  nullable?: boolean;
  /** Inferred from the rows: every row has the field */
  notNull?: boolean;
}

export interface SchemaDefinition {
  /** Whether the columns are read from the schema's types, or inferred from the values in the rows */
  columnsFrom: 'schema' | 'rows';
  columns: DefinitionColumn[];
  foreignKeys: ForeignKeyDefinition[];
  indexes: IndexDefinition[];
}

export interface SchemaResponse {
  file: string;
  source: string;
  /** Null for a table with failing rows, which is not loaded */
  definition: SchemaDefinition | null;
}

/** The rows of a table with failing rows that a save wrote but that still fail, by their index */
export interface SaveResult {
  stillFailing?: Array<{ index: number; issues: Issue[] }>;
}

export interface Batch {
  inserts: JsonObject[];
  insertDataDirs?: string[];
  updates: Array<{ key: JsonValue; changes: JsonObject; resetToDefault?: string[] }>;
  deletes: JsonValue[];
  /** For a table with failing rows, addressed by index: the file its rows were read from */
  revision?: string;
}

export type CheckResult =
  | { ok: true }
  | { ok: false; message?: string; issues: Issue[] }
  /** The check itself could not run, so the value is neither valid nor invalid as far as is known */
  | { ok: false; failed: string };

interface EventSourceLike {
  addEventListener(type: string, listener: () => void): void;
  close(): void;
}

export interface StudioClientOptions {
  /** The token the studio gave the page, or a function that returns it, read again on every request */
  token: string | (() => string);
  /** Where the studio is. A missing trailing slash is added. Defaults to the address the page was served from */
  baseUrl?: string;
  /** Headers a host in front of the studio checks, sent with every request */
  headers?: Record<string, string>;
  fetch?: typeof fetch;
  EventSource?: new (url: string) => EventSourceLike;
}

export interface StudioClient {
  tables(): Promise<TablesResponse>;
  schema(table: string): Promise<SchemaResponse>;
  rows(table: string): Promise<RowsResponse>;
  save(table: string, batch: Batch): Promise<SaveResult>;
  /** Whether the changes would pass the schema, without writing them */
  check(table: string, batch: Batch, signal?: AbortSignal): Promise<CheckResult>;
  /** Calls `listener` when the files change, and when the stream reconnects, since a change made while it was down sent no event. Returns the function that stops listening */
  onChange(listener: () => void): () => void;
}

/** The error a request failed with, as the server answers one even when the request never reached it */
export function toWriteError(error: unknown): WriteError {
  if (typeof error === 'object' && error !== null && 'status' in error && 'message' in error)
    return error as WriteError;
  return { status: 0, message: error instanceof Error ? error.message : String(error) };
}

/** Merges header sets in order, a later one replacing an earlier header of the same name whatever its case */
function mergeHeaders(...sets: Record<string, string>[]): Record<string, string> {
  const merged = new Map<string, [string, string]>();
  for (const set of sets) {
    for (const [name, value] of Object.entries(set)) merged.set(name.toLowerCase(), [name, value]);
  }
  return Object.fromEntries(merged.values());
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.ok) return (await response.json()) as T;
  const body = (await response.json().catch(() => ({ message: response.statusText }))) as { message?: string };
  throw { status: response.status, ...body } as WriteError;
}

export function createStudioClient(options: StudioClientOptions): StudioClient {
  const base = (options.baseUrl ?? './').replace(/\/?$/, '/');
  const token = () => (typeof options.token === 'function' ? options.token() : options.token);
  const send = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const authorized = (init: RequestInit = {}): RequestInit => ({
    ...init,
    headers: mergeHeaders(options.headers ?? {}, (init.headers ?? {}) as Record<string, string>, {
      Authorization: `Bearer ${token()}`,
    }),
  });
  const tableUrl = (table: string, resource: string) => `${base}api/tables/${encodeURIComponent(table)}/${resource}`;
  const post = (url: string, body: unknown, signal?: AbortSignal) =>
    send(
      url,
      authorized({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      }),
    );

  return {
    tables: async () => readJson(await send(`${base}api/tables`, authorized())),
    schema: async (table) => readJson(await send(tableUrl(table, 'schema'), authorized())),
    rows: async (table) => readJson(await send(tableUrl(table, 'rows'), authorized())),
    save: async (table, batch) => readJson(await post(tableUrl(table, 'changes'), batch)),
    check: async (table, batch, signal) => {
      const response = await post(tableUrl(table, 'check'), batch, signal);
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; issues?: Issue[] };
      if (response.ok && body.ok === true) return { ok: true };
      if (response.ok && body.ok === false) return { ok: false, message: body.message, issues: body.issues ?? [] };
      return { ok: false, failed: body.message ?? `The check failed with status ${response.status}` };
    },
    onChange: (listener) => {
      const Source =
        options.EventSource ?? (globalThis as { EventSource?: StudioClientOptions['EventSource'] }).EventSource;
      if (!Source) throw new Error('No EventSource to listen for changes with; pass one as the EventSource option');
      // Not through a header: an event source cannot send one
      const events = new Source(`${base}api/events?token=${encodeURIComponent(token())}`);
      let connectedBefore = false;
      events.addEventListener('open', () => {
        if (connectedBefore) listener();
        connectedBefore = true;
      });
      events.addEventListener('changed', listener);
      return () => events.close();
    },
  };
}

const TOKEN_KEY = 'lines-db-studio:token';

interface PageLike {
  querySelector(selector: string): { content: string; remove(): void } | null;
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Take the token and the host headers the studio served the page with, and take them out of the page.
 * The token is kept for the tab, so a reload of a page served without one goes on with the token it held
 */
export function adoptPage(
  page: PageLike = (globalThis as unknown as { document: PageLike }).document,
  storage?: StorageLike,
): { token: string; headers: Record<string, string> } {
  const take = (name: string) => {
    const meta = page.querySelector(`meta[name="${name}"]`);
    meta?.remove();
    return meta?.content;
  };
  const headers = take('studio-request-headers');
  const served = take('studio-token');
  let token = served ?? '';
  try {
    // Read here, not as a default of the argument: a browser may refuse the access itself
    const store = storage ?? (globalThis as { sessionStorage?: StorageLike }).sessionStorage;
    if (served !== undefined) store?.setItem(TOKEN_KEY, served);
    else token = store?.getItem(TOKEN_KEY) ?? '';
  } catch {
    // Not kept for a reload, which then needs the page to come with a token
  }
  return { token, headers: headers ? (JSON.parse(headers) as Record<string, string>) : {} };
}
