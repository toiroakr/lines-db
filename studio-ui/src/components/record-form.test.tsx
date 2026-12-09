import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render as renderPlain, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormField, MIN_FORM_WIDTH, RecordDrawer, type FieldModel } from './record-form';
import type { Column, JsonValue } from '@/lib/types';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useEffect, type ReactElement } from 'react';
import { createStudioClient, type TableInfo, type JsonObject } from '@lines-db/studio/client';
import { StudioProvider, StudioNewRecordDialog, StudioAddRowButton, useStudioState } from '../entry';

const render = (ui: ReactElement) => renderPlain(ui, { wrapper: TooltipProvider });

const field = (column: Column, value: JsonValue | undefined, overrides: Partial<FieldModel> = {}): FieldModel => ({
  column,
  value,
  state: 'file',
  readOnly: false,
  issues: [],
  canUseDefault: true,
  canRevert: false,
  onChange: vi.fn(),
  onUseDefault: vi.fn(),
  onRevert: vi.fn(),
  ...overrides,
});

describe('FormField', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true })));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('tells the text it cannot read no longer stands once the field is removed from the row', () => {
    const onValidity = vi.fn();
    const model = field({ name: 'age', type: 'INTEGER' }, 30, { onValidity });
    const { rerender } = render(<FormField model={model} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'age' }), { target: { value: '3a' } });
    expect(onValidity).toHaveBeenLastCalledWith(false, expect.any(Symbol));

    rerender(<FormField model={{ ...model, state: 'reset' }} />);

    expect(onValidity).toHaveBeenLastCalledWith(true, expect.any(Symbol));
  });

  it('tells the text it cannot read no longer stands once the field cannot be edited, as for a row marked deleted', () => {
    const onValidity = vi.fn();
    const model = field({ name: 'age', type: 'INTEGER' }, 30, { onValidity });
    const { rerender } = render(<FormField model={model} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'age' }), { target: { value: '3a' } });

    rerender(<FormField model={{ ...model, readOnly: true }} />);

    expect(onValidity).toHaveBeenLastCalledWith(true, expect.any(Symbol));
  });

  it('shows the value of the row again once a removal is reverted, not text it could not read before', async () => {
    const model = field({ name: 'age', type: 'INTEGER' }, 30);
    const { rerender } = render(<FormField model={model} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'age' }), { target: { value: '30a' } });

    await userEvent.click(screen.getByRole('button', { name: 'Remove age' }));
    rerender(<FormField model={{ ...model, state: 'reset' }} />);
    rerender(<FormField model={model} />);

    expect(screen.getByRole('textbox', { name: 'age' })).toHaveProperty('value', '30');
  });

  it('hands each text it is given to the form as the value of the field', () => {
    const model = field({ name: 'name', type: 'TEXT' }, 'Alice');
    render(<FormField model={model} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'name' }), { target: { value: 'Alicia' } });

    expect(model.onChange).toHaveBeenLastCalledWith('Alicia');
  });

  it('breaks a line of text on Shift+Enter only, not on Enter alone', async () => {
    const model = field({ name: 'bio', type: 'TEXT' }, '');
    render(<FormField model={model} />);
    const bio = screen.getByRole('textbox', { name: 'bio' });

    await userEvent.type(bio, 'a{Enter}b{Shift>}{Enter}{/Shift}c');

    expect(model.onChange).toHaveBeenLastCalledWith('ab\nc');
  });

  it('shows null and a missing value in an empty field, apart from an empty text', () => {
    render(
      <>
        <FormField model={field({ name: 'nick', type: 'TEXT' }, null)} />
        <FormField model={field({ name: 'bio', type: 'TEXT' }, undefined, { state: 'unset' })} />
        <FormField model={field({ name: 'age', type: 'INTEGER' }, null)} />
        <FormField model={field({ name: 'note', type: 'TEXT' }, '')} />
      </>,
    );

    expect(screen.getByRole('textbox', { name: 'nick' }).getAttribute('placeholder')).toBe('null');
    expect(screen.getByRole('textbox', { name: 'bio' }).getAttribute('placeholder')).toBe('undefined');
    expect(screen.getByRole('textbox', { name: 'age' }).getAttribute('placeholder')).toBe('null');
    expect(screen.getByRole('textbox', { name: 'note' }).getAttribute('placeholder')).toBeNull();
  });

  it('says what the check of its row finds the schema refuses in a value filled in', () => {
    render(
      <FormField
        model={field({ name: 'age', type: 'INTEGER' }, -1, { state: 'set' })}
        checked={{ ok: false, issues: [{ message: 'Too small', path: ['age'] }] }}
      />,
    );

    expect(screen.getByText(/Too small/)).toBeTruthy();
  });

  it('holds back a number it cannot read, and says why', () => {
    const model = field({ name: 'age', type: 'INTEGER' }, 30);
    render(<FormField model={model} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'age' }), { target: { value: '3a' } });

    expect(model.onChange).not.toHaveBeenCalled();
    expect(screen.getByText(/number/i)).toBeTruthy();
  });

  it('reads a number it is given as a number', () => {
    const model = field({ name: 'age', type: 'INTEGER' }, 30);
    render(<FormField model={model} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'age' }), { target: { value: '31' } });

    expect(model.onChange).toHaveBeenLastCalledWith(31);
  });

  it('names the options of a boolean after its field, telling one boolean field from another', () => {
    render(<FormField model={field({ name: 'active', type: 'INTEGER', valueType: 'boolean' }, true)} />);

    expect(within(screen.getByRole('group', { name: 'active' })).getByRole('button', { name: 'true' })).toBeTruthy();
  });

  it('sets a boolean from the option pressed, showing which one holds', async () => {
    const model = field({ name: 'active', type: 'INTEGER', valueType: 'boolean' }, true);
    render(<FormField model={model} />);

    expect(screen.getByRole('button', { name: 'true' }).getAttribute('aria-pressed')).toBe('true');
    await userEvent.click(screen.getByRole('button', { name: 'false' }));

    expect(model.onChange).toHaveBeenLastCalledWith(false);
  });

  it('marks a value the schema filled in, and removes a field the row holds on request', async () => {
    const defaulted = field({ name: 'age', type: 'INTEGER' }, 20, { state: 'default', canUseDefault: false });
    const held = field({ name: 'nick', type: 'TEXT' }, 'Al');
    render(
      <>
        <FormField model={defaulted} />
        <FormField model={held} />
      </>,
    );

    expect(screen.getByText('default')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Remove/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /Remove nick/ }));
    expect(held.onUseDefault).toHaveBeenCalled();
  });

  it('shows the output of a value under its input, each marked with its side, not as a field to edit', () => {
    const model = field({ name: 'code', type: 'TEXT' }, 'a', { output: 'ORD-a' });
    render(<FormField model={model} />);

    expect((screen.getByLabelText('code') as HTMLTextAreaElement).value).toBe('a');
    expect(screen.getByText('in').closest('[data-side="in"]')?.contains(screen.getByLabelText('code'))).toBe(true);
    expect(document.querySelector('[data-output="code"]')?.textContent).toBe('outORD-a');
    expect(document.querySelector('[data-output="code"] input, [data-output="code"] textarea')).toBeNull();
  });

  it('keeps the field being typed in when its output goes away, as it does once the field holds a change', async () => {
    const column: Column = { name: 'code', type: 'TEXT' };
    const { rerender } = render(<FormField model={field(column, 'a', { output: 'ORD-a' })} />);
    const box = screen.getByLabelText('code');
    await userEvent.type(box, 'b');

    rerender(<FormField model={field(column, 'ab')} />);

    expect(screen.getByLabelText('code')).toBe(box);
    expect(document.activeElement).toBe(box);
  });

  it('opens the row a foreign key refers to', async () => {
    const onOpenReference = vi.fn();
    const model = field({ name: 'owner', type: 'INTEGER' }, 1, {
      reference: { column: 'owner', table: 'owners', referencedColumn: 'id' },
      onOpenReference,
    });
    render(<FormField model={model} />);

    await userEvent.click(screen.getByRole('button', { name: 'Open owners where id is 1' }));

    expect(onOpenReference).toHaveBeenCalled();
  });

  it('offers only to remove a field the schema refuses as a key', () => {
    const model = field({ name: 'note', type: 'TEXT', unknown: true }, 'x');
    render(<FormField model={model} />);

    expect(screen.queryByRole('textbox', { name: 'note' })).toBeNull();
    expect(screen.getByRole('button', { name: /Remove note/ })).toBeTruthy();
  });

  it('shows a value it cannot change without a way to change it', () => {
    const model = field({ name: 'id', type: 'INTEGER', primaryKey: true }, 1, { readOnly: true });
    render(<FormField model={model} />);

    expect((screen.getByRole('textbox', { name: 'id' }) as HTMLInputElement).readOnly).toBe(true);
  });

  it('shows a value changed elsewhere, such as a change reverted in the grid', () => {
    const model = field({ name: 'name', type: 'TEXT' }, 'Alicia');
    const { rerender } = render(<FormField model={model} />);

    rerender(<FormField model={{ ...model, value: 'Alice' }} />);

    expect((screen.getByRole('textbox', { name: 'name' }) as HTMLInputElement).value).toBe('Alice');
  });
});

describe('FormField of a JSON column', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true })));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('edits a key inside the value as a field, handing on the whole value', () => {
    const model = field({ name: 'metadata', type: 'JSON' }, { source: 'web', device: 'iOS' });
    render(<FormField model={model} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'metadata.source' }), { target: { value: 'mobile' } });

    expect(model.onChange).toHaveBeenLastCalledWith({ source: 'mobile', device: 'iOS' });
  });

  it('shows an issue the row was read with under the key it is about', () => {
    const model = field(
      { name: 'metadata', type: 'JSON' },
      { source: '' },
      {
        issues: [{ message: 'Too short', path: ['metadata', 'source'] }],
      },
    );
    render(<FormField model={model} />);

    const source = screen.getByRole('textbox', { name: 'metadata.source' }).closest('[data-path]') as HTMLElement;
    expect(within(source).getByText('Too short')).toBeTruthy();
  });
});

describe('FormField actions', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true })));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('sets the field to null on request', async () => {
    const model = field({ name: 'name', type: 'TEXT' }, 'Alice');
    render(<FormField model={model} />);

    await userEvent.click(screen.getByRole('button', { name: 'Set name to null' }));

    expect(model.onChange).toHaveBeenLastCalledWith(null);
  });

  it('offers null and removing the field only as far as the schema lets the field be null or left out', () => {
    const model = field({ name: 'name', type: 'TEXT', nullable: false, optional: false }, 'Alice');
    render(<FormField model={model} />);

    expect(screen.queryByRole('button', { name: 'Set name to null' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove name' })).toBeNull();
  });

  it('reverts a changed field on request', async () => {
    const model = field({ name: 'name', type: 'TEXT' }, 'Alicia', { state: 'changed', canRevert: true });
    render(<FormField model={model} />);

    await userEvent.click(screen.getByRole('button', { name: 'Revert name' }));

    expect(model.onRevert).toHaveBeenCalled();
  });
});

describe('RecordDrawer', () => {
  beforeEach(() => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ ok: true })));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const fields = [
    field({ name: 'id', type: 'INTEGER', primaryKey: true }, 1),
    field({ name: 'name', type: 'TEXT' }, 'Alice'),
  ];

  it('shows a field for each column of the row, under the name of the row', () => {
    render(<RecordDrawer table="users" row={{ id: '1', title: 'users id 1', fields }} onClose={vi.fn()} />);

    const drawer = screen.getByRole('complementary', { name: 'users id 1' });
    expect(drawer.querySelectorAll('[data-field]')).toHaveLength(2);
  });

  it('checks the row once however many of its fields are changed, showing each issue under its field', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: false, issues: [{ message: 'Too short', path: ['name'] }] })),
    );
    const changed = [
      field({ name: 'name', type: 'TEXT' }, 'A', { state: 'changed' }),
      field({ name: 'nick', type: 'TEXT' }, 'B', { state: 'changed' }),
    ];
    const preview = { inserts: [], updates: [{ key: 1, changes: { name: 'A', nick: 'B' } }], deletes: [] };
    render(
      <RecordDrawer table="users" row={{ id: '1', title: 'users id 1', fields: changed, preview }} onClose={vi.fn()} />,
    );

    const name = (await screen.findByText(/Too short/)).closest('[data-field]');
    expect(name?.getAttribute('data-field')).toBe('name');
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/check'))).toHaveLength(1);
  });

  it('shows above its fields an issue of the row about no field it changed', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: false, issues: [{ message: 'Too few fields' }] })),
    );
    const changed = [field({ name: 'name', type: 'TEXT' }, 'A', { state: 'changed' })];
    const preview = { inserts: [], updates: [{ key: 1, changes: { name: 'A' } }], deletes: [] };
    render(
      <RecordDrawer table="users" row={{ id: '1', title: 'users id 1', fields: changed, preview }} onClose={vi.fn()} />,
    );

    const issue = await screen.findByText(/row: Too few fields/);
    expect(screen.getAllByText(/Too few fields/)).toHaveLength(1);
    expect(issue.closest('[data-field]')).toBeNull();
  });

  it('says the row could not be checked when the check itself fails', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ message: 'Server stopped' }), { status: 500 }));
    const changed = [field({ name: 'name', type: 'TEXT' }, 'A', { state: 'changed' })];
    const preview = { inserts: [], updates: [{ key: 1, changes: { name: 'A' } }], deletes: [] };
    render(
      <RecordDrawer table="users" row={{ id: '1', title: 'users id 1', fields: changed, preview }} onClose={vi.fn()} />,
    );

    expect(await screen.findByText(/Not checked: Server stopped/)).toBeTruthy();
  });

  it('says how to show a row in it, before one is picked', () => {
    render(<RecordDrawer table="users" onClose={vi.fn()} />);

    expect(within(screen.getByRole('complementary', { name: 'Row form' })).getByText(/Click a row/)).toBeTruthy();
  });

  it('hides from its close button', async () => {
    const onClose = vi.fn();
    render(<RecordDrawer table="users" row={{ id: '1', title: 'users id 1', fields }} onClose={onClose} />);

    await userEvent.click(screen.getByRole('button', { name: 'Hide the row form' }));

    expect(onClose).toHaveBeenCalled();
  });

  it('says why the row cannot be changed, when it cannot', () => {
    render(
      <RecordDrawer
        table="users"
        row={{ id: '1', title: 'users id 1', fields, readOnlyReason: 'Deleted' }}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Deleted')).toBeTruthy();
  });

  it('starts the fields again for another row, though its title is the same, as new rows have', () => {
    const age = () => [field({ name: 'age', type: 'INTEGER' }, undefined, { state: 'unset' })];
    const { rerender } = render(
      <RecordDrawer table="users" row={{ id: 'new-1', title: 'users · new row', fields: age() }} onClose={vi.fn()} />,
    );
    fireEvent.change(screen.getByRole('textbox', { name: 'age' }), { target: { value: '3a' } });

    rerender(
      <RecordDrawer table="users" row={{ id: 'new-2', title: 'users · new row', fields: age() }} onClose={vi.fn()} />,
    );

    expect(screen.getByRole('textbox', { name: 'age' })).toHaveProperty('value', '');
  });

  describe('width', () => {
    beforeEach(() => {
      localStorage.clear();
      vi.stubGlobal('innerWidth', 1600);
    });
    afterEach(() => vi.unstubAllGlobals());

    const separator = () => screen.getByRole('separator', { name: 'Resize the row form' });
    const width = () => Number(separator().getAttribute('aria-valuenow'));

    it('narrows as the window narrows, leaving the grid its room', () => {
      localStorage.setItem('lines-db-studio:form-width', '1000');
      render(<RecordDrawer table="users" onClose={vi.fn()} />);
      expect(separator().getAttribute('aria-valuenow')).toBe('1000');

      vi.stubGlobal('innerWidth', 1000);
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });

      expect(separator().getAttribute('aria-valuenow')).toBe('600');
      expect(separator().getAttribute('aria-valuemax')).toBe('600');
    });

    it('says how wide it can be, as far as it leaves the grid room', () => {
      render(<RecordDrawer table="users" onClose={vi.fn()} />);

      expect(separator().getAttribute('aria-valuemax')).toBe('1200');
    });

    it('widens from the arrow keys on its edge', async () => {
      render(<RecordDrawer table="users" onClose={vi.fn()} />);
      const before = width();

      separator().focus();
      await userEvent.keyboard('{ArrowLeft}');

      expect(width()).toBeGreaterThan(before);
    });

    it('widens as its edge is dragged toward the grid', () => {
      render(<RecordDrawer table="users" onClose={vi.fn()} />);
      const before = width();

      fireEvent.pointerDown(separator(), { button: 0, clientX: 1000, pointerId: 1 });
      fireEvent.pointerMove(separator(), { clientX: 900, pointerId: 1 });
      fireEvent.pointerUp(separator(), { clientX: 900, pointerId: 1 });

      expect(width()).toBe(before + 100);
    });

    it('stays as wide as its minimum however far its edge is dragged the other way', () => {
      render(<RecordDrawer table="users" onClose={vi.fn()} />);

      fireEvent.pointerDown(separator(), { button: 0, clientX: 1000, pointerId: 1 });
      fireEvent.pointerMove(separator(), { clientX: 1590, pointerId: 1 });

      expect(width()).toBe(MIN_FORM_WIDTH);
    });

    it('keeps the width it was given for the next time it is shown', () => {
      const first = render(<RecordDrawer table="users" onClose={vi.fn()} />);
      fireEvent.pointerDown(separator(), { button: 0, clientX: 1000, pointerId: 1 });
      fireEvent.pointerMove(separator(), { clientX: 900, pointerId: 1 });
      fireEvent.pointerUp(separator(), { clientX: 900, pointerId: 1 });
      const given = width();
      first.unmount();

      render(<RecordDrawer table="users" onClose={vi.fn()} />);

      expect(width()).toBe(given);
    });
  });
});

describe('NewRecordDialog', () => {
  const users = {
    name: 'users',
    columns: [
      { name: 'id', type: 'INTEGER', primaryKey: true },
      { name: 'name', type: 'TEXT' },
      { name: 'nick', type: 'TEXT' },
    ],
    primaryKey: 'id',
    rowCount: 0,
    invalidRows: 0,
    readOnlyReason: null,
    schemaFile: null,
    references: [],
  };
  let check: unknown;
  let table: TableInfo;
  let dataDirs: string[] | undefined;

  function ObserveAdded({ onAdd }: { onAdd: (row: JsonObject, dataDir?: string) => void }) {
    const insert = useStudioState().changes.inserts[0];
    useEffect(() => {
      if (insert?.dataDir) onAdd(insert.row as JsonObject, insert.dataDir);
      else if (insert) onAdd(insert.row as JsonObject);
    }, [insert?.id, onAdd]);
    return null;
  }

  async function openForm(tableInfo: TableInfo, onAdd = vi.fn(), dirs?: string[]) {
    table = tableInfo;
    dataDirs = dirs;
    renderPlain(
      <StudioProvider client={createStudioClient({ token: '' })}>
        <StudioAddRowButton />
        <StudioNewRecordDialog />
        <ObserveAdded onAdd={onAdd} />
      </StudioProvider>,
    );
    const button = screen.getByRole('button', { name: 'Add record' });
    await waitFor(() => expect(button).toHaveProperty('disabled', false));
    await userEvent.click(button);
    await screen.findByRole('dialog');
  }

  beforeEach(() => {
    check = { ok: true };
    vi.stubGlobal(
      'EventSource',
      class {
        addEventListener() {}
        close() {}
      },
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const response = String(url).endsWith('/tables')
        ? { dataDir: '/data', dataDirs, tables: [table], problems: [] }
        : String(url).endsWith('/rows')
          ? { rows: [], defaulted: [] }
          : check;
      return new Response(JSON.stringify(response));
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('requires choosing a destination for a new row in a composed view', async () => {
    const onAdd = vi.fn();
    await openForm(users, onAdd, ['/base', '/local']);
    expect(screen.getByRole('button', { name: 'Add' })).toHaveProperty('disabled', true);
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Data directory' }), '/local');
    fireEvent.change(screen.getByRole('textbox', { name: 'id' }), { target: { value: '3' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'name' }), { target: { value: 'Ada' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(onAdd).toHaveBeenCalledWith({ id: 3, name: 'Ada' }, '/local');
  });

  it('adds a row holding the fields filled in, its key among them, and none it was not given', async () => {
    const onAdd = vi.fn();
    await openForm(users, onAdd);

    fireEvent.change(screen.getByRole('textbox', { name: 'id' }), { target: { value: '3' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'name' }), { target: { value: 'Ada' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onAdd).toHaveBeenCalledWith({ id: 3, name: 'Ada' });
  });

  it('adds no row while a field holds text it cannot read as its type', async () => {
    const onAdd = vi.fn();
    await openForm(users, onAdd);

    fireEvent.change(screen.getByRole('textbox', { name: 'id' }), { target: { value: '3' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'id' }), { target: { value: '3a' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onAdd).not.toHaveBeenCalled();
  });

  it('adds no row while a field inside a JSON value holds text it cannot read', async () => {
    const onAdd = vi.fn();
    const orders = { ...users, columns: [...users.columns, { name: 'meta', type: 'JSON' }] };
    await openForm(orders, onAdd);
    await userEvent.click(screen.getByRole('button', { name: 'Make meta a number' }));

    fireEvent.change(screen.getByRole('textbox', { name: 'meta' }), { target: { value: '3a' } });
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onAdd).not.toHaveBeenCalled();
  });

  it('checks the new row once however many of its fields are filled in', async () => {
    await openForm(users);
    fireEvent.change(screen.getByRole('textbox', { name: 'id' }), { target: { value: '3' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'name' }), { target: { value: 'Ada' } });

    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/check'))).toHaveLength(1);
  });

  it('leaves a field out of the row again on request', async () => {
    const onAdd = vi.fn();
    await openForm(users, onAdd);
    fireEvent.change(screen.getByRole('textbox', { name: 'nick' }), { target: { value: 'A' } });

    await userEvent.click(screen.getByRole('button', { name: 'Remove nick' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(onAdd).toHaveBeenCalledWith({});
  });

  it('says what makes the row fail validation, such as a field it needs and lacks', async () => {
    check = {
      ok: false,
      issues: [{ message: 'Required', path: ['name'] }, { message: 'Too few fields' }],
    };
    await openForm(users);

    expect(await screen.findByText(/name: Required/)).toBeTruthy();
    expect(screen.getByText(/row: Too few fields/)).toBeTruthy();
  });
});
