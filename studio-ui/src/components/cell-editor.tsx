import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, CircleAlert, Eraser, LoaderCircle, Pencil, RotateCcw, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, TextLines } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ValueField } from '@/components/value-field';
import type { Column, Issue, JsonValue } from '@/lib/types';
import type { Batch } from '@/lib/pending';
import { issuePath, issuesFor, useLiveCheck } from '@/lib/check';
import { absentText, editableText, isBoolean, isNumber, parseInput } from '@/lib/values';
import { cn } from '@/lib/utils';

export interface CellEditorProps {
  table: string;
  column: Column;
  value: JsonValue | undefined;
  /** The changes saving would send if the cell took this value, to check before it is set */
  preview: (value: JsonValue) => Batch;
  /** What made the value fail validation when the row was read, shown until it is edited */
  initialIssues?: Issue[];
  /** Removes the field from the row, leaving its value to the schema */
  canUseDefault: boolean;
  /** Offered when the cell has a pending change */
  canRevert: boolean;
  onApply: (value: JsonValue) => void;
  onUseDefault: () => void;
  onRevert: () => void;
  onClose: () => void;
  onValidity?: (valid: boolean, source: symbol) => void;
}

export function CellEditor({
  table,
  column,
  value,
  preview,
  initialIssues = [],
  canUseDefault,
  canRevert,
  onApply,
  onUseDefault,
  onRevert,
  onClose,
  onValidity,
}: CellEditorProps) {
  const initial = useMemo(
    () => (isBoolean(column) ? (typeof value === 'boolean' ? String(value) : '') : editableText(column, value)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [text, setText] = useState(initial);
  const [editAnyway, setEditAnyway] = useState(false);
  const [fieldsValid, setFieldsValid] = useState(true);
  const parsed = useMemo(() => parseInput(column, text), [column, text]);
  const edited = text !== initial;
  const { result, checking } = useLiveCheck(table, edited && 'value' in parsed ? preview(parsed.value) : undefined);
  const issues = edited ? issuesFor(column.name, result) : initialIssues;
  const checkFailed = result && !result.ok && 'failed' in result ? result.failed : undefined;
  const json = column.type === 'JSON';
  const [source] = useState(() => Symbol());
  const report = useRef(onValidity);
  report.current = onValidity;
  const valid = fieldsValid && (json || !edited || !('error' in parsed));
  useEffect(() => {
    report.current?.(valid, source);
  }, [valid, source]);
  useEffect(
    () => () => {
      report.current?.(true, source);
    },
    [source],
  );

  if (column.unknown && !editAnyway) {
    return (
      <div className="grid gap-3" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-medium">{column.name}</span>
          <Badge variant="outline" kind="not-in-schema">
            not in schema
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          The schema of {table} looks to refuse {column.name} as a key: removing it clears its issues, and no row that
          passes has it. Remove it from this row.
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          {canUseDefault && (
            <Button size="sm" variant="outline" className="text-destructive" onClick={onUseDefault} autoFocus>
              <Trash2 /> Remove from row
            </Button>
          )}
          {canRevert && (
            <Button size="sm" variant="ghost" onClick={onRevert}>
              <RotateCcw /> Revert
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto text-muted-foreground"
            onClick={() => setEditAnyway(true)}
          >
            <Pencil /> Edit the value
          </Button>
        </div>
      </div>
    );
  }

  const canRemove = canUseDefault && column.optional !== false;
  // Not closed unchanged for a value the schema filled in: setting it as it is writes it to the file
  const unchanged = (next: JsonValue) =>
    canUseDefault && value !== undefined && JSON.stringify(next) === JSON.stringify(value);
  const set = (next: JsonValue) => (unchanged(next) ? onClose() : onApply(next));
  const apply = () => {
    if ('value' in parsed && fieldsValid) set(parsed.value);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
    if (json && event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      apply();
    }
    if (!json && event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      apply();
    }
  };

  return (
    <div className="grid gap-3" onKeyDown={onKeyDown}>
      <div className="flex items-center gap-2 pr-6">
        <span className="font-mono text-sm font-medium">{column.name}</span>
        <Badge variant="outline" kind="field-type">
          {isBoolean(column) ? 'BOOLEAN' : column.type}
        </Badge>
        <Status
          edited={edited}
          parseError={'error' in parsed ? parsed.error : undefined}
          checking={checking}
          checkFailed={checkFailed}
          issues={issues.length}
          checked={result !== undefined}
        />
      </div>
      {isBoolean(column) ? (
        <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
          {['true', 'false'].map((option) => (
            <button
              key={option}
              type="button"
              autoFocus={text === option}
              aria-pressed={text === option}
              onClick={() => setText(option)}
              className={`rounded-sm py-1 font-mono text-xs ${text === option ? 'bg-background shadow-sm' : 'text-muted-foreground'}`}
            >
              {option}
            </button>
          ))}
        </div>
      ) : json ? (
        // Not the JSON editor at first: the form shows what the value holds, and each block can switch to JSON
        <ValueField
          path={[column.name]}
          value={'value' in parsed ? parsed.value : (value ?? null)}
          issues={issues}
          leeway={column.nested}
          onChange={(next) => setText(JSON.stringify(next, null, 2))}
          onValidity={setFieldsValid}
        />
      ) : isNumber(column) ? (
        <Input
          autoFocus
          className="font-mono"
          aria-label={column.name}
          inputMode="decimal"
          aria-invalid={'error' in parsed || issues.length > 0}
          placeholder={edited ? undefined : absentText(value)}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      ) : (
        <TextLines
          autoFocus
          className="font-mono"
          aria-label={column.name}
          aria-invalid={'error' in parsed || issues.length > 0}
          placeholder={edited ? undefined : absentText(value)}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      )}
      {edited && 'error' in parsed && <p className="text-xs text-destructive">{parsed.error}</p>}
      {issues.length > 0 && (
        <ul className="grid gap-1 rounded-md border border-destructive/30 bg-destructive/5 p-2 font-mono text-xs text-destructive">
          {issues.map((issue, index) => (
            <li key={index}>
              {issuePath(issue)}: {issue.message}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button size="sm" onClick={apply} disabled={'error' in parsed || !fieldsValid}>
          <Check /> Set
        </Button>
        {canRemove && (
          <Button size="sm" variant="outline" onClick={onUseDefault}>
            <Eraser /> Remove field
          </Button>
        )}
        {canRevert && (
          <Button size="sm" variant="ghost" onClick={onRevert}>
            <RotateCcw /> Revert
          </Button>
        )}
        {column.nullable !== false && (
          <Button size="sm" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => set(null)}>
            <X /> Set null
          </Button>
        )}
      </div>
      <p className="text-(length:--studio-text-meta) text-muted-foreground">
        {json ? '⌘↵' : '↵'} to set{!json && !isNumber(column) && !isBoolean(column) ? ' · ⇧↵ for a new line' : ''} · Esc
        to close · nothing is written until you save
      </p>
    </div>
  );
}

function Status({
  edited,
  parseError,
  checking,
  checkFailed,
  issues,
  checked,
}: {
  edited: boolean;
  parseError?: string;
  checking: boolean;
  checkFailed?: string;
  issues: number;
  checked: boolean;
}) {
  if (!edited) return null;
  const [icon, label, tone] = parseError
    ? [<CircleAlert key="i" />, 'Invalid', 'text-destructive']
    : checkFailed && !checking
      ? [<CircleAlert key="i" />, 'Not checked', 'text-muted-foreground']
      : checking || !checked
        ? [<LoaderCircle key="i" className="animate-spin" />, 'Checking', 'text-muted-foreground']
        : issues > 0
          ? [<CircleAlert key="i" />, `${issues} issue${issues === 1 ? '' : 's'}`, 'text-destructive']
          : [<Check key="i" />, 'Valid', 'text-emerald-600 dark:text-emerald-400'];
  return (
    <span
      className={cn('ml-auto flex items-center gap-1 text-xs [&_svg]:size-3.5', tone)}
      aria-live="polite"
      title={checkFailed && `The value could not be checked: ${checkFailed}. Saving still validates it.`}
    >
      {icon}
      {label}
    </span>
  );
}
