import { useEffect, useState } from 'react';
import { useController } from './controller.js';
import type { ReadonlyModel, RowRef } from './model.js';
import type { JsonValue } from './lib/types.js';
import { useLiveCheck, issuesOf } from './lib/check.js';
import { useScope } from './lib/scope.js';

type Controller = ReturnType<typeof useController>;
export type StudioState = ReadonlyModel<Controller['state']>;
export type StudioRow = StudioState['rows'][number];
export type StudioChanges = StudioState['changes'];
export type StudioCapabilities = StudioState['capabilities'];
export type StudioActions = Controller['actions'];
export type StudioRowFormModel = ReturnType<typeof useStudioRowForm>;
export type StudioNewRecordModel = ReturnType<typeof useStudioNewRecord>;
export type StudioCellModel = ReturnType<typeof useStudioCell>;
export type StudioThemeModel = ReturnType<typeof useStudioTheme>;

export function useStudioState(): StudioState {
  return useController().state;
}

export function useStudioActions(): StudioActions {
  return useController().actions;
}

export function useStudioRowForm() {
  const { state, rowForm, formRow, discards } = useController();
  return {
    ...rowForm,
    title: formRow?.title ?? 'Row form',
    ...state.rowForm,
    session: discards,
    issues: issuesOf(rowForm.result),
  };
}

export function useStudioNewRecord() {
  const { newRecord } = useController();
  return { ...newRecord, issues: issuesOf(newRecord.result) };
}

export function useStudioCell(ref: RowRef | undefined, column: string) {
  const controller = useController();
  const row = ref && controller.resolve(ref);
  const cell = ref && row && controller.cellOf(row, column, ref.kind === 'stored' ? ref.index : undefined);
  const { actions, discards, reportValidity } = controller;
  const [source] = useState(() => Symbol());
  const [preview, setPreview] = useState<{ ref: RowRef; column: string; session: number; value: JsonValue }>();
  const sameCell = preview && preview.ref === ref && preview.column === column && preview.session === discards;
  const check = useLiveCheck(ref?.table ?? '', cell && sameCell ? cell.preview(preview.value) : undefined);
  const resolved = Boolean(cell);
  useEffect(() => {
    if (!ref || !resolved) return;
    return () => {
      reportValidity(ref, column, true, source);
    };
  }, [ref, column, discards, source, resolved]);
  if (!ref || !cell) return undefined;
  return {
    ...cell,
    value: structuredClone(cell.value),
    input: structuredClone(cell.input),
    ...check,
    checkIssues: issuesOf(check.result),
    session: discards,
    validate: (value: JsonValue) => setPreview({ ref, column, session: discards, value }),
    clearValidation: () => setPreview(undefined),
    setInputValidity: (valid: boolean) => reportValidity(ref, column, valid, source),
    beginEdit: () => actions.beginCellEdit(ref, column),
    endEdit: actions.endCellEdit,
    setValue: (value: JsonValue) => actions.setCell(ref, column, value),
    reset: () => actions.resetCell(ref, column),
    revert: () => actions.revertCell(ref, column),
  };
}

export function useStudioTheme() {
  const { theme, setTheme, cycleTheme } = useScope();
  return { theme, setTheme, cycleTheme };
}
