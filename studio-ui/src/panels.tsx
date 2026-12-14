import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { RecordFormView, FormField, RowIssues, type RowFormText } from './components/record-form.js';
import { SchemaContent, type SchemaText } from './components/schema-viewer.js';
import { cn } from '@/lib/utils';
import { useController } from './controller.js';
import type { StudioPartProps } from './model.js';

export function StudioRowForm({
  className,
  style,
  presentation = 'drawer',
  text,
  renderEmpty,
}: StudioPartProps & {
  presentation?: 'drawer' | 'inline';
  text?: RowFormText;
  renderEmpty?: () => ReactNode;
}) {
  const { state, discards, formRow, rowCheck, actions } = useController();
  if (!state.table || !state.rowForm.open) return null;
  return (
    <RecordFormView
      key={discards}
      row={formRow}
      checked={rowCheck.result}
      onClose={() => actions.setRowFormOpen(false)}
      className={className}
      style={style}
      presentation={presentation}
      text={text}
      renderEmpty={renderEmpty}
    />
  );
}

function CurrentSchema({ modal, text }: { modal?: boolean; text?: SchemaText }) {
  const {
    state: { schema },
    actions,
    setSchemaTab,
  } = useController();
  if (!schema.table?.schemaFile) return null;
  return (
    <SchemaContent
      table={schema.table.name}
      file={schema.table.schemaFile}
      backTo={schema.trail.at(-1)}
      hrefOf={actions.schemaHref}
      onOpenSchema={actions.openSchema}
      onBack={actions.backSchema}
      schema={schema.result}
      tab={schema.tab}
      onTabChange={setSchemaTab}
      text={text}
      modal={modal}
    />
  );
}

type SchemaProps = StudioPartProps & { text?: SchemaText };

export function StudioSchemaPanel({ className, style, text }: SchemaProps) {
  if (!useController().state.schema.table) return null;
  return (
    <section className={cn('grid gap-4', className)} style={style} data-studio-part="schema-panel">
      <CurrentSchema text={text} />
    </section>
  );
}

export function StudioSchemaDialog({ className, style, text }: SchemaProps) {
  const { state, actions } = useController();
  return (
    <Dialog
      open={Boolean(state.schema.table)}
      onOpenChange={(open) => {
        if (!open) actions.closeSchema();
      }}
    >
      <DialogContent className={className} style={style} closeLabel={text?.close} data-studio-part="schema-dialog">
        <CurrentSchema text={text} modal />
      </DialogContent>
    </Dialog>
  );
}

export type StudioNewRecordText = {
  title?: (table: string) => string;
  description?: string;
  close?: string;
  dataDirectory?: string;
  chooseDirectory?: string;
  submit?: string;
};
type NewRecordProps = StudioPartProps & { text?: StudioNewRecordText };

export function StudioNewRecordForm({ className, style, text }: NewRecordProps) {
  const { newRecord } = useController();
  if (!newRecord.open) return null;
  const label = text?.dataDirectory ?? 'Data directory';
  return (
    <form
      className={cn('grid gap-4', className)}
      style={style}
      data-studio-part="new-record-form"
      onSubmit={(event) => {
        event.preventDefault();
        newRecord.submit();
      }}
    >
      {newRecord.dataDirs.length > 1 && (
        <label className="grid gap-1 text-xs">
          {label}
          <select
            aria-label={label}
            className="h-9 rounded-md border bg-background px-3"
            value={newRecord.dataDir}
            onChange={(event) => newRecord.setDataDir(event.target.value)}
          >
            <option value="" disabled>
              {text?.chooseDirectory ?? 'Choose where to save this row'}
            </option>
            {newRecord.dataDirs.map((dir) => (
              <option key={dir} value={dir}>
                {dir}
              </option>
            ))}
          </select>
        </label>
      )}
      {newRecord.fields.map((model) => (
        <FormField key={model.column.name} model={model} checked={newRecord.result} />
      ))}
      <RowIssues checked={newRecord.result} fields={newRecord.fields} />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={!newRecord.canSubmit}>
          {text?.submit ?? 'Add'}
        </Button>
      </div>
    </form>
  );
}

export function StudioNewRecordDialog({ className, style, text }: NewRecordProps) {
  const { state, actions, newRecord } = useController();
  return (
    <Dialog
      open={newRecord.open}
      onOpenChange={(open) => {
        if (!open) actions.closeNewRecord();
      }}
    >
      <DialogContent
        className={cn('max-h-[90vh] overflow-y-auto', className)}
        style={style}
        closeLabel={text?.close}
        data-studio-part="new-record-dialog"
      >
        <DialogTitle className="text-(length:--studio-text-title)">
          {text?.title?.(state.table?.name ?? '') ?? newRecord.title}
        </DialogTitle>
        <DialogDescription className="text-xs">
          {text?.description ??
            'Fields left empty are left out of the row, for the schema to fill in. Adding the row joins it to the unsaved changes.'}
        </DialogDescription>
        <StudioNewRecordForm text={text} />
      </DialogContent>
    </Dialog>
  );
}
