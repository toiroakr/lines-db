import { useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { CircleAlert, KeyRound, Trash2, Undo2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { Tooltip } from '@/components/ui/tooltip';
import { CellEditor } from '@/components/cell-editor';
import { SideBadge } from '@/components/side-badge';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cellText, isBoolean } from '@/lib/values';
import { cn } from '@/lib/utils';
import { issuePath } from '@/lib/check';
import type { Column, Issue, JsonValue } from './lib/types.js';
import type { Batch } from './lib/pending.js';
import { useController } from './controller.js';
import type { RowRef, StudioEmptyReason, StudioPartProps } from './model.js';

export type StudioDataGridProps = StudioPartProps & {
  text?: { noRows?: string; selectAll?: string; selectRow?: string; undoDelete?: string; removeNewRow?: string };
  renderEmpty?: (reason: StudioEmptyReason) => ReactNode;
};

export function StudioDataGrid({ className, style, text, renderEmpty }: StudioDataGridProps) {
  const { state, actions, resolve, cellOf, reportValidity } = useController();
  const firstClickRow = useRef<RowRef | undefined>(undefined);
  const table = state.table;
  const rows = state.visibleRows;
  if (renderEmpty && state.emptyReason && state.changes.inserts.length === 0) {
    return (
      <div className={className} style={style} data-studio-part="data-grid" data-view={state.view}>
        {renderEmpty(state.emptyReason)}
      </div>
    );
  }
  if (!table) return null;
  const byIndex = table.invalidRows > 0;
  const writable = !table.readOnlyReason && (byIndex || table.primaryKey !== null);
  const selectable = writable && !byIndex;
  const selected = new Set(state.selectedRows);
  const selectableRows = rows.filter((row) => !row.deleted);
  const allSelected = selectableRows.length > 0 && selectableRows.every((row) => selected.has(row.ref));
  const formOpen = state.rowForm.open;
  const onRowClick = (event: MouseEvent<HTMLTableRowElement>, ref: RowRef) => {
    const inRow = event.currentTarget.contains(event.target as Node);
    if (formOpen) {
      if (inRow) actions.openRow(ref);
    } else if (event.detail === 1) {
      firstClickRow.current = inRow ? ref : undefined;
    }
  };
  const onRowDoubleClick = (event: MouseEvent<HTMLTableRowElement>, ref: RowRef) => {
    // The double-click target alone cannot tell where the gesture began after a JSON dialog opens.
    const startedInRow = firstClickRow.current === ref;
    firstClickRow.current = undefined;
    if (startedInRow || event.currentTarget.contains(event.target as Node)) actions.openRow(ref);
  };
  const isOpen = (ref: RowRef) => formOpen && state.rowForm.row === ref;
  const insertColumns = state.inputColumns.filter((column) => state.view !== 'output' || !column.inputOnly);
  const renderCell = (ref: RowRef, column: Column) => {
    const open = resolve(ref);
    const cell = open && cellOf(open, column.name, ref.kind === 'stored' ? ref.index : undefined);
    if (!cell) return null;
    return (
      <Cell
        key={column.name}
        table={table.name}
        column={column}
        value={cell.value}
        output={cell.outputShown}
        issues={cell.issues}
        preview={cell.preview}
        state={cell.state}
        readOnly={cell.readOnly}
        formOpen={formOpen}
        isEditing={state.editingCell?.ref === ref && state.editingCell.column === column.name}
        onOpen={() => actions.beginCellEdit(ref, column.name)}
        onClose={actions.endCellEdit}
        canUseDefault={cell.canUseDefault}
        canRevert={cell.canRevert}
        onValidity={(valid, source) => reportValidity(ref, column.name, valid, source)}
        onApply={(value) => actions.setCell(ref, column.name, value)}
        onUseDefault={() => actions.resetCell(ref, column.name)}
        onRevert={() => actions.revertCell(ref, column.name)}
      />
    );
  };

  return (
    <div
      className={cn('min-h-0 overflow-auto overscroll-none border-t', state.saving && 'opacity-60', className)}
      style={style}
      data-studio-part="data-grid"
      data-view={state.view}
      inert={state.saving}
    >
      <table className="w-max min-w-full border-separate border-spacing-0 text-sm">
        <thead className="sticky top-0 z-10 bg-header">
          <tr>
            {selectable && (
              <th className={cn('w-10 border-b px-3 py-2', LEAD_HEAD)}>
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={() => actions.setVisibleRowsSelected(!allSelected)}
                  aria-label={text?.selectAll ?? 'Select all rows'}
                />
              </th>
            )}
            {byIndex && <th className={cn('w-10 border-b px-3 py-2', LEAD_HEAD)} aria-label="Validation" />}
            {state.columns.map((column) => (
              <th
                key={column.name}
                className="border-b border-l bg-header px-3 py-2 text-left font-medium first:border-l-0"
              >
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  {column.primaryKey && <KeyRound className="size-3.5 text-amber-500" />}
                  <span className="font-mono text-xs" data-studio-part="column-name">
                    {column.name}
                  </span>
                  <span
                    className="text-(length:--studio-text-meta) font-normal text-muted-foreground uppercase"
                    data-studio-part="column-type"
                  >
                    {isBoolean(column) ? 'boolean' : column.type.toLowerCase()}
                  </span>
                  {column.inputOnly && (
                    <Tooltip content="Only the file holds this field: the schema renames or removes it, so it cannot be edited here">
                      <Badge variant="outline" kind="file-only" className="font-sans">
                        file only
                      </Badge>
                    </Tooltip>
                  )}
                  {column.outputOnly && (
                    <Tooltip content="The schema makes this field from others; edit the fields of the file instead">
                      <Badge variant="outline" kind="made-by-schema" className="font-sans">
                        made by the schema
                      </Badge>
                    </Tooltip>
                  )}
                  {column.unknown && (
                    <Tooltip content="The schema refuses this key; a row can only have it removed">
                      <Badge
                        variant="outline"
                        kind="not-in-schema"
                        className="border-destructive/50 font-sans text-destructive"
                      >
                        not in schema
                      </Badge>
                    </Tooltip>
                  )}
                  {column.unknown && writable && state.view !== 'output' && (
                    <Tooltip content={`Remove ${column.name} from every row`}>
                      <button
                        type="button"
                        className="rounded-sm p-0.5 text-destructive hover:bg-destructive/10"
                        aria-label={`Remove ${column.name} from every row`}
                        onClick={() => actions.removeFieldEverywhere(column.name)}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </Tooltip>
                  )}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {state.changes.inserts.map((insert) => (
            <tr
              key={insert.id}
              className={cn('bg-added/40', isOpen(insert.ref) && 'bg-accent')}
              style={tintOf(isOpen(insert.ref) ? 'var(--accent)' : mix('--added', 40))}
              onClick={(event) => onRowClick(event, insert.ref)}
              onDoubleClick={formOpen ? undefined : (event) => onRowDoubleClick(event, insert.ref)}
            >
              <td data-lead className={cn('border-b px-3 py-1.5', LEAD)}>
                <Tooltip content="Remove this new row">
                  <button
                    type="button"
                    onClick={() => actions.removeNewRow(insert.ref)}
                    aria-label={text?.removeNewRow ?? 'Remove new row'}
                  >
                    <X className="size-4 text-muted-foreground" />
                  </button>
                </Tooltip>
              </td>
              {insertColumns.map((column) => renderCell(insert.ref, column))}
            </tr>
          ))}
          {rows.map(({ index: rowIndex, issues, ref, deleted }) => {
            return (
              <tr
                key={rowIndex}
                className={cn(
                  'group',
                  // Not the lead cell: it covers the cells that scroll under it, which would show through
                  deleted && 'bg-removed/50 line-through [&>td:not([data-lead])]:opacity-70',
                  issues.length > 0 && 'bg-destructive/10',
                  isOpen(ref) && 'bg-accent',
                )}
                onClick={(event) => onRowClick(event, ref)}
                onDoubleClick={formOpen ? undefined : (event) => onRowDoubleClick(event, ref)}
                style={tintOf(
                  isOpen(ref)
                    ? 'var(--accent)'
                    : issues.length > 0
                      ? mix('--destructive', 10)
                      : deleted
                        ? mix('--removed', 50)
                        : undefined,
                )}
              >
                {byIndex && (
                  <td data-lead className={cn('border-b px-3 py-1.5', LEAD)}>
                    {issues.length > 0 && (
                      <Tooltip
                        content={
                          <ul className="grid gap-0.5 font-mono text-xs">
                            {issues.map((issue, at) => (
                              <li key={at}>
                                {issuePath(issue)}: {issue.message}
                              </li>
                            ))}
                          </ul>
                        }
                      >
                        <button
                          type="button"
                          className="flex rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          aria-label={`Row ${rowIndex + 1} fails validation: ${describeIssues(issues)}`}
                        >
                          <CircleAlert className="size-4 text-destructive" aria-hidden />
                        </button>
                      </Tooltip>
                    )}
                  </td>
                )}
                {selectable && (
                  <td data-lead className={cn('border-b px-3 py-1.5', LEAD)}>
                    {deleted ? (
                      <Tooltip content="Keep this row">
                        <button
                          type="button"
                          onClick={() => actions.setRowDeleted(ref, false)}
                          aria-label={text?.undoDelete ?? 'Undo delete'}
                        >
                          <Undo2 className="size-4 text-muted-foreground" />
                        </button>
                      </Tooltip>
                    ) : (
                      <Checkbox
                        checked={selected.has(ref)}
                        onCheckedChange={(checked) => actions.setRowSelected(ref, checked === true)}
                        aria-label={text?.selectRow ?? 'Select row'}
                      />
                    )}
                  </td>
                )}
                {state.columns.map((column) => renderCell(ref, column))}
              </tr>
            );
          })}
          {rows.length === 0 && state.changes.inserts.length === 0 && (
            <tr>
              <td
                colSpan={state.columns.length + (selectable || byIndex ? 1 : 0)}
                className="px-4 py-12 text-center text-sm text-muted-foreground"
              >
                {text?.noRows ?? 'No rows'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

type CellState = 'file' | 'default' | 'changed' | 'reset' | 'set' | 'unset';

interface CellProps {
  table: string;
  column: Column;
  value: JsonValue | undefined;
  /** The value the schema makes of it, shown beside it when the table shows both sides */
  output?: JsonValue;
  /** What makes the value fail validation, marked on the cell */
  issues?: Issue[];
  preview: (value: JsonValue) => Batch;
  state: CellState;
  readOnly?: boolean;
  /** Whether a row is open in the form: a click then picks the row, and a double click edits the cell */
  formOpen?: boolean;
  isEditing: boolean;
  onOpen: () => void;
  onClose: () => void;
  onValidity: (valid: boolean, source: symbol) => void;
  canUseDefault: boolean;
  canRevert: boolean;
  onApply: (value: JsonValue) => void;
  onUseDefault: () => void;
  onRevert: () => void;
}

function Cell({
  column,
  value,
  output,
  issues = [],
  state,
  readOnly,
  formOpen,
  isEditing,
  onOpen,
  onClose,
  ...editor
}: CellProps) {
  const json = column.type === 'JSON' && !column.unknown;
  const content =
    state === 'reset' ? (
      <span className="text-muted-foreground italic line-through">removed</span>
    ) : state === 'unset' ? (
      <span className="text-muted-foreground italic">default</span>
    ) : value === null ? (
      <span className="text-muted-foreground italic">null</span>
    ) : (
      <span className={cn(state === 'default' && 'text-muted-foreground')}>{cellText(value)}</span>
    );

  const contents = (
    <>
      {output === undefined ? (
        <span className="truncate">{content}</span>
      ) : (
        <span className="flex min-w-0 flex-col gap-1">
          <span className="flex min-w-0 items-center gap-1.5" data-side="in">
            <SideBadge side="in" />
            <span className="truncate">{content}</span>
          </span>
          <Tooltip content="What the schema makes of this value; not editable">
            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground" data-side="out">
              <SideBadge side="out" />
              <span className="truncate">{output === null ? 'null' : cellText(output)}</span>
            </span>
          </Tooltip>
        </span>
      )}
      {issues.length > 0 && (
        <Tooltip
          content={
            <ul className="grid gap-0.5 font-mono text-xs">
              {issues.map((issue, at) => (
                <li key={at}>
                  {issuePath(issue)}: {issue.message}
                </li>
              ))}
            </ul>
          }
        >
          <CircleAlert className="size-3.5 shrink-0 text-destructive" aria-hidden />
        </Tooltip>
      )}
      {state === 'default' && (
        <Tooltip content="Filled in by the schema; not written in the file">
          <Badge variant="outline" kind="default" className="font-sans">
            default
          </Badge>
        </Tooltip>
      )}
    </>
  );
  const cell = (
    <td
      className={cn(
        'max-w-80 border-b border-l p-0 font-mono text-xs whitespace-nowrap first:border-l-0',
        !readOnly && 'hover:bg-accent/60',
        (state === 'changed' || state === 'reset') && 'bg-changed/60 shadow-[inset_2px_0_0_var(--changed-foreground)]',
        issues.length > 0 && 'bg-destructive/15 shadow-[inset_0_0_0_1px_var(--destructive)]',
        isEditing && 'ring-2 ring-ring ring-inset',
      )}
    >
      {readOnly ? (
        <div className="flex items-center gap-1.5 px-3 py-1.5">{contents}</div>
      ) : (
        // Not the cell itself: a table cell given a button role would no longer read as part of its row
        <button
          type="button"
          className="flex w-full cursor-pointer items-center gap-1.5 px-3 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={formOpen ? undefined : onOpen}
          onDoubleClick={formOpen ? onOpen : undefined}
          aria-label={
            issues.length > 0
              ? `Edit ${column.name}, which fails validation: ${describeIssues(issues)}`
              : `Edit ${column.name}`
          }
          aria-haspopup="dialog"
        >
          {contents}
        </button>
      )}
    </td>
  );
  const editorOf = <CellEditor column={column} value={value} initialIssues={issues} onClose={onClose} {...editor} />;

  if (json) {
    return (
      <>
        {cell}
        <Dialog open={isEditing} onOpenChange={(open) => (open ? onOpen() : onClose())}>
          <DialogContent>
            <DialogTitle className="sr-only">Edit {column.name}</DialogTitle>
            <DialogDescription className="sr-only">Edit the JSON value of {column.name}</DialogDescription>
            {editorOf}
          </DialogContent>
        </Dialog>
      </>
    );
  }
  return (
    <Popover open={isEditing} onOpenChange={(open) => (open ? onOpen() : onClose())}>
      <PopoverAnchor asChild>{cell}</PopoverAnchor>
      <PopoverContent onOpenAutoFocus={(event) => event.preventDefault()}>{editorOf}</PopoverContent>
    </Popover>
  );
}

const LEAD = 'sticky left-0 z-[1] border-r bg-background shadow-[inset_0_0_0_9999px_var(--row-tint,transparent)]';
const LEAD_HEAD = 'sticky left-0 z-[2] border-r bg-header';
const mix = (color: string, percent: number) => `color-mix(in oklab, var(${color}) ${percent}%, transparent)`;
const tintOf = (tint: string | undefined) => (tint ? ({ '--row-tint': tint } as CSSProperties) : undefined);

/** The issues as one sentence, for a control whose tooltip lists them */
function describeIssues(issues: Issue[]): string {
  return issues.map((issue) => `${issuePath(issue)}: ${issue.message}`).join('; ');
}
