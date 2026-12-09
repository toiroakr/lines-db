import { cn } from '@/lib/utils';
import {
  StudioAddRowButton,
  StudioDeleteSelectedButton,
  StudioReloadButton,
  StudioRowCount,
  StudioRowFilter,
  StudioRowFormToggle,
  StudioSaveBar,
  StudioSchemaButton,
  StudioSidebarToggle,
  StudioTableTitle,
  StudioThemeToggle,
  StudioViewSwitch,
} from './controls.js';
import { StudioSidebar } from './sidebar.js';
import { StudioDataGrid } from './grid.js';
import { StudioNotifications } from './notifications.js';
import { StudioNewRecordDialog, StudioRowForm, StudioSchemaDialog } from './panels.js';
import { useStudioState } from './hooks.js';
import type { StudioPartProps } from './model.js';

export function StudioDefaultLayout({ className, style }: StudioPartProps) {
  const { sidebar } = useStudioState();
  return (
    <div className={cn('flex h-full', className)} style={style} data-studio-part="default-layout">
      <StudioSidebar presentation="responsive" />
      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-2 border-b px-2 py-2 sm:px-4">
          {!sidebar.mobileOpen && <StudioSidebarToggle target="mobile" className="md:hidden" />}
          {!sidebar.desktopOpen && <StudioSidebarToggle target="desktop" className="hidden md:inline-flex" />}
          <StudioTableTitle />
          <StudioRowCount />
        </header>
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 border-b px-2 py-2 sm:px-4"
          role="group"
          aria-label="Table and row controls"
        >
          <StudioRowFilter className="w-full sm:w-64" />
          <StudioViewSwitch />
          <StudioSchemaButton />
          <StudioReloadButton />
          <StudioAddRowButton />
          <StudioDeleteSelectedButton />
          <StudioRowFormToggle className="ml-auto" />
        </div>
        <StudioNotifications className="px-2 pt-3 sm:px-4" />
        <StudioDataGrid className="min-h-0 flex-1" />
        <footer className="mt-auto flex shrink-0 items-center gap-2 border-t pr-2 sm:pr-4">
          <StudioSaveBar className="min-w-0 flex-1" />
          <StudioThemeToggle className="ml-auto" />
        </footer>
      </main>
      <StudioRowForm presentation="drawer" />
      <StudioNewRecordDialog />
      <StudioSchemaDialog />
    </div>
  );
}
