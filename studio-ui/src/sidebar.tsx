import { AlertTriangle, Database, Lock, Table2 } from 'lucide-react';
import { Tooltip } from '@/components/ui/tooltip';
import { CopyPath } from '@/components/copy-path';
import { cn } from '@/lib/utils';
import { StudioSidebarToggle, StudioTableSearch, type StudioSearchText } from './controls.js';
import { useController } from './controller.js';
import type { StudioButtonText, StudioPartProps } from './model.js';

export type StudioTableListText = {
  ariaLabel?: string;
  invalidRows?: (count: number) => string;
  invalidRowsLabel?: string;
  readOnly?: string;
};

export function StudioTableList({
  className,
  style,
  text,
  onSelect,
}: StudioPartProps & {
  text?: StudioTableListText;
  onSelect?: (name: string) => void;
}) {
  const { state, actions } = useController();
  const tables = state.tables.filter(({ name }) => name.toLowerCase().includes(state.tableFilter.toLowerCase()));
  return (
    <nav
      className={cn('flex-1 overflow-y-auto overscroll-none px-2 pb-2', className)}
      style={style}
      data-studio-part="table-list"
      aria-label={text?.ariaLabel ?? 'Tables'}
    >
      {tables.map((candidate) => (
        <button
          key={candidate.name}
          type="button"
          onClick={() => {
            if (actions.selectTable(candidate.name).ok) onSelect?.(candidate.name);
          }}
          aria-current={candidate.name === state.table?.name ? 'true' : undefined}
          className={cn(
            'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent',
            candidate.name === state.table?.name &&
              'bg-accent font-medium text-accent-foreground [&>svg:first-child]:text-primary',
          )}
        >
          <Table2 className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate">{candidate.name}</span>
          {candidate.invalidRows > 0 && (
            <Tooltip
              content={text?.invalidRows?.(candidate.invalidRows) ?? `${candidate.invalidRows} row(s) fail validation`}
            >
              <AlertTriangle
                className="size-3.5 text-destructive"
                aria-label={text?.invalidRowsLabel ?? 'Has rows that fail validation'}
              />
            </Tooltip>
          )}
          {candidate.readOnlyReason && (
            <Lock className="size-3 text-muted-foreground" role="img" aria-label={text?.readOnly ?? 'Read-only'} />
          )}
          <span className="font-mono text-xs text-muted-foreground tabular-nums">{candidate.rowCount}</span>
        </button>
      ))}
    </nav>
  );
}

export function StudioSidebar({
  className,
  style,
  presentation = 'responsive',
  text,
}: StudioPartProps & {
  presentation?: 'responsive' | 'inline';
  text?: {
    title?: string;
    search?: StudioSearchText;
    list?: StudioTableListText;
    desktopToggle?: StudioButtonText;
    mobileToggle?: StudioButtonText;
  };
}) {
  const {
    state: { sidebar },
    actions,
    meta,
  } = useController();
  const responsive = presentation === 'responsive';
  if (!responsive && !sidebar.desktopOpen && !sidebar.mobileOpen) return null;
  const close = () => actions.setSidebarOpen('mobile', false);
  return (
    <>
      {responsive && sidebar.mobileOpen && (
        <div className="fixed inset-0 z-30 bg-black/50 md:hidden" aria-hidden onClick={close} />
      )}
      <aside
        className={cn(
          'flex min-h-0 shrink-0 flex-col border-r bg-sidebar',
          responsive &&
            'fixed inset-y-0 left-0 z-40 w-64 transition-transform md:static md:w-60 md:translate-x-0 md:transition-none',
          responsive && !sidebar.mobileOpen && 'invisible -translate-x-full md:visible',
          responsive && !sidebar.desktopOpen && 'md:hidden',
          className,
        )}
        style={style}
        data-studio-part="sidebar"
        onKeyDown={
          responsive
            ? (event) => {
                if (event.key === 'Escape') close();
              }
            : undefined
        }
      >
        <div className="flex h-12 items-center gap-2 border-b px-4">
          <Database className="size-4 text-muted-foreground" />
          <span className="text-(length:--studio-text-title) font-semibold tracking-tight">
            {text?.title ?? 'lines-db studio'}
          </span>
          <StudioSidebarToggle
            target="desktop"
            className={cn('ml-auto', responsive && 'hidden md:inline-flex')}
            text={text?.desktopToggle}
          />
          {responsive && (
            <StudioSidebarToggle target="mobile" className="ml-auto md:hidden" text={text?.mobileToggle} />
          )}
        </div>
        <div className="p-2">
          <StudioTableSearch text={text?.search} />
        </div>
        <StudioTableList text={text?.list} onSelect={responsive ? close : undefined} />
        {meta && <CopyPath path={meta.dataDir} />}
      </aside>
    </>
  );
}
