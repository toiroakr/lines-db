import type { ComponentProps, ReactNode } from 'react';
import {
  FileCode,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sun,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { useScope } from '@/lib/scope';
import { useController } from './controller.js';
import type { ValueView } from './lib/sides.js';
import type { StudioButtonText, StudioPartProps, StudioRowCounts, StudioVisibility } from './model.js';

export type StudioButtonProps = StudioPartProps & { text?: StudioButtonText };
export type StudioConditionalButtonProps = StudioButtonProps & { visibility?: StudioVisibility };
export type StudioSearchText = { placeholder?: string; ariaLabel?: string };
export type StudioSearchProps = StudioPartProps & { text?: StudioSearchText };

function Control({
  text,
  label,
  hint,
  children,
  labelClassName,
  disabled,
  className,
  ...props
}: ComponentProps<typeof Button> & {
  text?: StudioButtonText;
  label: string;
  hint?: string;
  labelClassName?: string;
}) {
  const button = (
    <Button
      type="button"
      className={cn(
        disabled && 'disabled:pointer-events-auto',
        labelClassName === undefined && text?.label && 'w-auto px-2',
        className,
      )}
      aria-label={text?.ariaLabel ?? text?.label ?? label}
      disabled={disabled}
      title={disabled ? (text?.tooltip ?? hint ?? label) : undefined}
      {...props}
    >
      {children}
      {(labelClassName !== undefined || text?.label) && <span className={labelClassName}>{text?.label ?? label}</span>}
    </Button>
  );
  return <Tooltip content={text?.tooltip ?? hint ?? text?.label ?? label}>{button}</Tooltip>;
}

function SearchField({
  className,
  style,
  text,
  part,
  label,
  value,
  onChange,
}: StudioSearchProps & { part: string; label: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className={cn('relative', className)} style={style} data-studio-part={part}>
      <Search className="absolute top-2 left-2.5 size-4 text-muted-foreground" />
      <Input
        className="h-8 pl-8"
        data-studio-part={`${part}-input`}
        placeholder={text?.placeholder ?? label}
        aria-label={text?.ariaLabel ?? label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function StudioRowFilter(props: StudioSearchProps) {
  const { state, actions } = useController();
  return (
    <SearchField {...props} part="row-filter" label="Filter rows" value={state.filter} onChange={actions.setFilter} />
  );
}

export function StudioTableSearch(props: StudioSearchProps) {
  const { state, actions } = useController();
  return (
    <SearchField
      {...props}
      part="table-search"
      label="Search tables"
      value={state.tableFilter}
      onChange={actions.setTableFilter}
    />
  );
}

export function StudioTableTitle({ className, style, text }: StudioPartProps & { text?: { noTables?: string } }) {
  const { state } = useController();
  return (
    <h1
      className={cn('min-w-0 truncate text-(length:--studio-text-title) font-semibold', className)}
      style={style}
      data-studio-part="table-title"
    >
      {state.table?.name ?? text?.noTables ?? 'No tables'}
    </h1>
  );
}

export function StudioRowCount({
  className,
  style,
  text,
  format,
}: StudioPartProps & {
  text?: { rows?: string };
  format?: (counts: StudioRowCounts) => ReactNode;
}) {
  const { rowCounts } = useController().state;
  if (!rowCounts) return null;
  return (
    <Badge variant="outline" className={className} style={style} data-studio-part="row-count">
      {format ? format(rowCounts) : `${rowCounts.visible} of ${rowCounts.total} ${text?.rows ?? 'rows'}`}
    </Badge>
  );
}

const views = [
  { value: 'input', label: 'Input', hint: 'The values the file holds, which can be edited' },
  { value: 'output', label: 'Output', hint: 'The values the schema makes of them, which cannot be edited' },
  { value: 'both', label: 'Both', hint: 'Each value beside what the schema makes of it' },
] as const;

export function StudioViewSwitch({
  className,
  style,
  text,
  visibility = 'auto',
}: StudioPartProps & {
  text?: { ariaLabel?: string } & Partial<Record<ValueView, StudioButtonText>>;
  visibility?: StudioVisibility;
}) {
  const { state, actions } = useController();
  if (visibility === 'auto' && state.availableViews.length < 2) return null;
  const available: readonly ValueView[] = state.availableViews;
  return (
    <div
      role="group"
      aria-label={text?.ariaLabel ?? 'Values shown'}
      className={cn('flex rounded-md border', className)}
      style={style}
      data-studio-part="view-switch"
      data-view={state.view}
    >
      {views.map(({ value, hint, label }) => (
        <Control
          key={value}
          size="sm"
          variant={state.view === value ? 'secondary' : 'ghost'}
          className="h-7 rounded-none px-2 first:rounded-l-md last:rounded-r-md"
          aria-pressed={state.view === value}
          text={text?.[value]}
          hint={hint}
          label={label}
          labelClassName=""
          disabled={state.saving || available.length < 2}
          onClick={() => actions.setView(value)}
        />
      ))}
    </div>
  );
}

export function StudioSidebarToggle({
  target,
  className,
  text,
  ...props
}: StudioButtonProps & { target: 'desktop' | 'mobile' }) {
  const { state, actions } = useController();
  const open = target === 'desktop' ? state.sidebar.desktopOpen : state.sidebar.mobileOpen;
  const label =
    target === 'desktop'
      ? open
        ? 'Collapse the sidebar'
        : 'Expand the sidebar'
      : open
        ? 'Close the table list'
        : 'Open the table list';
  const Icon = target === 'desktop' ? (open ? PanelLeftClose : PanelLeftOpen) : open ? X : Menu;
  return (
    <Control
      {...props}
      text={text}
      label={label}
      size="icon"
      variant="ghost"
      className={cn('size-7', className)}
      aria-expanded={open}
      data-state={open ? 'open' : 'closed'}
      data-studio-part="sidebar-toggle"
      onClick={() => actions.setSidebarOpen(target, !open)}
    >
      <Icon className="size-4" />
    </Control>
  );
}

export function StudioSchemaButton({ visibility = 'auto', ...props }: StudioConditionalButtonProps) {
  const { state, actions } = useController();
  const { allowed } = state.capabilities.openSchema;
  if (!allowed && visibility === 'auto') return null;
  return (
    <Control
      {...props}
      size="sm"
      variant="outline"
      label="Schema"
      labelClassName="hidden sm:inline"
      disabled={!allowed}
      hint={state.capabilities.openSchema.allowed ? undefined : state.capabilities.openSchema.reason}
      data-studio-part="schema-button"
      onClick={() => actions.openSchema()}
    >
      <FileCode />
    </Control>
  );
}

export function StudioReloadButton({ className, ...props }: StudioButtonProps) {
  const { actions, state } = useController();
  const access = state.capabilities.reload;
  return (
    <Control
      {...props}
      className={cn('size-7', className)}
      size="icon"
      variant="ghost"
      label="Reload from the files"
      hint={access.allowed ? undefined : access.reason}
      disabled={!access.allowed}
      data-studio-part="reload-button"
      onClick={() => void actions.reload()}
    >
      <RefreshCw className="size-4" />
    </Control>
  );
}

export function StudioAddRowButton(props: StudioButtonProps) {
  const { state, actions } = useController();
  return (
    <Control
      {...props}
      size="sm"
      variant="outline"
      label="Add record"
      labelClassName="hidden sm:inline"
      disabled={!state.capabilities.addRow.allowed}
      hint={state.capabilities.addRow.allowed ? undefined : state.capabilities.addRow.reason}
      data-studio-part="add-row-button"
      onClick={actions.openNewRecord}
    >
      <Plus />
    </Control>
  );
}

export function StudioDeleteSelectedButton({
  className,
  style,
  text,
  visibility = 'auto',
  format,
}: StudioConditionalButtonProps & {
  format?: (selectedCount: number) => ReactNode;
}) {
  const { state, actions } = useController();
  const count = state.selectedRows.length;
  if (!count && visibility === 'auto') return null;
  const label = text?.label ?? 'Delete';
  return (
    <Control
      className={cn('text-destructive', className)}
      style={style}
      text={{ ariaLabel: text?.ariaLabel ?? `${label} ${count}`, tooltip: text?.tooltip ?? text?.label }}
      label={`${label} ${count}`}
      size="sm"
      variant="outline"
      data-studio-part="delete-selected-button"
      disabled={!state.capabilities.deleteSelected.allowed}
      onClick={actions.deleteSelected}
    >
      <Trash2 />
      {format ? (
        format(count)
      ) : (
        <>
          <span className={text?.label ? undefined : 'hidden sm:inline'}>{label}</span> {count}
        </>
      )}
    </Control>
  );
}

export function StudioRowFormToggle({ className, ...props }: StudioButtonProps) {
  const { state, actions } = useController();
  const { open } = state.rowForm;
  const Icon = open ? PanelRightClose : PanelRightOpen;
  return (
    <Control
      {...props}
      className={cn('size-7', className)}
      size="icon"
      variant="ghost"
      label={open ? 'Hide the row form' : 'Show the row form'}
      aria-pressed={open}
      data-state={open ? 'open' : 'closed'}
      data-studio-part="row-form-toggle"
      onClick={() => actions.setRowFormOpen(!open)}
    >
      <Icon className="size-4" />
    </Control>
  );
}

export function StudioSaveButton({ className, ...props }: StudioButtonProps) {
  const { state, actions } = useController();
  const { total } = state.changes.counts;
  return (
    <Control
      {...props}
      className={cn('bg-success text-success-foreground hover:bg-success/90', className)}
      size="sm"
      label={`Save ${total} change${total === 1 ? '' : 's'}`}
      labelClassName=""
      disabled={!state.capabilities.save.allowed}
      data-studio-part="save-button"
      onClick={() => void actions.save()}
    >
      <Save />
    </Control>
  );
}

export function StudioDiscardButton(props: StudioButtonProps) {
  const { state, actions } = useController();
  return (
    <Control
      {...props}
      size="sm"
      variant="ghost"
      label="Discard"
      labelClassName=""
      disabled={!state.capabilities.discard.allowed}
      data-studio-part="discard-button"
      onClick={actions.discard}
    >
      <Undo2 />
    </Control>
  );
}

export function StudioSaveBar({
  className,
  style,
  text,
  children,
}: StudioPartProps & {
  text?: {
    summary?: (count: number, table?: string) => ReactNode;
    detail?: (table?: string) => ReactNode;
    save?: StudioButtonText;
    discard?: StudioButtonText;
  };
  children?: ReactNode;
}) {
  const { state } = useController();
  if (!state.dirty) return null;
  const count = state.changes.counts.total;
  const table = state.table?.name;
  return (
    <div
      role="status"
      data-studio-part="save-bar"
      className={cn(
        'flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 bg-changed/60 px-2 py-2 text-sm shadow-[inset_0_1px_0_var(--changed-foreground)] sm:px-4',
        className,
      )}
      style={style}
    >
      <span className="flex size-6 items-center justify-center rounded-full bg-changed-foreground font-mono text-xs font-semibold text-background tabular-nums">
        {count}
      </span>
      <span>
        <span className="font-medium">
          {text?.summary ? text.summary(count, table) : `Unsaved change${count === 1 ? '' : 's'} to ${table}`}
        </span>
        <span className="hidden text-muted-foreground sm:inline">
          {text?.detail ? text.detail(table) : ` — not written to ${table}.jsonl until you save`}
        </span>
      </span>
      <div className="ml-auto flex items-center gap-2">
        {children === undefined ? (
          <>
            <StudioDiscardButton text={text?.discard} />
            <StudioSaveButton text={text?.save} />
          </>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

export function StudioThemeToggle({ className, ...props }: StudioButtonProps) {
  const { theme, cycleTheme } = useScope();
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;
  return (
    <Control
      {...props}
      variant="ghost"
      size="icon"
      className={cn('size-7', className)}
      label={`Theme: ${theme === 'system' ? 'as the system' : theme}`}
      data-studio-part="theme-toggle"
      onClick={cycleTheme}
    >
      <Icon className="size-4" />
    </Control>
  );
}
