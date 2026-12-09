import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  createContext,
  useContext,
  type ReactNode,
} from 'react';
import type {
  RowRef,
  StudioActionResult,
  StudioDraft,
  StudioEmptyReason,
  StudioNotice,
  StudioStatus,
} from './model.js';
import type { FieldModel } from './components/record-form.js';
import { useNavigation } from './lib/navigation.js';
import { toWriteError, type RowsResponse, type TablesResponse, type SchemaResponse } from '@lines-db/studio/client';
import { useStudioClient } from './lib/client.js';
import {
  addInsert,
  cellChange,
  countChanges,
  emptyPending,
  isDeleted,
  removeInsert,
  resetCell,
  resetField,
  revertCell,
  setCell,
  setInsertCell,
  setOrRevertCell,
  toBatch,
  toggleDelete,
  previewCell,
  previewRow,
  markDeleted,
  type Pending,
} from './lib/pending.js';
import { formatValue, keyOf } from './lib/values.js';
import { hasTransformed, inputSideColumns, shownOf, type ValueView } from './lib/sides.js';
import type { Column, Issue, JsonObject, JsonValue, Reference, TableInfo } from './lib/types.js';
import { fieldIssues, issuePath, useLiveCheck } from './lib/check.js';

const allowed = { ok: true } as const;
const denied = (reason: string): StudioActionResult => ({ ok: false, reason });
const savingReason = 'A save is in progress';
const noTable = 'No table is ready';

type Notice = { kind: 'error'; title: string; issues?: Issue[] } | { kind: 'success'; title: string };
type Editing = { row: 'existing'; key: JsonValue; column: string } | { row: 'new'; id: string; column: string };
/** The row the form shows: a row of the file by its key, or a new row by its id */
type OpenRow = { row: 'existing'; key: JsonValue } | { row: 'new'; id: string };
/** A row of another table to open once its rows are read: the one whose column holds the value */
type Opening = { table: string; column: string; value: JsonValue };

function useStudioController() {
  const client = useStudioClient();
  const navigation = useNavigation();
  const [meta, setMeta] = useState<TablesResponse>();
  const [current, setCurrent] = useState(() => navigation.read().table);
  const [data, setData] = useState<RowsResponse>();
  const [status, setStatus] = useState<StudioStatus>('loading');
  const draftSession = useRef(0);
  type DraftState = StudioDraft & { invalid: ReadonlySet<symbol> };
  const [draft, publishDraft] = useState<DraftState>({ values: {}, dataDir: '', invalid: new Set() });
  const draftNow = useRef(draft);
  const setDraft = (update: (now: DraftState) => DraftState) => {
    draftNow.current = update(draftNow.current);
    publishDraft(draftNow.current);
  };
  const [schemaResult, setSchemaResult] = useState<{ table: string; result: SchemaResponse | { error: string } }>();
  const savingNow = useRef(false);
  const nextInsert = useRef(0);
  const [pending, publishPending] = useState<Pending>(emptyPending);
  const pendingNow = useRef(pending);
  const setPending = (next: Pending | ((now: Pending) => Pending)) => {
    pendingNow.current = typeof next === 'function' ? next(pendingNow.current) : next;
    publishPending(pendingNow.current);
  };
  const newRefs = useRef(new Map<string, RowRef>());
  const loadedData = useRef<RowsResponse | undefined>(undefined);
  const [selected, publishSelected] = useState<ReadonlySet<string>>(new Set());
  const selectedNow = useRef(selected);
  const setSelected = useCallback((next: ReadonlySet<string>) => {
    selectedNow.current = next;
    publishSelected(next);
  }, []);
  const [editing, setEditing] = useState<Editing>();
  const [filter, setFilter] = useState('');
  const [chosenView, setChosenView] = useState<ValueView>('input');
  const [schemaTab, setSchemaTab] = useState<'definition' | 'code'>('definition');
  const [schemaTable, setSchemaTable] = useState(() => navigation.read().schema);
  const [schemaTrail, setSchemaTrail] = useState(() => navigation.read().trail);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openRow, setOpenRow] = useState<OpenRow>();
  const [adding, setAdding] = useState(false);
  const [formShown, setFormShown] = useState(readFormShown);
  const showForm = (shown: boolean) => {
    setFormShown(shown);
    writeFormShown(shown);
  };
  const [opening, setOpening] = useState<Opening>();

  const [tableFilter, setTableFilter] = useState('');
  const [notice, setNotice] = useState<Notice>();
  const [filesChanged, setFilesChanged] = useState(false);
  const fileChangeVersion = useRef(0);
  const [saving, setSaving] = useState(false);
  const [unreadable, publishUnreadable] = useState<ReadonlyMap<symbol, { ref: RowRef; column: string }>>(new Map());
  const unreadableNow = useRef(unreadable);
  const setUnreadable = (next: typeof unreadable) => {
    unreadableNow.current = next;
    publishUnreadable(next);
  };
  const editSession = useRef(0);
  const generation = useRef(0);

  const table = meta?.tables.find((candidate) => candidate.name === current) ?? meta?.tables[0];
  const schemaDialog = meta?.tables.find((candidate) => candidate.name === schemaTable && candidate.schemaFile);
  const changeCount = countChanges(pending);
  const dirty = changeCount > 0;

  const firstTable = meta?.tables[0]?.name;
  const busyEditing = Boolean(editing || adding || unreadable.size);
  const stateRef = useRef({ busyEditing, current, tableName: table?.name, firstTable, schemaTable });
  stateRef.current = { busyEditing, current, tableName: table?.name, firstTable, schemaTable };

  const load = useCallback(
    async (name?: string, afterSave = false) => {
      // Not trusting the order responses arrive in: a slower, older load must not overwrite a newer one
      const id = ++generation.current;
      const loadingVersion = fileChangeVersion.current;
      if (!stateRef.current.tableName) setStatus('loading');
      try {
        const tables = await client.tables();
        const target = tables.tables.find((candidate) => candidate.name === name) ?? tables.tables[0];
        const rows = target ? await client.rows(target.name) : undefined;
        if (id !== generation.current) return denied('A newer load has started');
        // Not installed under an edit begun while the rows were read: it would land on rows the user never saw
        if (
          !afterSave &&
          (countChanges(pendingNow.current) ||
            stateRef.current.busyEditing ||
            unreadableNow.current.size ||
            savingNow.current)
        ) {
          setFilesChanged(true);
          return denied('The reload was deferred while editing');
        }
        setStatus('ready');
        setMeta(tables);
        const snapshot = rows && { ...rows };
        loadedData.current = snapshot;
        setData(snapshot);
        if (target?.invalidRows) setOpenRow(undefined);
        // Not kept across a load: a selected key may now name a row the user never saw
        setSelected(new Set());
        if (fileChangeVersion.current === loadingVersion) setFilesChanged(false);
        return allowed;
      } catch (error) {
        if (id !== generation.current) return denied('A newer load has started');
        const failure = toWriteError(error);
        setStatus('error');
        if (afterSave) setData(undefined);
        setNotice({ kind: 'error', title: failure.message });
        return denied(failure.message);
      }
    },
    [client, setSelected],
  );

  useEffect(() => {
    void load(current);
    return () => {
      generation.current++;
    };
  }, [current, load]);

  // Reloaded once nothing is being edited: rows that changed on disk meanwhile were left out until then
  useEffect(() => {
    if (filesChanged && !dirty && !busyEditing && !saving) void load(current);
  }, [filesChanged, dirty, busyEditing, saving, current, load]);

  const selectRef = useRef<(name: string, fromHistory?: boolean) => boolean>(() => false);
  const closeOnArrival = useRef(false);
  useEffect(() => {
    const onPlace = () => {
      const { table: shown, schema, trail } = navigation.read();
      if (closeOnArrival.current && schema !== null) {
        closeOnArrival.current = false;
        navigation.replace({ table: shown, schema: null });
        setSchemaTable(null);
        setSchemaTrail([]);
        return;
      }
      // An empty place is the first table, which the grid shows without the place naming it
      if (!selectRef.current(shown || (stateRef.current.firstTable ?? ''), true)) {
        navigation.replace({ table: stateRef.current.tableName ?? '', schema: stateRef.current.schemaTable });
        return;
      }
      if (schema !== stateRef.current.schemaTable) setSchemaTab('definition');
      setSchemaTrail(schema === null ? [] : trail);
      setSchemaTable(schema);
    };
    return navigation.subscribe(onPlace);
  }, [navigation]);

  useEffect(() => {
    return client.onChange(() => {
      fileChangeVersion.current++;
      if (
        countChanges(pendingNow.current) ||
        stateRef.current.busyEditing ||
        unreadableNow.current.size ||
        savingNow.current
      )
        setFilesChanged(true);
      else void load(stateRef.current.current);
    });
  }, [client, load]);

  /** Whether the table is now the one shown */
  const selectTable = (name: string, fromHistory = false): boolean => {
    if (name === table?.name || (!name && !table)) return true;
    if (savingNow.current || !meta?.tables.some((candidate) => candidate.name === name)) return false;
    if (countChanges(pendingNow.current) || unreadableNow.current.size > 0) {
      setNotice({
        kind: 'error',
        title: `Save or discard the ${changeCount} unsaved change(s) to ${table?.name} before opening ${name}`,
      });
      return false;
    }
    newRefs.current.clear();
    setPending(emptyPending());
    generation.current++;
    setStatus('loading');
    loadedData.current = undefined;
    setData(undefined);
    setUnreadable(new Map());
    setOpening(undefined);
    closeNewRecord();
    setSelected(new Set());
    setEditing(undefined);
    setOpenRow(undefined);
    setFilter('');
    setNotice(undefined);
    // Not rewritten for history: its entry already holds the address, and the schema open on it
    if (!fromHistory) {
      navigation.push({ table: name, schema: null }, { trail: [], inApp: false });
      setSchemaTable(null);
      setSchemaTrail([]);
    }
    setCurrent(name);
    return true;
  };
  selectRef.current = selectTable;

  // Not left to the fields of the form: text one could not read was never pending, so discarding leaves it there
  const [discards, setDiscards] = useState(0);
  const discard = () => {
    if (savingNow.current) return denied(savingReason);
    setUnreadable(new Map());
    closeNewRecord();
    setDiscards(++editSession.current);
    newRefs.current.clear();
    setPending(emptyPending());
    setEditing(undefined);
    setNotice(undefined);
    return allowed;
  };

  const save = async () => {
    if (savingNow.current) return denied(savingReason);
    if (!table || !data || data !== loadedData.current) return denied(noTable);
    if (table.readOnlyReason) return denied(table.readOnlyReason);
    if (unreadableNow.current.size) return denied('Some fields contain unreadable input');
    const savingBatch = pendingNow.current;
    const savingCount = countChanges(savingBatch);
    if (!savingCount) return denied('There are no unsaved changes');
    savingNow.current = true;
    setEditing(undefined);
    setSaving(true);
    try {
      const { stillFailing = [] } = await client.save(table.name, { ...toBatch(savingBatch), revision: data.revision });
      newRefs.current.clear();
      setPending(emptyPending());
      setSelected(new Set());
      setNotice(
        stillFailing.length > 0
          ? {
              kind: 'error',
              title: `Saved ${savingCount} change(s) to ${table.name}.jsonl, but ${stillFailing.length} edited row(s) still fail validation`,
              issues: stillFailing.flatMap(({ index, issues }) =>
                issues.map((issue) => ({ ...issue, message: `row ${index + 1}: ${issue.message}` })),
              ),
            }
          : { kind: 'success', title: `Saved ${savingCount} change(s) to ${table.name}.jsonl` },
      );
      loadedData.current = undefined;
      await load(table.name, true);
      return allowed;
    } catch (error) {
      const failure = toWriteError(error);
      const change = failure.change;
      const where = !change
        ? ''
        : change.key !== undefined
          ? table.invalidRows > 0
            ? ` — row ${Number(change.key) + 1}`
            : ` — ${change.kind} of ${table.primaryKey} ${JSON.stringify(change.key)}`
          : ` — new record #${change.index + 1}`;
      setNotice({
        kind: 'error',
        title: `${failure.message.split('\n')[0].replace(/:$/, '')}${where}`,
        issues: failure.issues,
      });
      if (failure.status === 409) {
        newRefs.current.clear();
        setPending(emptyPending());
        loadedData.current = undefined;
        setOpenRow(undefined);
        setSelected(new Set());
        await load(table.name, true);
      }
      return denied(failure.message);
    } finally {
      savingNow.current = false;
      setSaving(false);
    }
  };

  // Not only the rows the filter shows: the field is to leave every line of the file
  const removeFieldEverywhere = (field: string) => {
    if (savingNow.current) return denied(savingReason);
    if (!table || !data) return denied(noTable);
    if (
      table.readOnlyReason ||
      !table.invalidRows ||
      view === 'output' ||
      !shownTable?.columns.some((column) => column.name === field && column.unknown)
    ) {
      return denied('This field cannot be removed from every row');
    }
    const keys = (data?.rows ?? []).flatMap((row, index) => (Object.hasOwn(row, field) ? [index] : []));
    setPending((now) => resetField(now, keys, field));
    return allowed;
  };

  // Not offered for a table whose values the schema keeps as written: both sides would read the same
  const transformed = useMemo(() => (data ? hasTransformed(data.rows, data.inputs) : false), [data]);
  const view: ValueView = transformed ? chosenView : 'input';

  // The columns of what the file holds: those the Input view shows, and those a new row is given, whatever the view
  const inputSideTable = useMemo(
    () =>
      table && data
        ? { ...table, columns: inputSideColumns(table.columns, data.rows, data.inputs, data.defaulted) }
        : table,
    [table, data],
  );
  const shownTable = view === 'output' ? table : inputSideTable;

  const storedRows = useMemo(
    () =>
      data?.rows.map((row, index) => ({
        ref: Object.freeze({ table: table?.name ?? '', kind: 'stored', index }) as RowRef,
        row,
        index,
        input: data.inputs?.[index],
        defaulted: data.defaulted[index] ?? [],
        issues: data.issues?.[index] ?? [],
      })) ?? [],
    [data, table],
  );
  const rows = useMemo(() => {
    const needle = filter.toLowerCase();
    return needle
      ? storedRows.filter(({ row, input }) =>
          JSON.stringify(input ? [row, input] : row)
            .toLowerCase()
            .includes(needle),
        )
      : storedRows;
  }, [storedRows, filter]);

  const refOf = (open: OpenRow) =>
    open.row === 'new'
      ? newRefs.current.get(open.id)
      : storedRows.find(
          ({ row, index }) => table && JSON.stringify(rowIdOf(table, row, index)) === JSON.stringify(open.key),
        )?.ref;

  const resolve = (ref: RowRef): OpenRow | undefined => {
    if (!table || data !== loadedData.current || ref.table !== table.name) return;
    if (ref.kind === 'new') {
      if (newRefs.current.get(ref.id) === ref && pendingNow.current.inserts.some(({ id }) => id === ref.id))
        return { row: 'new', id: ref.id };
    } else {
      const stored = storedRows[ref.index];
      if (stored?.ref === ref) return { row: 'existing', key: rowIdOf(table, stored.row, ref.index) };
    }
  };

  const openReference = (reference: Reference, value: JsonValue) => {
    if (selectTable(reference.table)) {
      showForm(true);
      setOpening({ table: reference.table, column: reference.referencedColumn, value });
      return allowed;
    }
    return denied('The referenced table cannot be opened');
  };

  // Not opened before the rows of that table are read: the row to open is found among them
  useEffect(() => {
    if (!opening || !data || table?.name !== opening.table) return;
    const value = JSON.stringify(opening.value);
    const index = data.rows.findIndex((row) => JSON.stringify(row[opening.column]) === value);
    if (index >= 0) setOpenRow({ row: 'existing', key: rowIdOf(table, data.rows[index], index) });
    else setNotice({ kind: 'error', title: `No row of ${opening.table} has ${opening.column} ${value}` });
    setOpening(undefined);
  }, [opening, data, table]);

  const formRow = shownTable && data && openRow ? formRowOf(shownTable, data, openRow) : undefined;
  // Closed once its row is gone, as after a reload or saving a new row: it would come back on a later row with that key
  useEffect(() => {
    if (openRow && data && !formRow) setOpenRow(undefined);
  }, [openRow, data, formRow]);

  function formRowOf(table: TableInfo, data: RowsResponse, open: OpenRow, name?: string, storedIndex?: number) {
    const ref = storedIndex === undefined ? refOf(open) : storedRows[storedIndex]?.ref;
    const canWrite = () =>
      !savingNow.current &&
      Boolean(ref && resolve(ref)) &&
      (open.row === 'new' || !isDeleted(pendingNow.current, open.key));
    const referenceOf = (column: Column, value: JsonValue | undefined) => {
      const reference = table.references.find((candidate) => candidate.column === column.name);
      return reference && value !== undefined
        ? { reference, onOpenReference: () => openReference(reference, value) }
        : {};
    };
    if (open.row === 'new') {
      const insert = pending.inserts.find((candidate) => candidate.id === open.id);
      if (!insert) return undefined;
      const fields = (inputSideTable ?? table).columns
        .filter((column) => !name || name === column.name)
        .map((column): FieldModel => {
          const set = Object.hasOwn(insert.row, column.name);
          return {
            column,
            value: insert.row[column.name],
            state: set ? 'set' : 'unset',
            readOnly: Boolean(column.outputOnly || saving),
            issues: [],
            canUseDefault: set,
            canRevert: false,
            ...referenceOf(column, insert.row[column.name]),
            onChange: (value) =>
              canWrite() &&
              !column.outputOnly &&
              setPending((now) => setInsertCell(now, insert.id, column.name, structuredClone(value))),
            onUseDefault: () =>
              canWrite() &&
              !column.outputOnly &&
              setPending((now) => setInsertCell(now, insert.id, column.name, undefined)),
            onRevert: () => undefined,
            onValidity: ref && ((valid, source) => reportValidity(ref, column.name, valid, source)),
          };
        });
      return {
        id: JSON.stringify(open),
        title: `${table.name} · new row`,
        fields,
        preview: {
          inserts: [insert.row],
          ...(insert.dataDir ? { insertDataDirs: [insert.dataDir] } : {}),
          updates: [],
          deletes: [],
        },
        readOnlyReason: undefined,
      };
    }
    const index =
      storedIndex ??
      data.rows.findIndex((row, at) => JSON.stringify(rowIdOf(table, row, at)) === JSON.stringify(open.key));
    if (index < 0) return undefined;
    const row = data.rows[index];
    const key = open.key;
    const defaulted = data.defaulted[index] ?? [];
    const input = data.inputs?.[index];
    const issues = data.issues?.[index] ?? [];
    const byIndex = table.invalidRows > 0;
    const writable = !table.readOnlyReason && (byIndex || table.primaryKey !== null);
    const deleted = writable && !byIndex && isDeleted(pending, key);
    const fields = table.columns
      .filter((column) => !name || name === column.name)
      .map((column): FieldModel => {
        const change = writable ? cellChange(pending, key, column.name) : undefined;
        const shown = shownOf(row, input, column.name, view);
        // Not the unsaved change in the output view: an output is what the schema made of the stored row
        const value = change?.kind === 'set' && view !== 'output' ? change.value : shown.value;
        const isDefault = defaulted.includes(column.name);
        return {
          column,
          value,
          output: change ? undefined : shown.output,
          state:
            change?.kind === 'set' ? 'changed' : change?.kind === 'reset' ? 'reset' : isDefault ? 'default' : 'file',
          readOnly:
            saving ||
            !writable ||
            deleted ||
            Boolean(column.primaryKey || column.inputOnly || column.outputOnly) ||
            shown.readOnly,
          issues: change ? [] : fieldIssues(column.name, issues),
          canUseDefault: byIndex ? Object.hasOwn(row, column.name) : !isDefault || change !== undefined,
          canRevert: change !== undefined,
          // Not the side shown: the referenced table is searched by the values the schema made of its rows
          ...referenceOf(column, change?.kind === 'set' ? change.value : row[column.name]),
          // Not kept as a change when typed back to what the file holds: the form changes a field a keystroke at a time
          onChange: (next) =>
            canWrite() &&
            !deleted &&
            writable &&
            !column.primaryKey &&
            !column.inputOnly &&
            !column.outputOnly &&
            !shown.readOnly &&
            setPending((now) =>
              setOrRevertCell(
                now,
                key,
                column.name,
                structuredClone(next),
                isDefault ? undefined : shownOf(row, input, column.name, 'input').value,
              ),
            ),
          onUseDefault: () => ref && changeCell(ref, column.name, 'reset'),
          onRevert: () => ref && changeCell(ref, column.name, 'revert'),
          onValidity: ref && ((valid, source) => reportValidity(ref, column.name, valid, source)),
        };
      });
    const title =
      byIndex || !table.primaryKey
        ? `${table.name} · row ${index + 1}`
        : `${table.name} · ${table.primaryKey} ${formatValue(key)}`;
    const readOnlyReason =
      table.readOnlyReason ?? (deleted ? 'Marked to be deleted: undo the delete to change it' : undefined);
    const changes = writable ? previewRow(pending, key) : undefined;
    const preview = changes && { ...changes, revision: data.revision };
    return { id: JSON.stringify(open), title, fields, preview, readOnlyReason };
  }

  const editReason = !table || !data ? noTable : (table.readOnlyReason ?? (saving ? savingReason : undefined));
  const addReason = editReason ?? (table?.invalidRows ? 'Fix invalid rows before adding records' : undefined);
  const deleteReason =
    editReason ?? (table?.invalidRows || !table?.primaryKey ? 'Rows cannot be deleted from this table' : undefined);
  const reloadReason = saving
    ? savingReason
    : dirty || unreadable.size
      ? 'Save or discard the unsaved changes to reload'
      : adding
        ? 'Close the new record form to reload'
        : undefined;
  const saveReason =
    editReason ??
    (unreadable.size ? 'Some fields contain unreadable input' : !dirty ? 'There are no unsaved changes' : undefined);
  const activeSchema = schemaDialog && schemaResult?.table === schemaDialog.name ? schemaResult.result : undefined;
  const schemaFor = (name: string) => meta?.tables.find((candidate) => candidate.name === name && candidate.schemaFile);
  const schemaHref = (name: string) =>
    name !== schemaTable && schemaFor(name)
      ? (navigation.hrefOf({ table: table?.name ?? '', schema: name }) ?? '#')
      : undefined;
  const openSchema = (name = table?.name) => {
    if (!name || !schemaFor(name)) return denied('No schema is available');
    if (name === schemaTable) return allowed;
    setSchemaResult(undefined);
    setSchemaTab('definition');
    const trail = schemaDialog ? [...schemaTrail, schemaDialog.name] : [];
    navigation.push(
      { table: table?.name ?? '', schema: name },
      { trail, inApp: schemaDialog ? navigation.read().inApp : true },
    );
    setSchemaTable(name);
    setSchemaTrail(trail);
    return allowed;
  };
  const backSchema = () => {
    if (!schemaTrail.length) return denied('There is no previous schema');
    navigation.back(1);
    return allowed;
  };
  const closeSchema = () => {
    if (!schemaTable) return denied('No schema is open');
    const inApp = navigation.read().inApp;
    const steps = schemaTrail.length + (inApp ? 1 : 0);
    if (steps) {
      // Going back from a directly entered address could leave the page.
      closeOnArrival.current = !inApp;
      navigation.back(steps);
    } else {
      navigation.replace({ table: table?.name ?? '', schema: null });
      setSchemaTable(null);
      setSchemaTrail([]);
    }
    return allowed;
  };
  useEffect(() => {
    if (!schemaDialog) return;
    let active = true;
    const name = schemaDialog.name;
    setSchemaResult(undefined);
    client.schema(name).then(
      (result) => {
        if (active) setSchemaResult({ table: name, result });
      },
      (error: unknown) => {
        if (active) setSchemaResult({ table: name, result: { error: toWriteError(error).message } });
      },
    );
    return () => {
      active = false;
    };
  }, [client, schemaDialog?.name, schemaDialog?.schemaFile]);

  function closeNewRecord() {
    draftSession.current++;
    setAdding(false);
    setDraft(() => ({ values: {}, dataDir: '', invalid: new Set() }));
    return allowed;
  }
  const dataDirs = meta ? (meta.dataDirs ?? [meta.dataDir]) : [];
  const addRow = (values: JsonObject, dataDir?: string) => {
    if (savingNow.current) return denied(savingReason);
    if (!data || data !== loadedData.current) return denied(noTable);
    if (addReason) return denied(addReason);
    if ((dataDirs.length > 1 && !dataDir) || (dataDir && !dataDirs.includes(dataDir)))
      return denied('Choose a data directory');
    const id = `new-${nextInsert.current++}`;
    newRefs.current.set(id, Object.freeze({ table: table!.name, kind: 'new', id }) as RowRef);
    setPending((now) => addInsert(now, id, structuredClone(values), dataDir));
    setOpenRow({ row: 'new', id });
    closeNewRecord();
    return allowed;
  };
  const draftId = draftSession.current;
  const activeDraft = () => adding && draftId === draftSession.current && !savingNow.current;
  const draftFields = (inputSideTable?.columns ?? [])
    .filter((column) => !column.unknown)
    .map((column): FieldModel => ({
      column,
      value: draft.values[column.name],
      state: Object.hasOwn(draft.values, column.name) ? 'set' : 'unset',
      readOnly: Boolean(column.outputOnly || saving),
      issues: [],
      canUseDefault: Object.hasOwn(draft.values, column.name),
      canRevert: false,
      onChange: (value) => {
        if (activeDraft() && !column.outputOnly)
          setDraft((now) => ({ ...now, values: { ...now.values, [column.name]: structuredClone(value) } }));
      },
      onUseDefault: () => {
        if (!activeDraft() || column.outputOnly) return;
        setDraft((now) => {
          const { [column.name]: _removed, ...values } = now.values;
          return { ...now, values };
        });
      },
      onRevert: () => undefined,
      onValidity: (valid, source) => {
        if (!activeDraft()) return;
        setDraft((now) => {
          if (valid !== now.invalid.has(source)) return now;
          const invalid = new Set(now.invalid);
          if (valid) invalid.delete(source);
          else invalid.add(source);
          return { ...now, invalid };
        });
      },
    }));
  const draftCheck = useLiveCheck(
    table?.name ?? '',
    adding
      ? {
          inserts: [draft.values],
          ...(dataDirs.length > 1 ? { insertDataDirs: [draft.dataDir] } : {}),
          updates: [],
          deletes: [],
        }
      : undefined,
  );
  const submitReason =
    addReason ??
    (!adding
      ? 'The new record form is closed'
      : draft.invalid.size
        ? 'Some fields contain unreadable input'
        : dataDirs.length > 1 && !draft.dataDir
          ? 'Choose a data directory'
          : undefined);
  const rowCheck = useLiveCheck(table?.name ?? '', formRow?.preview);

  function cellOf(open: OpenRow, name: string, storedIndex?: number) {
    if (!shownTable || !data) return;
    const row = formRowOf(shownTable, data, open, name, storedIndex);
    const field = row?.fields.find(({ column }) => column.name === name);
    if (!field) return;
    if (open.row === 'new')
      return {
        ...field,
        input: field.value,
        output: undefined,
        outputShown: undefined,
        preview: (value: JsonValue) => ({
          ...row!.preview!,
          inserts: [{ ...row!.preview!.inserts[0], [name]: value }],
        }),
      };
    const index = storedIndex === undefined ? refOf(open) : storedRows[storedIndex]?.ref;
    const stored = index?.kind === 'stored' ? storedRows[index.index] : undefined;
    const change = cellChange(pending, open.key, name);
    return {
      ...field,
      input: change?.kind === 'set' ? change.value : shownOf(stored!.row, stored!.input, name, 'input').value,
      output: stored?.row[name],
      outputShown: field.output,
      preview: (value: JsonValue) => ({ ...previewCell(pending, open.key, name, value), revision: data.revision }),
    };
  }

  const setSelection = (refs: readonly RowRef[], selected: boolean) => {
    if (savingNow.current || deleteReason) return denied(deleteReason ?? savingReason);
    const keys: string[] = [];
    for (const ref of refs) {
      const row = resolve(ref);
      if (row?.row !== 'existing' || (selected && isDeleted(pendingNow.current, row.key)))
        return denied('This row cannot be selected');
      keys.push(JSON.stringify(row.key));
    }
    const next = new Set(selectedNow.current);
    for (const key of keys) {
      if (selected) next.add(key);
      else next.delete(key);
    }
    setSelected(next);
    return allowed;
  };

  function changeCell(ref: RowRef, name: string, change: 'set' | 'reset' | 'revert' | 'begin', value?: JsonValue) {
    const open = resolve(ref);
    if (!open) return denied('The row reference is stale');
    const field = cellOf(open, name, ref.kind === 'stored' ? ref.index : undefined);
    if (
      savingNow.current ||
      !field ||
      field.readOnly ||
      (open.row === 'existing' && isDeleted(pendingNow.current, open.key))
    )
      return denied('This cell cannot be edited');
    if (change === 'begin') {
      stateRef.current.busyEditing = true;
      setEditing({ ...open, column: name });
    } else {
      if (change === 'reset' && !field.canUseDefault) return denied('This field cannot be reset');
      if (change === 'revert' && !field.canRevert) return denied('This field has no change to revert');
      setPending((now) => {
        if (open.row === 'new')
          return setInsertCell(now, open.id, name, value === undefined ? undefined : structuredClone(value));
        if (change === 'reset') return resetCell(now, open.key, name);
        if (change === 'revert') return revertCell(now, open.key, name);
        return setCell(now, open.key, name, structuredClone(value!));
      });
      setEditing(undefined);
    }
    return allowed;
  }

  const mutations = useCurrentActions({
    selectTable: (name: string) =>
      name && selectTable(name) ? allowed : denied(savingNow.current ? savingReason : 'The table cannot be opened'),
    setTableFilter: (text: string) => {
      setTableFilter(text);
      return allowed;
    },
    setFilter: (text: string) => {
      setEditing(undefined);
      setFilter(text);
      return allowed;
    },
    setView: (next: ValueView) => {
      if (!transformed && next !== 'input') return denied('This table does not transform values');
      if (savingNow.current) return denied(savingReason);
      setEditing(undefined);
      setChosenView(next);
      return allowed;
    },
    reload: async () => {
      if (savingNow.current || reloadReason || unreadableNow.current.size || countChanges(pendingNow.current)) {
        return denied(
          reloadReason ?? (savingNow.current ? savingReason : 'Save or discard the unsaved changes to reload'),
        );
      }
      stateRef.current.busyEditing = false;
      setEditing(undefined);
      return load(current);
    },
    save,
    discard,
    setSidebarOpen: (target: 'desktop' | 'mobile', open: boolean) => {
      if (target === 'desktop') {
        setSidebarCollapsed(!open);
        writeSidebarCollapsed(!open);
      } else setDrawerOpen(open);
      return allowed;
    },
    setRowFormOpen: (open: boolean) => {
      showForm(open);
      return allowed;
    },
    openRow: (ref: RowRef) => {
      const row = resolve(ref);
      if (!row) return denied('The row reference is stale');
      setEditing(undefined);
      setOpenRow(row);
      showForm(true);
      return allowed;
    },
    clearOpenRow: () => {
      setOpenRow(undefined);
      return allowed;
    },
    openReference,
    dismissNotice: (id: string) => {
      if (id !== 'operation' || !notice) return denied('This notice cannot be dismissed');
      setNotice(undefined);
      return allowed;
    },
    setRowSelected: (ref: RowRef, selected: boolean) => setSelection([ref], selected),
    setVisibleRowsSelected: (selected: boolean) =>
      setSelection(
        rows
          .filter(({ row, index }) => !table || !isDeleted(pendingNow.current, rowIdOf(table, row, index)))
          .map(({ ref }) => ref),
        selected,
      ),
    deleteSelected: () => {
      const selected = selectedNow.current;
      if (savingNow.current || deleteReason || !selected.size)
        return denied(deleteReason ?? (savingNow.current ? savingReason : 'Select rows to delete'));
      setPending((now) => {
        let next = now;
        for (const key of selected) next = markDeleted(next, JSON.parse(key) as JsonValue);
        return next;
      });
      setSelected(new Set());
      setEditing(undefined);
      return allowed;
    },
    setRowDeleted: (ref: RowRef, deleted: boolean) => {
      const row = resolve(ref);
      if (savingNow.current || deleteReason || row?.row !== 'existing')
        return denied(deleteReason ?? (savingNow.current ? savingReason : 'This row cannot be deleted'));
      setPending((now) => (isDeleted(now, row.key) === deleted ? now : toggleDelete(now, row.key)));
      if (deleted) setSelection([ref], false);
      setEditing(undefined);
      return allowed;
    },
    removeNewRow: (ref: RowRef) => {
      const row = resolve(ref);
      if (savingNow.current || addReason || row?.row !== 'new')
        return denied(addReason ?? (savingNow.current ? savingReason : 'This new row no longer exists'));
      setPending((now) => removeInsert(now, row.id));
      newRefs.current.delete(row.id);
      const unreadable = unreadableNow.current;
      const remaining = new Map([...unreadable].filter(([, report]) => report.ref !== ref));
      if (remaining.size !== unreadable.size) setUnreadable(remaining);
      setEditing(undefined);
      return allowed;
    },
    beginCellEdit: (ref: RowRef, column: string) => changeCell(ref, column, 'begin'),
    endCellEdit: () => {
      setEditing(undefined);
      return allowed;
    },
    setCell: (ref: RowRef, column: string, value: JsonValue) => changeCell(ref, column, 'set', value),
    resetCell: (ref: RowRef, column: string) => changeCell(ref, column, 'reset'),
    revertCell: (ref: RowRef, column: string) => changeCell(ref, column, 'revert'),
    removeFieldEverywhere,
    openNewRecord: () => {
      if (savingNow.current || addReason) return denied(addReason ?? savingReason);
      setAdding(true);
      return allowed;
    },
    closeNewRecord,
    addRow,
    openSchema,
    backSchema,
    closeSchema,
  });

  const emptyReason: StudioEmptyReason | undefined =
    status !== 'ready'
      ? undefined
      : !table
        ? 'no-tables'
        : !storedRows.length
          ? 'empty-table'
          : !rows.length
            ? 'no-matches'
            : undefined;
  const modeledRows = storedRows.map(({ row, input, index, ref, defaulted, issues }) => ({
    ref,
    input: input ?? row,
    output: row,
    index,
    ...(table?.invalidRows ? { fileIndex: index } : {}),
    defaulted,
    issues,
    change: pending.edits[JSON.stringify(rowIdOf(table!, row, index))],
    deleted: isDeleted(pending, rowIdOf(table!, row, index)),
  }));
  const notices: StudioNotice[] = [];
  if (table?.invalidRows)
    notices.push({
      id: 'invalid-rows',
      kind: 'error',
      title: `${table.invalidRows} row${table.invalidRows === 1 ? '' : 's'} of ${table.name} fail validation`,
      description: `The table is shown as ${table.name}.jsonl holds it. Fix the marked cells and save; adding and deleting rows is off until every row passes.`,
    });
  if (meta?.problems.length && meta.tables.every((candidate) => !candidate.invalidRows))
    notices.push({
      id: 'problems',
      kind: 'error',
      title: 'Some rows failed validation',
      details: meta.problems,
      description: 'Fix them in the files; the studio reloads on its own.',
    });
  if (table?.readOnlyReason)
    notices.push({ id: 'read-only', kind: 'warning', title: 'Read-only', description: table.readOnlyReason });
  if (filesChanged)
    notices.push({
      id: 'files-changed',
      kind: 'warning',
      title: 'The files changed on disk',
      description: 'Discard your unsaved changes to see the current rows, or save them if they still apply.',
    });
  if (notice)
    notices.push({
      id: 'operation',
      kind: notice.kind,
      title: notice.title,
      details:
        notice.kind === 'error' ? notice.issues?.map((issue) => `${issuePath(issue)}: ${issue.message}`) : undefined,
    });
  const capability = (reason?: string) =>
    reason ? ({ allowed: false, reason } as const) : ({ allowed: true } as const);
  const state = {
    tables: meta?.tables ?? [],
    table,
    columns: shownTable?.columns ?? [],
    inputColumns: inputSideTable?.columns ?? [],
    dataDirs,
    rows: modeledRows,
    visibleRows: rows.map(({ index }) => modeledRows[index]),
    filter,
    tableFilter,
    view,
    availableViews: transformed ? (['input', 'output', 'both'] as const) : (['input'] as const),
    status,
    emptyReason,
    rowCounts: table ? { total: data ? storedRows.length : table.rowCount, visible: rows.length } : undefined,
    selectedRows: modeledRows
      .filter(({ index }) => selected.has(JSON.stringify(rowIdOf(table!, storedRows[index].row, index))))
      .map(({ ref }) => ref),
    changes: {
      inserts: pending.inserts.map((insert) => ({ ...insert, ref: newRefs.current.get(insert.id)! })),
      updates: Object.values(pending.edits),
      deletes: Object.values(pending.deletes),
      counts: {
        inserts: pending.inserts.length,
        updates: Object.keys(pending.edits).length,
        deletes: Object.keys(pending.deletes).length,
        total: changeCount,
      },
    },
    dirty,
    saving,
    editingCell: editing && refOf(editing) ? { ref: refOf(editing)!, column: editing.column } : undefined,
    validation: {
      rows: data?.issues ?? {},
      tables: meta?.problems ?? [],
      save: notice?.kind === 'error' ? (notice.issues ?? []) : [],
      unreadable: [...unreadable.values()],
    },
    notices,
    capabilities: {
      addRow: capability(addReason),
      deleteSelected: capability(deleteReason ?? (!selected.size ? 'Select rows to delete' : undefined)),
      reload: capability(reloadReason),
      save: capability(saveReason),
      discard: capability(saving ? savingReason : undefined),
      openSchema: capability(!table?.schemaFile ? 'No schema is available' : undefined),
      setCell: capability(editReason),
      setRowDeleted: capability(deleteReason),
      selectTable: capability(
        saving ? savingReason : dirty || unreadable.size ? 'Save or discard the unsaved changes' : undefined,
      ),
    },
    sidebar: { desktopOpen: !sidebarCollapsed, mobileOpen: drawerOpen },
    rowForm: { open: formShown, row: openRow && refOf(openRow) },
    newRecordOpen: adding,
    schema: {
      table: schemaDialog,
      trail: schemaTrail,
      result: activeSchema,
      tab: activeSchema && !('error' in activeSchema) && !activeSchema.definition ? ('code' as const) : schemaTab,
      status: !schemaDialog
        ? ('closed' as const)
        : !activeSchema
          ? ('loading' as const)
          : 'error' in activeSchema
            ? ('error' as const)
            : ('ready' as const),
    },
  };
  const newRecord = {
    open: adding,
    title: table ? `New row in ${table.name}` : 'New row',
    values: draft.values,
    dataDir: draft.dataDir,
    dataDirs,
    fields: draftFields,
    ...draftCheck,
    setDataDir: (dataDir: string) => {
      if (!activeDraft() || !dataDirs.includes(dataDir)) return denied('This directory cannot be selected');
      setDraft((now) => ({ ...now, dataDir }));
      return allowed;
    },
    canSubmit: !submitReason,
    submitReason,
    submit: () => {
      if (!activeDraft()) return denied('This draft is no longer active');
      const current = draftNow.current;
      if (current.invalid.size) return denied('Some fields contain unreadable input');
      return mutations.addRow(current.values, current.dataDir || undefined);
    },
  };
  function reportValidity(ref: RowRef, column: string, valid: boolean, source: symbol) {
    if (!valid && (editSession.current !== discards || !resolve(ref))) return denied('The row reference is stale');
    const current = unreadableNow.current;
    if (valid !== current.has(source)) return allowed;
    const next = new Map(current);
    if (valid) next.delete(source);
    else next.set(source, { ref, column });
    setUnreadable(next);
    return allowed;
  }
  return {
    actions: { ...mutations, schemaHref },
    state,
    newRecord,
    rowForm: { ...formRow, ...rowCheck },
    discards,
    meta,
    cellOf,
    resolve,
    formRow,
    rowCheck,
    reportValidity,
    setSchemaTab,
  };
}

function useCurrentActions<T extends object>(actions: T): T {
  const current = useRef<T | null>(actions);
  useLayoutEffect(() => {
    current.current = actions;
  }, [actions]);
  useLayoutEffect(
    () => () => {
      current.current = null;
    },
    [],
  );

  const [stable] = useState(
    () =>
      Object.fromEntries(
        Object.keys(actions).map((key) => [
          key,
          (...args: unknown[]) => {
            const action = current.current?.[key as keyof T] as ((...args: unknown[]) => unknown) | undefined;
            if (action) return action(...args);
            const result = denied('The editing session has ended');
            return key === 'save' || key === 'reload' ? Promise.resolve(result) : result;
          },
        ]),
      ) as T,
  );
  return stable;
}

const Controller = createContext<ReturnType<typeof useStudioController> | null>(null);

export function StudioSession({ children }: { children: ReactNode }) {
  const value = useStudioController();
  return <Controller.Provider value={value}>{children}</Controller.Provider>;
}

export function useController() {
  const value = useContext(Controller);
  if (!value) throw new Error('Studio parts and hooks require a StudioProvider');
  return value;
}

function rowIdOf(table: TableInfo, row: JsonObject, index: number): JsonValue {
  return table.primaryKey && table.invalidRows === 0 ? keyOf(row, table.primaryKey) : index;
}

/**
 * The cell at the head of a row, kept in view as the grid scrolls sideways. It is opaque, as the cells
 * scroll under it, and takes the tint of its row through a shadow over its background: the row's own
 * background is translucent, and would let them show through
 */
const SIDEBAR_KEY = 'lines-db-studio:sidebar-collapsed';

function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(collapsed: boolean): void {
  try {
    localStorage.setItem(SIDEBAR_KEY, String(collapsed));
  } catch {
    // Not kept for the next visit, which then starts expanded
  }
}

const FORM_KEY = 'lines-db-studio:form-shown';

/** Shown at first on a screen wide enough to keep the grid beside it */
function readFormShown(): boolean {
  try {
    const stored = localStorage.getItem(FORM_KEY);
    if (stored !== null) return stored === 'true';
  } catch {
    // Not remembered, so decided by the width of the screen
  }
  return typeof matchMedia === 'function' && matchMedia('(min-width: 1024px)').matches;
}

function writeFormShown(shown: boolean): void {
  try {
    localStorage.setItem(FORM_KEY, String(shown));
  } catch {
    // Not kept for the next visit, which then decides by the width of the screen
  }
}
