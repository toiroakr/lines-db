import type { CSSProperties } from 'react';
import type { JsonObject } from './lib/types.js';

declare const rowIdentity: unique symbol;

export type RowRef = Readonly<
  { table: string; [rowIdentity]: true } & ({ kind: 'stored'; index: number } | { kind: 'new'; id: string })
>;

export type StudioActionResult = { ok: true } | { ok: false; reason: string };

export type StudioPartProps = { className?: string; style?: CSSProperties };
export type StudioButtonText = { label?: string; ariaLabel?: string; tooltip?: string };
export type StudioVisibility = 'auto' | 'always';
export type StudioEmptyReason = 'no-tables' | 'empty-table' | 'no-matches';
export type StudioStatus = 'loading' | 'ready' | 'error';
export type StudioRowCounts = Readonly<{ total: number; visible: number }>;
export type StudioNotice = Readonly<{
  id: string;
  kind: 'error' | 'success' | 'warning';
  title: string;
  description?: string;
  details?: readonly string[];
}>;
export type StudioDraft = { values: JsonObject; dataDir: string };

export type ReadonlyModel<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer Item)[]
    ? readonly ReadonlyModel<Item>[]
    : T extends object
      ? { readonly [K in keyof T]: ReadonlyModel<T[K]> }
      : T;
