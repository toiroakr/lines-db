import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, afterEach } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StudioClient, TableInfo } from '@lines-db/studio/client';
import { StudioProvider, StudioDefaultLayout } from './entry';

const orders: TableInfo = {
  name: 'orders',
  columns: [
    { name: 'id', type: 'INTEGER', primaryKey: true },
    { name: 'customerId', type: 'INTEGER' },
    { name: 'note', type: 'TEXT' },
  ],
  primaryKey: 'id',
  rowCount: 1,
  invalidRows: 0,
  readOnlyReason: null,
  schemaFile: null,
  references: [{ column: 'customerId', table: 'customers', referencedColumn: 'id' }],
};

const customers: TableInfo = {
  ...orders,
  name: 'customers',
  columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }],
  references: [],
};

const client = (): StudioClient => ({
  tables: async () => ({ dataDir: '/data', tables: [orders, customers], problems: [] }),
  schema: async () => ({ file: 'orders.schema.ts', source: '', definition: null }),
  rows: async () => ({ rows: [{ id: 1, customerId: 7, note: 'first' }], defaulted: [['note']] }),
  save: async () => ({}),
  check: async () => ({ ok: true }),
  onChange: () => () => {},
});

const parts = (root: ParentNode, part: string) =>
  Array.from(root.querySelectorAll(`[data-studio-part="${part}"]`), (element) => element.textContent);

afterEach(() => {
  cleanup();
  localStorage.clear();
});

// Hosts restyle Studio through these names; one lost in a refactor breaks a host without failing any other test
describe('the parts a host can address', () => {
  it('marks the name and the type of each column in the grid header', async () => {
    const { container } = render(
      <StudioProvider client={client()}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await screen.findByText('first');
    expect(parts(container, 'column-name')).toEqual(['id', 'customerId', 'note']);
    expect(parts(container, 'column-type')).toEqual(['integer', 'integer', 'text']);
  });

  it('marks the name, the type and the reference of each field in the row form', async () => {
    localStorage.setItem('lines-db-studio:form-shown', 'true');
    const { container } = render(
      <StudioProvider client={client()}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await userEvent.click(await screen.findByText('first'));
    const form = container.querySelector('[data-studio-part="row-form"]') as HTMLElement;
    expect(parts(form, 'field-name')).toEqual(['id', 'customerId', 'note']);
    expect(parts(form, 'field-type')).toEqual(['integer', 'text']);
    expect(parts(form, 'field-reference')).toEqual(['→ customers ']);
  });

  it('marks every badge and says what it is for in data-kind', async () => {
    localStorage.setItem('lines-db-studio:form-shown', 'true');
    const { container } = render(
      <StudioProvider client={client()}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await userEvent.click(await screen.findByText('first'));
    const badges = Array.from(container.querySelectorAll('[data-slot="badge"]'));
    expect(badges.length).toBeGreaterThan(0);
    for (const badge of badges) expect(badge.getAttribute('data-studio-part')).toBeTruthy();
    expect(container.querySelector('[data-studio-part="badge"][data-kind="default"]')).toBeTruthy();
  });

  it('tells the badges of a column in the header apart by data-kind', async () => {
    const odd: TableInfo = {
      ...orders,
      columns: [
        { name: 'id', type: 'INTEGER', primaryKey: true },
        { name: 'old', type: 'TEXT', inputOnly: true },
        { name: 'made', type: 'TEXT', outputOnly: true },
        { name: 'stray', type: 'TEXT', unknown: true },
      ],
      references: [],
    };
    const source: StudioClient = {
      ...client(),
      tables: async () => ({ dataDir: '/data', tables: [odd], problems: [] }),
      rows: async () => ({ rows: [{ id: 1, old: 'a', stray: 'b' }], defaulted: [[]] }),
    };
    const { container } = render(
      <StudioProvider client={source}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await screen.findByText('stray');
    const kinds = Array.from(container.querySelectorAll('thead [data-studio-part="badge"]'), (badge) =>
      badge.getAttribute('data-kind'),
    );
    expect(kinds).toEqual(['file-only', 'made-by-schema', 'not-in-schema']);
  });

  it('marks the searches by the same names as the README lists', async () => {
    const { container } = render(
      <StudioProvider client={client()}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await screen.findByText('first');
    for (const part of ['table-search', 'table-search-input', 'row-filter', 'row-filter-input']) {
      expect(container.querySelector(`[data-studio-part="${part}"]`), part).toBeTruthy();
    }
  });

  it('keeps row-count as the part of the row count even though it is a badge', async () => {
    const { container } = render(
      <StudioProvider client={client()}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await screen.findByText('first');
    expect(parts(container, 'row-count')).toEqual(['1 of 1 rows']);
  });
});

const here = import.meta.dirname;
const sources = (dir = here): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? sources(join(dir, entry.name))
      : entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')
        ? [join(dir, entry.name)]
        : [],
  );

describe('the font sizes a host can change', () => {
  const css = readFileSync(join(here, 'studio.css'), 'utf8');

  it('gives each role a variable with a default on the element Studio puts around itself', () => {
    for (const name of ['meta', 'body', 'title']) {
      expect(css).toMatch(new RegExp(`:where\\(\\.lines-db-studio\\)[^}]*--studio-text-${name}:\\s*[^;]+;`));
    }
  });

  it('keeps the defaults in a layer below utilities, so a Tailwind class given to StudioProvider can change them', () => {
    expect(css).toMatch(
      /@layer base\s*\{\s*:where\(\.lines-db-studio\)\s*\{[^}]*--studio-text-meta:[^}]*--studio-text-body:[^}]*--studio-text-title:/,
    );
  });

  it('passes the size of body text through the variable, as Tailwind reads it for every text-sm', () => {
    expect(css).toMatch(/--text-sm:\s*var\(--studio-text-body\)/);
  });

  it('writes no small size as a literal, which a host could only change by the class inside', () => {
    const literal = sources().filter((file) => /text-\[1[01]px\]/.test(readFileSync(file, 'utf8')));
    expect(literal).toEqual([]);
  });

  it('sizes the title of the table by the title variable', async () => {
    const { container } = render(
      <StudioProvider client={client()}>
        <StudioDefaultLayout />
      </StudioProvider>,
    );
    await screen.findByText('first');
    const title = container.querySelector('[data-studio-part="table-title"]') as HTMLElement;
    expect(title.className).toContain('--studio-text-title');
  });
});
