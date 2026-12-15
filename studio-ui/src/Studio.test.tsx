import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { StudioClient, TableInfo } from '@lines-db/studio/client';
import {
  StudioProvider,
  StudioDefaultLayout,
  StudioTableTitle,
  StudioRowCount,
  StudioSchemaButton,
  StudioSchemaDialog,
  StudioViewSwitch,
  StudioReloadButton,
  StudioRowFilter,
  StudioAddRowButton,
  StudioDeleteSelectedButton,
  StudioRowFormToggle,
  StudioRowForm,
  StudioSaveBar,
  StudioDataGrid,
  StudioNotifications,
  useStudioActions,
  useStudioState,
  useStudioCell,
  useStudioNewRecord,
  type StudioProviderProps,
} from './entry';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './components/ui/dialog';

function DefaultStudio(props: Omit<StudioProviderProps, 'children'>) {
  return (
    <StudioProvider {...props}>
      <StudioDefaultLayout />
    </StudioProvider>
  );
}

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

const readOnlyUsers = {
  ...users,
  primaryKey: null,
  columns: [
    { name: 'id', type: 'INTEGER' },
    { name: 'name', type: 'TEXT' },
  ],
  readOnlyReason: 'No primary key',
};

afterEach(cleanup);

describe('Studio', () => {
  it('names the default table navigation', async () => {
    render(<DefaultStudio client={clientOf()} />);
    await screen.findByText('Alice');

    expect(screen.getByRole('navigation').getAttribute('aria-label')).toBe('Tables');
  });

  it('names the read-only marker in the table list', async () => {
    render(
      <DefaultStudio
        client={clientOf({ tables: async () => ({ dataDir: '/data', tables: [readOnlyUsers], problems: [] }) })}
      />,
    );
    const tableList = screen.getByRole('navigation');
    expect(await within(tableList).findByRole('img', { name: 'Read-only' })).toBeTruthy();
  });

  it('spans only the displayed columns in an empty read-only table', async () => {
    render(
      <DefaultStudio
        client={clientOf({
          tables: async () => ({ dataDir: '/data', tables: [{ ...readOnlyUsers, rowCount: 0 }], problems: [] }),
          rows: async () => ({ rows: [], defaulted: [] }),
        })}
      />,
    );
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader')).toHaveLength(2);
    expect(within(table).getByRole('cell', { name: 'No rows' })).toHaveProperty('colSpan', 2);
  });

  it('shows the tables of the client it is given, not those of the server that served the page', async () => {
    const tables = vi.fn(clientOf().tables);
    render(<DefaultStudio client={clientOf({ tables })} />);

    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(tables).toHaveBeenCalled();
  });

  it('stops listening for changes of the files when it goes away', async () => {
    const stop = vi.fn();
    const { unmount } = render(<DefaultStudio client={clientOf({ onChange: () => stop })} />);
    await screen.findByText('Alice');

    unmount();

    expect(stop).toHaveBeenCalled();
  });

  describe('the header', () => {
    it('shows the table name and its row count by default', async () => {
      render(<DefaultStudio client={clientOf()} />);

      expect(await screen.findByRole('heading', { name: 'users' })).toBeTruthy();
      expect(screen.getByText('2 of 2 rows')).toBeTruthy();
    });
  });
});

describe('replacing the client', () => {
  it('drops an unsaved edit instead of saving it to the new client', async () => {
    const saveOfFirst = vi.fn(async () => ({}));
    const saveOfSecond = vi.fn(async () => ({}));
    const { rerender } = render(<DefaultStudio client={clientOf({ save: saveOfFirst })} />);
    await userEvent.click((await screen.findAllByRole('button', { name: 'Edit name' }))[0]);
    await userEvent.clear(screen.getByRole('textbox', { name: 'name' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'name' }), 'edited{Enter}');
    expect(screen.getByRole('button', { name: 'Save 1 change' })).toBeTruthy();

    rerender(<DefaultStudio client={clientOf({ save: saveOfSecond })} />);

    await waitFor(() => expect(screen.getAllByText('Alice').length).toBeGreaterThan(0));
    expect(screen.queryByRole('button', { name: 'Save 1 change' })).toBeNull();
    expect(saveOfFirst).not.toHaveBeenCalled();
    expect(saveOfSecond).not.toHaveBeenCalled();
  });
});

describe('inside a page of a host', () => {
  it('opens a dialog without a Studio portal container', () => {
    render(
      <Dialog defaultOpen>
        <DialogContent>
          <DialogTitle>Standalone dialog</DialogTitle>
          <DialogDescription>Dialog content</DialogDescription>
        </DialogContent>
      </Dialog>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Standalone dialog' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('marks only its own element with the theme chosen', async () => {
    render(<DefaultStudio client={clientOf()} />);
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
    render(<DefaultStudio client={withSchema} />);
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
    render(<DefaultStudio client={withSchema} />);
    await screen.findAllByText('Alice');
    await userEvent.click(await screen.findByRole('button', { name: 'Schema' }));
    await screen.findByRole('dialog');

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(screen.getAllByText('Alice').length).toBeGreaterThan(0));
  });
});

describe('composing public Studio parts', () => {
  it('renders a custom delete label once alongside the selected count', async () => {
    render(
      <StudioProvider client={clientOf()}>
        <StudioDataGrid />
        <StudioDeleteSelectedButton text={{ label: 'Remove' }} />
      </StudioProvider>,
    );
    await userEvent.click((await screen.findAllByRole('checkbox', { name: 'Select row' }))[0]);

    expect(screen.getByRole('button', { name: 'Remove 1' }).textContent?.trim()).toBe('Remove 1');
  });

  it('preserves custom delete formatting without appending another label', async () => {
    render(
      <StudioProvider client={clientOf()}>
        <StudioDataGrid />
        <StudioDeleteSelectedButton text={{ label: 'Remove' }} format={(count) => `Remove ${count} rows`} />
      </StudioProvider>,
    );
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select all rows' }));
    expect(screen.getByRole('button', { name: 'Remove 2' }).textContent?.trim()).toBe('Remove 2 rows');
  });

  it('lets custom notice content span the alert columns', async () => {
    render(
      <StudioProvider
        client={clientOf({ tables: async () => ({ dataDir: '/data', tables: [readOnlyUsers], problems: [] }) })}
      >
        <StudioNotifications renderNotice={() => <p>Custom notice</p>} />
      </StudioProvider>,
    );
    const alert = await screen.findByRole('alert');
    const notice = within(alert).getByText('Custom notice');

    expect(notice.closest('.col-span-full')?.parentElement).toBe(alert);
  });

  function HostActions() {
    const { save, discard } = useStudioActions();
    return (
      <>
        <button onClick={() => void save()}>Host save</button>
        <button onClick={discard}>Host discard</button>
      </>
    );
  }

  function Host({ moved = false }: { moved?: boolean }) {
    const workbench = (
      <>
        <StudioDataGrid />
        <StudioRowForm presentation="inline" />
        <StudioSaveBar />
      </>
    );
    return (
      <>
        <header>
          <div data-testid="table-toolbar">
            <StudioTableTitle />
            <StudioRowCount />
            <StudioSchemaButton />
            <StudioViewSwitch />
            <StudioReloadButton />
          </div>
          <div data-testid="row-toolbar">
            <StudioRowFilter />
            <StudioAddRowButton />
            <StudioDeleteSelectedButton visibility="always" />
            <StudioRowFormToggle style={{ marginInlineStart: 'auto' }} />
          </div>
        </header>
        {moved ? <footer>{workbench}</footer> : <main>{workbench}</main>}
        <HostActions />
      </>
    );
  }

  it('lays out two rows and keeps pending edits when moving the workbench', async () => {
    localStorage.clear();
    localStorage.setItem('lines-db-studio:form-shown', 'false');
    const save = vi.fn(async () => ({}));
    const client = clientOf({
      save,
      tables: async () => ({ dataDir: '/data', tables: [{ ...users, schemaFile: 'users.schema.ts' }], problems: [] }),
      rows: async () => ({
        rows: [
          { id: 1, name: 'Alice' },
          { id: 2, name: 'Bob' },
        ],
        inputs: [
          { id: 1, name: 'alice' },
          { id: 2, name: 'Bob' },
        ],
        defaulted: [[], []],
      }),
    });
    const { rerender } = render(
      <StudioProvider client={client}>
        <Host />
      </StudioProvider>,
    );
    await screen.findByText('2 of 2 rows');
    const top = screen.getByTestId('table-toolbar');
    expect(Array.from(top.children, (child) => child.textContent)).toEqual([
      'users',
      '2 of 2 rows',
      'Schema',
      'InputOutputBoth',
      '',
    ]);
    expect(within(top).getByRole('button', { name: 'Reload from the files' })).toBeTruthy();
    const bottom = screen.getByTestId('row-toolbar');
    expect(Array.from(bottom.children, (child) => child.getAttribute('data-studio-part'))).toEqual([
      'row-filter',
      'add-row-button',
      'delete-selected-button',
      'row-form-toggle',
    ]);
    expect((bottom.lastElementChild as HTMLElement).style.marginInlineStart).toBe('auto');

    await userEvent.click(screen.getByRole('button', { name: 'Show the row form' }));
    await userEvent.click(screen.getAllByRole('button', { name: 'Edit name' })[0]);
    const name = within(screen.getByRole('complementary', { name: 'users · id 1' })).getByRole('textbox', {
      name: 'name',
    });
    await userEvent.type(name, ' updated');
    rerender(
      <StudioProvider client={client}>
        <Host moved />
      </StudioProvider>,
    );
    const footer = within(screen.getByRole('contentinfo'));
    expect(footer.getByRole('button', { name: 'Save 1 change' })).toBeTruthy();
    expect(footer.getByRole('textbox', { name: 'name' })).toHaveProperty('value', 'alice updated');
    await userEvent.click(screen.getByRole('button', { name: 'Host discard' }));
    expect(screen.queryByRole('button', { name: 'Save 1 change' })).toBeNull();
    expect(footer.getByRole('textbox', { name: 'name' })).toHaveProperty('value', 'alice');
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Select row' })[0]);
    await userEvent.click(screen.getByRole('button', { name: 'Delete 1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Host save' }));
    expect(save).toHaveBeenCalledWith('users', expect.objectContaining({ deletes: [1] }));
  });

  it('mounts a filter by itself', async () => {
    render(
      <StudioProvider client={clientOf()}>
        <StudioRowFilter />
      </StudioProvider>,
    );
    const filter = screen.getByRole('textbox', { name: 'Filter rows' });
    await userEvent.type(filter, 'Alice');
    expect(filter).toHaveProperty('value', 'Alice');
  });

  it('renders a custom empty state for filtered rows', async () => {
    render(
      <StudioProvider client={clientOf()}>
        <StudioRowFilter />
        <StudioDataGrid renderEmpty={(reason) => <p>Empty: {reason}</p>} />
      </StudioProvider>,
    );
    await screen.findByText('Alice');
    await userEvent.type(screen.getByRole('textbox', { name: 'Filter rows' }), 'no match');
    expect(await screen.findByText('Empty: no-matches')).toBeTruthy();
  });

  it('isolates filters and portals between providers', async () => {
    const client = clientOf({
      tables: async () => ({ dataDir: '/data', tables: [{ ...users, schemaFile: 'users.schema.ts' }], problems: [] }),
    });
    render(
      <>
        <StudioProvider client={client} className="first">
          <StudioRowFilter />
          <StudioSchemaButton />
          <StudioSchemaDialog />
        </StudioProvider>
        <StudioProvider client={client} className="second">
          <StudioRowFilter />
          <StudioSchemaButton />
          <StudioSchemaDialog />
        </StudioProvider>
      </>,
    );
    const [first, second] = screen.getAllByRole('textbox', { name: 'Filter rows' });
    await userEvent.type(first, 'Alice');
    expect(second).toHaveProperty('value', '');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Schema' }))[0]);
    expect(screen.getByRole('dialog').closest('.lines-db-studio')?.classList.contains('first')).toBe(true);
  });
});

describe('public editing hooks', () => {
  it('rejects stale row references after reload, even for a client reusing its response', async () => {
    const response = await clientOf().rows('users');
    const client = clientOf({ rows: async () => response });
    function Wrapper({ children }: Pick<StudioProviderProps, 'children'>) {
      return <StudioProvider client={client}>{children}</StudioProvider>;
    }
    const { result } = renderHook(() => ({ state: useStudioState(), actions: useStudioActions() }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    const ref = result.current.state.rows[0].ref;
    const { reload, setCell } = result.current.actions;
    await act(async () => {
      await reload();
    });
    expect(setCell(ref, 'name', 'Wrong')).toEqual({ ok: false, reason: 'The row reference is stale' });
    expect(result.current.state.dirty).toBe(false);
  });

  it('blocks duplicate saves and edits while the write is in flight', async () => {
    let complete!: () => void;
    const response = new Promise<Awaited<ReturnType<StudioClient['save']>>>((resolve) => {
      complete = () => resolve({});
    });
    const save = vi.fn(() => response);
    const client = clientOf({ save });
    function Wrapper({ children }: Pick<StudioProviderProps, 'children'>) {
      return <StudioProvider client={client}>{children}</StudioProvider>;
    }
    const { result } = renderHook(() => ({ state: useStudioState(), actions: useStudioActions() }), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    const ref = result.current.state.rows[0].ref;
    const actions = result.current.actions;
    await act(async () => {
      expect(actions.setCell(ref, 'name', 'Edited').ok).toBe(true);
      const first = actions.save();
      expect((await actions.save()).ok).toBe(false);
      expect(actions.setCell(ref, 'name', 'Lost').ok).toBe(false);
      expect(actions.discard().ok).toBe(false);
      complete();
      expect((await first).ok).toBe(true);
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls).toEqual([
      ['users', expect.objectContaining({ updates: [{ key: 1, changes: { name: 'Edited' } }] })],
    ]);
  });

  it('keeps the cell editor open when its input is clicked with the row form open', async () => {
    render(<DefaultStudio client={clientOf()} />);
    const user = userEvent.setup();
    const cell = within(await screen.findByRole('row', { name: /Alice/ })).getByRole('button', { name: 'Edit name' });
    const showForm = screen.queryByRole('button', { name: 'Show the row form' });
    if (showForm) await user.click(showForm);
    await user.dblClick(cell);
    const input = within(await screen.findByRole('dialog')).getByRole('textbox', { name: 'name' });
    await user.click(input);
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });

  it('shares draft fields between views and resets them when the form closes', async () => {
    const client = clientOf();
    function Wrapper({ children }: Pick<StudioProviderProps, 'children'>) {
      return <StudioProvider client={client}>{children}</StudioProvider>;
    }
    const { result } = renderHook(
      () => ({ actions: useStudioActions(), first: useStudioNewRecord(), second: useStudioNewRecord() }),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.first.fields.length).toBeGreaterThan(0));
    act(() => {
      result.current.actions.openNewRecord();
    });
    act(() => {
      result.current.first.fields.find(({ column }) => column.name === 'name')?.onChange('Draft');
    });
    expect(result.current.second.values).toEqual({ name: 'Draft' });
    act(() => {
      result.current.actions.closeNewRecord();
    });
    expect(result.current.first.values).toEqual({});
  });
});

it('blocks writes until every mounted custom editor has readable input', async () => {
  const save = vi.fn(async () => ({}));
  const client = clientOf({ save });
  function Wrapper({ children }: Pick<StudioProviderProps, 'children'>) {
    return <StudioProvider client={client}>{children}</StudioProvider>;
  }
  function useEditors() {
    const state = useStudioState();
    const actions = useStudioActions();
    const row = state.rows[0]?.ref;
    return { state, actions, first: useStudioCell(row, 'name'), second: useStudioCell(row, 'name') };
  }
  const { result } = renderHook(useEditors, { wrapper: Wrapper });
  await waitFor(() => expect(result.current.first).toBeDefined());
  await act(async () => {
    const { first, second, actions } = result.current;
    first!.setValue('Edited');
    first!.setInputValidity(false);
    second!.setInputValidity(false);
    first!.setInputValidity(true);
    expect((await actions.save()).ok).toBe(false);
    expect(save).not.toHaveBeenCalled();
    second!.setInputValidity(true);
    expect((await actions.save()).ok).toBe(true);
  });
  expect(save).toHaveBeenCalledTimes(1);
});

describe('review regression cases', () => {
  function renderStudio<T, Props>(hook: (props: Props) => T, client: StudioClient = clientOf()) {
    return renderHook(hook, {
      wrapper: ({ children }) => <StudioProvider client={client}>{children}</StudioProvider>,
    });
  }

  const useSession = () => ({ state: useStudioState(), actions: useStudioActions() });
  const ready = (result: { current: ReturnType<typeof useSession> }) =>
    waitFor(() => expect(result.current.state.status).toBe('ready'));

  it('refreshes rows when a change arrives after the post-save snapshot was read', async () => {
    let notify!: () => void;
    let returnSnapshot!: () => void;
    const original = await clientOf().rows('users');
    const snapshot = { ...original, rows: [{ id: 1, name: 'Saved' }] };
    const latest = { ...original, rows: [{ id: 1, name: 'External change' }] };
    const rows = vi
      .fn(clientOf().rows)
      .mockResolvedValue(latest)
      .mockResolvedValueOnce(original)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            returnSnapshot = () => resolve(snapshot);
          }),
      );
    const { result } = renderStudio(
      useSession,
      clientOf({
        rows,
        onChange: (listener) => {
          notify = listener;
          return () => {};
        },
      }),
    );
    await ready(result);
    let saving!: ReturnType<typeof result.current.actions.save>;
    act(() => {
      const { state, actions } = result.current;
      actions.setCell(state.rows[0].ref, 'name', 'Saved');
      saving = actions.save();
    });
    await waitFor(() => expect(returnSnapshot).toBeDefined());
    await act(async () => {
      notify();
      returnSnapshot();
      await saving;
    });
    await waitFor(() => expect(result.current.state.rows[0]?.output.name).toBe('External change'));
    expect(rows).toHaveBeenCalledTimes(3);
  });

  it('accepts the primary directory when the client omits the directory list', async () => {
    const save = vi.fn<StudioClient['save']>(async () => ({}));
    const { result } = renderStudio(useSession, clientOf({ save }));
    await ready(result);
    await act(async () => {
      const { actions } = result.current;
      expect(actions.addRow({ id: 3 }, '/outside').ok).toBe(false);
      expect(actions.addRow({ id: 3 }, '/data').ok).toBe(true);
      expect((await actions.save()).ok).toBe(true);
    });
    expect(save).toHaveBeenCalledWith(
      'users',
      expect.objectContaining({
        inserts: [{ id: 3 }],
        insertDataDirs: ['/data'],
      }),
    );
  });

  it('rejects add and save in the same handler that switches tables', async () => {
    const save = vi.fn<StudioClient['save']>(async () => ({}));
    const { result } = renderStudio(
      useSession,
      clientOf({
        tables: async () => ({ dataDir: '/data', tables: [users, { ...users, name: 'other' }], problems: [] }),
        save,
      }),
    );
    await ready(result);
    await act(async () => {
      const { actions } = result.current;
      expect(actions.selectTable('other').ok).toBe(true);
      const inserted = actions.addRow({ id: 3 });
      const saved = await actions.save();
      expect(save).not.toHaveBeenCalled();
      expect([inserted, saved]).toEqual([
        { ok: false, reason: 'No table is ready' },
        { ok: false, reason: 'No table is ready' },
      ]);
    });
    await waitFor(() => expect(result.current.state.table?.name).toBe('other'));
    expect(result.current.state.dirty).toBe(false);
    await act(async () => {
      const { actions } = result.current;
      expect(actions.addRow({ id: 3 }).ok).toBe(true);
      expect((await actions.save()).ok).toBe(true);
    });
    expect(save).toHaveBeenCalledWith('other', expect.objectContaining({ inserts: [{ id: 3 }] }));
  });

  it('deletes only rows that are still selected in the same handler', async () => {
    const save = vi.fn<StudioClient['save']>(async () => ({}));
    const { result } = renderStudio(useSession, clientOf({ save }));
    await ready(result);
    const { state, actions } = result.current;
    const [alice, bob] = state.rows;
    act(() => {
      actions.setRowSelected(alice.ref, true);
    });
    await act(async () => {
      actions.setRowSelected(alice.ref, false);
      actions.setRowSelected(bob.ref, true);
      expect(actions.deleteSelected().ok).toBe(true);
      expect((await actions.save()).ok).toBe(true);
    });
    expect(save).toHaveBeenCalledWith('users', expect.objectContaining({ deletes: [2] }));
  });

  const useDraft = () => ({ ...useSession(), draft: useStudioNewRecord() });

  it('keeps another editor’s invalid draft report for the same field', async () => {
    const { result } = renderStudio(useDraft);
    await ready(result);
    act(() => {
      result.current.actions.openNewRecord();
    });
    const first = Symbol();
    const second = Symbol();
    act(() => {
      const field = result.current.draft.fields.find(({ column }) => column.name === 'name')!;
      field.onValidity!(false, first);
      field.onValidity!(false, second);
      field.onValidity!(true, first);
    });
    expect(result.current.draft.canSubmit).toBe(false);
    act(() => {
      result.current.draft.fields.find(({ column }) => column.name === 'name')!.onValidity!(true, second);
    });
    expect(result.current.draft.canSubmit).toBe(true);
  });

  it('uses the current draft values and directory when calling a retained submit', async () => {
    const save = vi.fn<StudioClient['save']>(async () => ({}));
    const { result } = renderStudio(
      useDraft,
      clientOf({
        tables: async () => ({ dataDir: '/data', dataDirs: ['/data', '/other'], tables: [users], problems: [] }),
        save,
      }),
    );
    await ready(result);
    act(() => {
      result.current.actions.openNewRecord();
    });
    const { submit } = result.current.draft;
    await act(async () => {
      const { actions, draft } = result.current;
      draft.fields.find(({ column }) => column.name === 'name')!.onChange('Latest');
      expect(draft.setDataDir('/other').ok).toBe(true);
      expect(submit().ok).toBe(true);
      expect(submit().ok).toBe(false);
      expect((await actions.save()).ok).toBe(true);
    });
    expect(save).toHaveBeenCalledWith(
      'users',
      expect.objectContaining({
        inserts: [{ name: 'Latest' }],
        insertDataDirs: ['/other'],
      }),
    );
  });

  it('blocks a retained draft submit after a field reports unreadable input', async () => {
    const { result } = renderStudio(useDraft);
    await ready(result);
    act(() => {
      result.current.actions.openNewRecord();
    });
    const { submit, fields } = result.current.draft;
    act(() => {
      fields.find(({ column }) => column.name === 'name')!.onValidity!(false, Symbol());
      expect(submit()).toEqual({ ok: false, reason: 'Some fields contain unreadable input' });
    });
  });

  it('resolves a cell by its stored index without reading other rows or fields', async () => {
    const readOtherKey = vi.fn(() => 1);
    const readOtherValue = vi.fn(() => 'other value');
    const client = clientOf({
      tables: async () => ({
        dataDir: '/data',
        tables: [{ ...users, columns: [...users.columns, { name: 'other', type: 'TEXT' }] }],
        problems: [],
      }),
      rows: async (): ReturnType<StudioClient['rows']> => ({
        rows: [
          {
            get id() {
              return readOtherKey();
            },
            name: 'Alice',
          },
          {
            id: 2,
            name: 'Bob',
            get other() {
              return readOtherValue();
            },
          },
        ],
        defaulted: [[], []],
      }),
    });
    const { result } = renderStudio(useSession, client);
    await ready(result);
    readOtherKey.mockClear();
    readOtherValue.mockClear();
    act(() => {
      const { actions, state } = result.current;
      expect(actions.setCell(state.rows[1].ref, 'name', 'Edited').ok).toBe(true);
      expect([readOtherKey.mock.calls.length, readOtherValue.mock.calls.length]).toEqual([0, 0]);
    });
  });

  function useInsertCell(ref?: Parameters<typeof useStudioCell>[0]) {
    return { ...useSession(), cell: useStudioCell(ref, 'name') };
  }

  it('allows saving a different row immediately after removing an unreadable insert', async () => {
    const save = vi.fn<StudioClient['save']>(async () => ({}));
    const { result, rerender } = renderStudio(useInsertCell, clientOf({ save }));
    await ready(result);
    act(() => {
      result.current.actions.addRow({ id: 3 });
    });
    const ref = result.current.state.changes.inserts[0].ref;
    rerender(ref);
    await act(async () => {
      const { actions, cell, state } = result.current;
      cell!.setInputValidity(false);
      actions.setCell(state.rows[0].ref, 'name', 'Edited');
      expect(actions.removeNewRow(ref).ok).toBe(true);
      expect((await actions.save()).ok).toBe(true);
    });
    expect(result.current.cell).toBeUndefined();
    expect(save).toHaveBeenCalledWith(
      'users',
      expect.objectContaining({
        updates: [{ key: 1, changes: { name: 'Edited' } }],
        inserts: [],
      }),
    );
  });

  it('does not save mutations to objects read from an insert cell', async () => {
    const save = vi.fn<StudioClient['save']>(async () => ({}));
    const { result, rerender } = renderStudio(useInsertCell, clientOf({ save }));
    await ready(result);
    act(() => {
      result.current.actions.addRow({ id: 3, name: { nested: { label: 'Original' } } });
    });
    rerender(result.current.state.changes.inserts[0].ref);
    const { cell, actions } = result.current;
    for (const object of [cell!.value, cell!.input]) {
      (object as { nested: { label: string } }).nested.label = 'Changed outside setValue';
    }
    await act(async () => {
      await actions.save();
    });
    expect(save).toHaveBeenCalledWith(
      'users',
      expect.objectContaining({
        inserts: [{ id: 3, name: { nested: { label: 'Original' } } }],
      }),
    );
  });
});
