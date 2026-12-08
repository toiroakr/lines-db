import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StudioClient, TableInfo } from '@lines-db/studio/client';
import { Studio } from './Studio';

const users: TableInfo = {
  name: 'users',
  columns: [
    { name: 'id', type: 'INTEGER', primaryKey: true },
    { name: 'name', type: 'TEXT' },
  ],
  primaryKey: 'id',
  rowCount: 2,
  invalidRows: 0,
  readOnlyReason: null,
  schemaFile: null,
  references: [],
};

const clientOf = (overrides: Partial<StudioClient> = {}): StudioClient => ({
  tables: async () => ({ dataDir: '/data', tables: [users], problems: [] }),
  schema: async () => ({ file: 'users.schema.ts', source: '', definition: null }),
  rows: async () => ({
    rows: [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ],
    defaulted: [[], []],
  }),
  save: async () => ({}),
  check: async () => ({ ok: true }),
  onChange: () => () => {},
  ...overrides,
});

afterEach(cleanup);

describe('Studio', () => {
  it('shows the tables of the client it is given, not those of the server that served the page', async () => {
    const tables = vi.fn(clientOf().tables);
    render(<Studio client={clientOf({ tables })} />);

    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(tables).toHaveBeenCalled();
  });

  it('stops listening for changes of the files when it goes away', async () => {
    const stop = vi.fn();
    const { unmount } = render(<Studio client={clientOf({ onChange: () => stop })} />);
    await screen.findByText('Alice');

    unmount();

    expect(stop).toHaveBeenCalled();
  });

  describe('the header', () => {
    it('shows the table name and its row count by default', async () => {
      render(<Studio client={clientOf()} />);

      expect(await screen.findByRole('heading', { name: 'users' })).toBeTruthy();
      expect(screen.getByText('2 of 2 rows')).toBeTruthy();
    });

    it('shows what renderTitle returns in place of them, told which table is open and how many rows it shows', async () => {
      render(
        <Studio
          client={clientOf()}
          renderTitle={(table) => <h1>{table ? `${table.name} / ${table.shown} of ${table.rowCount}` : 'none'}</h1>}
        />,
      );

      expect(await screen.findByRole('heading', { name: 'users / 2 of 2' })).toBeTruthy();
      expect(screen.queryByText('2 of 2 rows')).toBeNull();
    });

    it('shows what headerEnd holds after its own controls', async () => {
      render(<Studio client={clientOf()} headerEnd={<button>Dataset: cogs</button>} />);

      expect(await screen.findByRole('button', { name: 'Dataset: cogs' })).toBeTruthy();
    });

    it('offers the theme button unless told to hide it', async () => {
      const { rerender } = render(<Studio client={clientOf()} />);
      await waitFor(() => expect(screen.getByRole('button', { name: /^Theme:/ })).toBeTruthy());

      rerender(<Studio client={clientOf()} hide={{ themeToggle: true }} />);

      expect(screen.queryByRole('button', { name: /^Theme:/ })).toBeNull();
    });
  });
});

describe('replacing the client', () => {
  it('drops an unsaved edit instead of saving it to the new client', async () => {
    const saveOfFirst = vi.fn(async () => ({}));
    const saveOfSecond = vi.fn(async () => ({}));
    const { rerender } = render(<Studio client={clientOf({ save: saveOfFirst })} />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Edit name' }))[0]);
    await userEvent.clear(screen.getByRole('textbox', { name: 'name' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'name' }), 'edited{Enter}');
    expect(screen.getByRole('button', { name: 'Save 1 change' })).toBeTruthy();

    rerender(<Studio client={clientOf({ save: saveOfSecond })} />);

    await waitFor(() => expect(screen.getAllByText('Alice').length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: 'Save 1 change' })).toBeNull();
    expect(saveOfFirst).not.toHaveBeenCalled();
    expect(saveOfSecond).not.toHaveBeenCalled();
  });
});

describe('inside a page of a host', () => {
  it('marks only its own element with the theme chosen', async () => {
    render(<Studio client={clientOf()} />);
    await userEvent.click((await screen.findAllByRole('button', { name: /^Theme:/ }))[0]);

    expect(document.querySelector('.lines-db-studio')?.getAttribute('data-theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('leaves the address bar and the page element of the host alone', async () => {
    location.hash = '#host-route';
    const pushes = vi.spyOn(history, 'pushState');
    const withSchema = clientOf({
      tables: async () => ({ dataDir: '/data', tables: [{ ...users, schemaFile: 'users.schema.ts' }], problems: [] }),
    });
    render(<Studio client={withSchema} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Schema' }));
    await screen.findByRole('dialog');

    expect(location.hash).toBe('#host-route');
    expect(pushes).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.theme).toBeUndefined();
    pushes.mockRestore();
  });
});

describe('closing a schema', () => {
  it('shows the rows of the first table again, which the place did not name', async () => {
    const withSchema = clientOf({
      tables: async () => ({ dataDir: '/data', tables: [{ ...users, schemaFile: 'users.schema.ts' }], problems: [] }),
    });
    render(<Studio client={withSchema} />);
    await screen.findAllByText('Alice');
    await userEvent.click(await screen.findByRole('button', { name: 'Schema' }));
    await screen.findByRole('dialog');

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getAllByText('Alice').length).toBeGreaterThan(0));
  });
});
