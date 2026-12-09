import { readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';

/** As much of the test's browser as reading the studio's metadata needs */
type Browser = { evaluate<T>(run: () => Promise<T>): Promise<T> };

/** The directory the studio reads the tables from, a copy of the fixtures made for the run */
async function dataDirOf(browser: Browser): Promise<string> {
  return browser.evaluate(async () => {
    const response = await fetch('/api/tables', {
      headers: { Authorization: `Bearer ${sessionStorage.getItem('lines-db-studio:token')}` },
    });
    if (!response.ok) throw new Error(`Could not read studio metadata: ${response.status}`);
    const metadata = await response.json();
    return metadata.dataDirs[0] as string;
  });
}

const linesOf = async (file: string) =>
  (await readFile(file, 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));

test('opens JSONL-only data with shared schemas for validation, declared columns and foreign keys', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  const dataDir = await dataDirOf(browser);
  expect((await readdir(dataDir)).some((file) => file.includes('.schema.'))).toBe(false);
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();
  await screen.getByRole('button', 'Open users where id is 2', { exact: true }).tap();
  await expect(screen.getByRole('heading', 'users', { exact: true })).toBeVisible();
  await screen.getByRole('button', 'Schema', { exact: true }).tap();
  const dialog = screen.getByRole('dialog', 'users.schema.ts');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('email');
  await app.screenshot('Shared schema of a JSONL-only data set');
});

test('lists the fixture tables and filters the sidebar', async ({ app, screen }) => {
  await app.open('/');
  const tables = screen.getByRole('navigation').getByRole('button');
  await expect(tables).toHaveText([
    /^codes\s*1$/,
    /^notes\s*1$/,
    /^orders\s*1$/,
    /^products\s*1$/,
    /^tasks\s*2$/,
    /^users\s*2$/,
  ]);
  await screen.getByRole('textbox', 'Search tables').fill('users');
  await expect(tables).toHaveCount(1);
  await expect(tables).toContainText('users');
  await app.screenshot('The sidebar filtered to users');
});

test('saves an edited cell to the JSONL file', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const row = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  await expect(row.getByRole('button', 'Edit name', { exact: true })).toHaveText('Ada Lovelace');

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');
  const expected = await linesOf(file);
  expected[0].name = 'Ada Byron';

  try {
    // Not with the row form shown, as it is at first on a wide screen: a click then picks the row for it
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await row.getByRole('button', 'Edit name', { exact: true }).tap();
    await screen.getByRole('textbox', 'name', { exact: true }).fill('Ada Byron');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    const save = screen.getByRole('button', 'Save 1 change', { exact: true });
    await expect(save).toBeVisible();
    expect(await readFile(file, 'utf8')).toBe(original);
    await save.tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to users.jsonl',
    );
    await expect(save).toBeHidden();
    await expect.poll(() => linesOf(file)).toEqual(expected);
    await screen.getByRole('button', 'Reload from the files').tap();
    await expect(row.getByRole('button', 'Edit name', { exact: true })).toHaveText('Ada Byron');
    await app.screenshot('The saved name, read again from the file');
  } finally {
    await writeFile(file, original);
  }
});

test('shows the value the file holds beside the one the schema makes of it, and saves what was typed', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^codes/)
    .tap();
  const file = join(await dataDirOf(browser), 'codes.jsonl');
  const original = await readFile(file, 'utf8');
  const code = screen.getByRole('button', 'Edit code', { exact: true });

  try {
    // The Input view, at first: what the file holds, which is what a cell edits
    await expect(code).toHaveText('a');
    await app.screenshot('The Input view shows the code the file holds');
    await screen.getByRole('button', 'Output', { exact: true }).tap();
    await expect(screen.getByRole('table')).toContainText('ORD-a');
    await expect(code).toBeHidden();
    await app.screenshot('The Output view shows what the schema makes of it, read-only');
    await screen.getByRole('button', 'Both', { exact: true }).tap();
    await expect(code).toContainText('in');
    await expect(code).toContainText('a');
    await expect(code).toContainText('out');
    await expect(code).toContainText('ORD-a');
    await expect(code).not.toContainText('→');
    await app.screenshot('The Both view shows the output under the editable input');

    await screen.getByRole('button', 'Input', { exact: true }).tap();
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await code.tap();
    await screen.getByRole('textbox', 'code', { exact: true }).fill('b');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    await screen.getByRole('button', 'Add record', { exact: true }).tap();
    const dialog = screen.getByRole('dialog', 'New row in codes', { exact: true });
    await dialog.getByRole('combobox', 'Data directory', { exact: true }).selectOption(await dataDirOf(browser));
    await dialog.getByRole('textbox', 'id', { exact: true }).fill('2');
    await dialog.getByRole('textbox', 'code', { exact: true }).fill('c');
    await dialog.getByRole('button', 'Add', { exact: true }).tap();
    await expect(dialog).toBeHidden();
    await screen.getByRole('button', 'Save 2 changes', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 2 change(s)' })).toContainText(
      'Saved 2 change(s) to codes.jsonl',
    );
    // The file holds what was typed, not what the schema made of it, so loading it again makes "ORD-b" once
    await expect
      .poll(() => linesOf(file))
      .toEqual([
        { id: 1, code: 'b' },
        { id: 2, code: 'c' },
      ]);
    await screen.getByRole('button', 'Output', { exact: true }).tap();
    await expect(screen.getByRole('table')).toContainText('ORD-b');
    await expect(screen.getByRole('table')).toContainText('ORD-c');
    await expect(screen.getByRole('table')).not.toContainText('ORD-ORD');
    await app.screenshot('The saved rows read again from the file, transformed once');
  } finally {
    await writeFile(file, original);
  }
});

test('deletes a selected row from the JSONL file', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  // Not Grace: an order refers to her by customerId, so her row cannot be deleted
  const row = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  await expect(row).toBeVisible();

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');
  const expected = (await linesOf(file)).filter((line) => line.email !== 'ada@example.test');

  try {
    await row.getByRole('checkbox', 'Select row', { exact: true }).tap();
    await screen.getByRole('button', /^Delete\s*1$/).tap();
    await expect(row.getByRole('button', 'Undo delete', { exact: true })).toBeVisible();
    await app.screenshot('The row marked for deletion');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to users.jsonl',
    );
    await expect.poll(() => linesOf(file)).toEqual(expected);
    await expect(row).toBeHidden();
  } finally {
    await writeFile(file, original);
  }
});

test('rewrites a failing row once it is fixed, removing the field outside the schema from every row', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^products/)
    .tap();
  const failing = screen.getByRole('alert').filter({ hasText: 'fail validation' });
  await expect(failing).toContainText('1 row of products fail validation');

  const file = join(await dataDirOf(browser), 'products.jsonl');
  const original = await readFile(file, 'utf8');

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await screen.getByRole('button', /^Edit price, which fails validation:/).tap();
    await screen.getByRole('textbox', 'price', { exact: true }).fill('5');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    await screen.getByRole('button', 'Remove legacy from every row', { exact: true }).tap();
    await expect(screen.getByRole('cell').filter({ hasText: 'removed' })).toBeVisible();
    await app.screenshot('The fixed price and legacy marked for removal');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to products.jsonl',
    );
    await expect.poll(() => linesOf(file)).toEqual([{ id: 1, name: 'Broken widget', price: 5 }]);
    await expect(failing).toBeHidden();
    await expect(screen.getByRole('columnheader').filter({ hasText: 'legacy' })).toBeHidden();
  } finally {
    await writeFile(file, original);
  }
});

test('refuses to save a value the schema rejects, keeping the change', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const row = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  await expect(row).toBeVisible();

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await row.getByRole('button', 'Edit email', { exact: true }).tap();
    await screen.getByRole('textbox', 'email', { exact: true }).fill('not-an-email');
    await expect(screen.getByRole('dialog')).toContainText('1 issue');
    await expect(screen.getByRole('dialog')).toContainText('email:');
    await app.screenshot('The cell editor naming the issue');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    const save = screen.getByRole('button', 'Save 1 change', { exact: true });
    await save.tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'email' })).toContainText('email');
    await expect(save).toBeVisible();
    expect(await readFile(file, 'utf8')).toBe(original);
  } finally {
    await writeFile(file, original);
  }
});

test('reloads the table when its file changes on disk', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const row = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  await expect(row.getByRole('button', 'Edit name', { exact: true })).toHaveText('Ada Lovelace');

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');

  try {
    await writeFile(file, original.replace('Ada Lovelace', 'Ada King'));
    await expect(row.getByRole('button', 'Edit name', { exact: true })).toHaveText('Ada King');
    await app.screenshot('The table reloaded from the changed file');
  } finally {
    await writeFile(file, original);
  }
});

test('keeps unsaved edits and the displayed rows until discarded, then reloads and clears the file-change warning', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const ada = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  const grace = screen.getByRole('row').filter({ hasText: 'grace@example.test' });
  const adaName = ada.getByRole('button', 'Edit name', { exact: true });
  const graceName = grace.getByRole('button', 'Edit name', { exact: true });
  await expect(adaName).toHaveText('Ada Lovelace');
  await expect(graceName).toHaveText('Grace Hopper');

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');
  const changed = original.replace('Ada Lovelace', 'Ada King').replace('Grace Hopper', 'Grace Brewster');
  const warning = screen.getByRole('alert').filter({ hasText: 'The files changed on disk' });
  const save = screen.getByRole('button', 'Save 1 change', { exact: true });

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await adaName.tap();
    await screen.getByRole('textbox', 'name', { exact: true }).fill('Ada Byron');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    await expect(save).toBeVisible();

    await writeFile(file, changed);
    await expect(warning).toBeVisible();
    await expect(adaName).toHaveText('Ada Byron');
    await expect(graceName).toHaveText('Grace Hopper');
    await expect(save).toBeVisible();
    await app.screenshot('The file-change warning with unsaved edits and the previous rows');

    await screen.getByRole('button', 'Discard', { exact: true }).tap();
    await expect(adaName).toHaveText('Ada King');
    await expect(graceName).toHaveText('Grace Brewster');
    await expect(warning).toBeHidden();
    await expect(save).toBeHidden();
    expect(await readFile(file, 'utf8')).toBe(changed);
    await app.screenshot('The current rows after discarding, with the file-change warning cleared');
  } finally {
    await writeFile(file, original);
  }
});

test('saves changes begun before the file changed on disk onto its current rows', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const row = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  await expect(row).toBeVisible();

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');
  const changed = original.replace('Grace Hopper', 'Grace Brewster');

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await row.getByRole('button', 'Edit name', { exact: true }).tap();
    await screen.getByRole('textbox', 'name', { exact: true }).fill('Ada Byron');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    await writeFile(file, changed);
    await expect(screen.getByRole('alert').filter({ hasText: 'The files changed on disk' })).toBeVisible();
    await app.screenshot('The notice that the files changed on disk');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to users.jsonl',
    );
    await expect.poll(() => readFile(file, 'utf8')).toBe(changed.replace('Ada Lovelace', 'Ada Byron'));
  } finally {
    await writeFile(file, original);
  }
});

test('refuses to save changes to rows addressed by position once the file changed on disk', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^products/)
    .tap();
  const failing = screen.getByRole('alert').filter({ hasText: 'fail validation' });
  await expect(failing).toBeVisible();

  const file = join(await dataDirOf(browser), 'products.jsonl');
  const original = await readFile(file, 'utf8');
  const changed = original.replace('Broken widget', 'Mended widget');

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await screen.getByRole('button', /^Edit price, which fails validation:/).tap();
    await screen.getByRole('textbox', 'price', { exact: true }).fill('5');
    await expect(screen.getByRole('dialog')).toContainText('1 issue');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    await writeFile(file, changed);
    await expect(screen.getByRole('alert').filter({ hasText: 'The files changed on disk' })).toBeVisible();
    const save = screen.getByRole('button', 'Save 1 change', { exact: true });
    await save.tap();
    await expect(
      screen.getByRole('alert').filter({ hasText: 'products.jsonl changed since its rows were read' }),
    ).toBeVisible();
    await app.screenshot('The save refused for the changed file');
    await expect(save).toBeHidden();
    expect(await readFile(file, 'utf8')).toBe(changed);
  } finally {
    await writeFile(file, original);
  }
});

test('marks a value the schema fills in as the default', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^tasks/)
    .tap();
  const row = screen.getByRole('row').filter({ hasText: 'Ship the release' });
  await expect(row.getByRole('button', 'Edit done', { exact: true })).toHaveText(/^false\s*default$/);
  await app.screenshot('The default value of done');
});

test('removes a field from a row, leaving its value to the schema', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^tasks/)
    .tap();
  const row = screen.getByRole('row').filter({ hasText: 'Write the tests' });
  await expect(row.getByRole('button', 'Edit done', { exact: true })).toHaveText('true');

  const file = join(await dataDirOf(browser), 'tasks.jsonl');
  const original = await readFile(file, 'utf8');
  const expected = await linesOf(file);
  delete expected[0].done;

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await row.getByRole('button', 'Edit done', { exact: true }).tap();
    await screen.getByRole('button', 'Remove field', { exact: true }).tap();
    await expect(row.getByRole('button', 'Edit done', { exact: true })).toHaveText('removed');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to tasks.jsonl',
    );
    await expect.poll(() => linesOf(file)).toEqual(expected);
    await expect(row.getByRole('button', 'Edit done', { exact: true })).toHaveText(/^false\s*default$/);
    await app.screenshot('The removed field read again as the default');
  } finally {
    await writeFile(file, original);
  }
});

test('discards every unsaved change, leaving the file as it was', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const ada = screen.getByRole('row').filter({ hasText: 'ada@example.test' });
  const grace = screen.getByRole('row').filter({ hasText: 'grace@example.test' });
  await expect(ada).toBeVisible();

  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');

  try {
    await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
    await ada.getByRole('button', 'Edit name', { exact: true }).tap();
    await screen.getByRole('textbox', 'name', { exact: true }).fill('Ada Byron');
    await screen.getByRole('button', 'Set', { exact: true }).tap();
    await grace.getByRole('checkbox', 'Select row', { exact: true }).tap();
    await screen.getByRole('button', /^Delete\s*1$/).tap();
    const save = screen.getByRole('button', 'Save 2 changes', { exact: true });
    await expect(save).toBeVisible();
    await screen.getByRole('button', 'Discard', { exact: true }).tap();
    await expect(save).toBeHidden();
    await expect(ada.getByRole('button', 'Edit name', { exact: true })).toHaveText('Ada Lovelace');
    await expect(grace.getByRole('checkbox', 'Select row', { exact: true })).toBeVisible();
    await app.screenshot('The table after discarding');
    expect(await readFile(file, 'utf8')).toBe(original);
  } finally {
    await writeFile(file, original);
  }
});

test('shows failing cells and fields outside the schema from the file', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^products/)
    .tap();
  await expect(screen.getByRole('alert')).toContainText('1 row of products fail validation');
  await expect(screen.getByRole('button', /^Row 1 fails validation:/)).toBeVisible();
  await expect(screen.getByRole('button', /^Edit price, which fails validation:/)).toHaveText('-5');
  await expect(screen.getByRole('columnheader').filter({ hasText: 'legacy' })).toContainText('not in schema');
  await expect(screen.getByRole('cell').filter({ hasText: 'retired' })).toBeVisible();
  await app.screenshot('The failing row and the field outside the schema');
});

test('shows the declared definition in the Schema dialog, and the schema file source in its Code tab', async ({
  app,
  screen,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  await screen.getByRole('button', 'Schema', { exact: true }).tap();
  const dialog = screen.getByRole('dialog', 'users.schema.ts');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('cell').filter({ hasText: 'email' })).toBeVisible();
  await expect(dialog.getByRole('heading', 'Columns', { exact: true })).toBeVisible();
  await app.screenshot('The Schema dialog on its definition');
  await dialog.getByRole('tab', 'Code', { exact: true }).tap();
  const source = await readFile(new URL('../fixtures/users.schema.ts', import.meta.url), 'utf8');
  await expect(dialog.getByLabel('users.schema.ts', { exact: true })).toHaveText(source);
  await app.screenshot('The Schema dialog on its code');
  await dialog.getByRole('button', 'Close', { exact: true }).tap();
  await expect(dialog).toBeHidden();
});

test('follows a foreign key to the schema of the table it references, and back', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Schema', { exact: true }).tap();
  const hash = () => browser.evaluate(async () => location.hash);
  const orders = screen.getByRole('dialog', 'orders.schema.ts');
  const users = screen.getByRole('dialog', 'users.schema.ts');
  await expect(orders).toBeVisible();
  expect(await hash()).toBe('#orders?schema=orders');
  await expect(orders.getByRole('button', /^Back to the schema/)).toHaveCount(0);

  await orders.getByRole('link', 'users', { exact: true }).first().tap();
  await expect(users).toBeVisible();
  expect(await hash()).toBe('#orders?schema=users');
  await app.screenshot('The schema reached through a foreign key');

  await users.getByRole('button', 'Back to the schema of orders', { exact: true }).tap();
  await expect(orders).toBeVisible();
  expect(await hash()).toBe('#orders?schema=orders');

  await orders.getByRole('link', 'users', { exact: true }).first().tap();
  await expect(users).toBeVisible();
  await browser.evaluate(async () => (history.back(), null));
  await expect(orders).toBeVisible();
  await browser.evaluate(async () => (history.forward(), null));
  await expect(users).toBeVisible();
  await expect(users.getByRole('button', 'Back to the schema of orders', { exact: true })).toBeVisible();

  await browser.evaluate(async () => (setTimeout(() => location.reload(), 0), null));
  await expect(users).toBeVisible();
  await expect(users.getByRole('button', 'Back to the schema of orders', { exact: true })).toBeVisible();
  expect(await hash()).toBe('#orders?schema=users');
});

test('leaves no schema entry in the history once the dialog is closed after following a foreign key', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Schema', { exact: true }).tap();
  await screen.getByRole('dialog', 'orders.schema.ts').getByRole('link', 'users', { exact: true }).first().tap();
  await expect(screen.getByRole('dialog', 'users.schema.ts')).toBeVisible();

  await screen.getByRole('dialog').getByRole('button', 'Close', { exact: true }).tap();
  await expect(screen.getByRole('dialog')).toBeHidden();
  expect(await browser.evaluate(async () => location.hash)).toBe('#orders');

  await browser.evaluate(async () => (history.back(), null));
  await expect(screen.getByRole('heading', 'codes', { exact: true })).toBeVisible();
  await expect(screen.getByRole('dialog')).toBeHidden();
  expect(await browser.evaluate(async () => location.hash)).not.toContain('schema');
});

test('leaves no schema entry in the history when a schema opened by its address is closed after following a link', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await app.open('/#orders?schema=orders');
  await expect(screen.getByRole('dialog', 'orders.schema.ts')).toBeVisible();
  await screen.getByRole('dialog', 'orders.schema.ts').getByRole('link', 'users', { exact: true }).first().tap();
  await expect(screen.getByRole('dialog', 'users.schema.ts')).toBeVisible();

  await screen.getByRole('dialog').getByRole('button', 'Close', { exact: true }).tap();
  await expect(screen.getByRole('dialog')).toBeHidden();
  expect(await browser.evaluate(async () => location.hash)).toBe('#orders');

  await browser.evaluate(async () => (history.back(), null));
  await expect(screen.getByRole('heading', 'codes', { exact: true })).toBeVisible();
  await expect(screen.getByRole('dialog')).toBeHidden();
});

test('opens the schema again when history returns to a table it was open on', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Schema', { exact: true }).tap();
  await expect(screen.getByRole('dialog', 'orders.schema.ts')).toBeVisible();

  await browser.evaluate(async () => ((location.hash = '#users'), null));
  await expect(screen.getByRole('heading', 'users', { exact: true })).toBeVisible();
  await expect(screen.getByRole('dialog')).toBeHidden();

  await browser.evaluate(async () => (history.back(), null));
  await expect(screen.getByRole('dialog', 'orders.schema.ts')).toBeVisible();
  expect(await browser.evaluate(async () => location.hash)).toBe('#orders?schema=orders');
  await screen.getByRole('dialog').getByRole('button', 'Close', { exact: true }).tap();
  await expect(screen.getByRole('heading', 'orders', { exact: true })).toBeVisible();
});

test('opens and closes the table drawer at 390px', async ({ app, screen, browser }) => {
  await browser.setViewport({ width: 390, height: 844 });
  await app.open('/');
  await expect(screen.getByRole('heading', 'codes', { exact: true })).toBeVisible();
  const navigation = screen.getByRole('navigation');
  await expect(navigation).toBeHidden();
  await screen.getByRole('button', 'Open the table list').tap();
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole('button')).toHaveCount(6);
  await app.screenshot('The table list open at 390px');
  await screen.getByRole('button', 'Close the table list').tap();
  await expect(navigation).toBeHidden();
  await screen.getByRole('button', 'Open the table list').tap();
  await navigation.getByRole('button', /^users/).tap();
  await expect(screen.getByRole('heading', 'users', { exact: true })).toBeVisible();
  await expect(navigation).toBeHidden();
  expect(await browser.evaluate(() => window.innerWidth)).toBe(390);
});

test('saves a change made in the row form to the JSONL file', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');
  const expected = await linesOf(file);
  expected[1].name = 'Grace Brewster Hopper';

  try {
    await screen
      .getByRole('row')
      .filter({ hasText: 'grace@example.test' })
      .getByRole('button', 'Edit name', { exact: true })
      .tap();
    const form = screen.getByRole('complementary', 'users · id 2', { exact: true });
    await expect(form).toBeVisible();
    await form.getByRole('textbox', 'name', { exact: true }).fill('Grace Brewster Hopper');
    await app.screenshot('A name changed in the row form');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to users.jsonl',
    );
    await expect.poll(() => linesOf(file)).toEqual(expected);
  } finally {
    await writeFile(file, original);
  }
});

test('edits a key inside a JSON value as a field of the row form, offering keys only as the schema takes them', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  const file = join(await dataDirOf(browser), 'orders.jsonl');
  const original = await readFile(file, 'utf8');
  const expected = await linesOf(file);
  expected[0].items[0].quantity = 3;

  try {
    await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();
    const form = screen.getByRole('complementary', 'orders · id 1', { exact: true });
    await expect(form.getByRole('textbox', 'items.0.name', { exact: true })).toHaveValue('Pen');
    // Not offered for an item of a strict object, which takes no key it does not name; offered for a record
    await expect(form.getByRole('button', 'Add a key to items.0', { exact: true })).toHaveCount(0);
    await expect(form.getByRole('button', 'Add a key to meta', { exact: true })).toBeVisible();
    await app.screenshot('A JSON value as fields in the row form');

    await form.getByRole('textbox', 'items.0.quantity', { exact: true }).fill('3');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to orders.jsonl',
    );
    await expect.poll(() => linesOf(file)).toEqual(expected);
  } finally {
    await writeFile(file, original);
  }
});

test('opens the row a foreign key refers to from the row form', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();

  await screen.getByRole('button', 'Open users where id is 2', { exact: true }).tap();

  await expect(screen.getByRole('heading', 'users', { exact: true })).toBeVisible();
  await expect(screen.getByRole('complementary', 'users · id 2', { exact: true })).toBeVisible();
  await app.screenshot('The row a foreign key refers to');
});

test('opens a row in the hidden row form with a double click', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
  await expect(screen.getByRole('complementary', 'Row form', { exact: true })).toBeHidden();

  await screen
    .getByRole('row')
    .filter({ hasText: 'ada@example.test' })
    .getByRole('button', 'Edit email', { exact: true })
    .doubleTap();

  await expect(screen.getByRole('complementary', 'users · id 1', { exact: true })).toBeVisible();
  await app.screenshot('A row shown in the form from a double click');
});

test('opens a row in the hidden row form with a double click on a JSON cell, which edits in a dialog', async ({
  app,
  screen,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
  await expect(screen.getByRole('complementary', 'Row form', { exact: true })).toBeHidden();

  const cell = screen.getByRole('button', 'Edit meta', { exact: true });
  await cell.doubleTap();

  await expect(screen.getByRole('complementary', 'orders · id 1', { exact: true })).toBeVisible();
  await expect(screen.getByRole('dialog')).toBeHidden();
  await app.screenshot('A row shown in the form from a double click on a JSON cell');

  await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
  await cell.tap();
  const editor = screen.getByRole('dialog', 'Edit meta', { exact: true });
  await editor.getByRole('textbox', 'meta.source', { exact: true }).doubleTap();
  await expect(editor).toBeVisible();
});

test('breaks a line of text with Shift+Enter, and none with Enter alone', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  await screen.getByRole('button', 'Edit name', { exact: true }).first().tap();
  const name = screen
    .getByRole('complementary', 'users · id 1', { exact: true })
    .getByRole('textbox', 'name', { exact: true });
  await name.fill('Ada');

  await name.press('Enter');
  await name.press('Shift+Enter');
  await name.press('L');

  await expect(name).toHaveValue('Ada\nL');
  await app.screenshot('A line broken with Shift+Enter');
  await screen.getByRole('button', 'Discard', { exact: true }).tap();
});

test('edits a JSON cell as fields of its own', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();

  await screen.getByRole('button', 'Edit items', { exact: true }).tap();
  const editor = screen.getByRole('dialog');
  await expect(editor.getByRole('textbox', 'items.0.name', { exact: true })).toHaveValue('Pen');
  await app.screenshot('A JSON cell edited as fields');

  await editor.getByRole('button', 'Edit items as JSON', { exact: true }).tap();
  await expect(editor.getByRole('textbox', 'items', { exact: true })).toBeVisible();
});

test('adds a row filled in the new row dialog, and saves it to the JSONL file', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const file = join(await dataDirOf(browser), 'users.jsonl');
  const original = await readFile(file, 'utf8');
  const expected = [...(await linesOf(file)), { id: 3, name: 'Linus', email: 'linus@example.test' }];

  try {
    await screen.getByRole('button', 'Add record', { exact: true }).tap();
    const dialog = screen.getByRole('dialog', 'New row in users', { exact: true });
    await dialog.getByRole('combobox', 'Data directory', { exact: true }).selectOption(await dataDirOf(browser));
    await dialog.getByRole('textbox', 'id', { exact: true }).fill('3');
    await dialog.getByRole('textbox', 'name', { exact: true }).fill('Linus');
    await expect(dialog).toContainText('email:');
    await app.screenshot('The new row dialog checking the whole row');
    await dialog.getByRole('textbox', 'email', { exact: true }).fill('linus@example.test');
    await dialog.getByRole('button', 'Add', { exact: true }).tap();
    await expect(dialog).toBeHidden();

    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(screen.getByRole('alert').filter({ hasText: 'Saved 1 change(s)' })).toContainText(
      'Saved 1 change(s) to users.jsonl',
    );
    await expect.poll(() => linesOf(file)).toEqual(expected);
  } finally {
    await writeFile(file, original);
  }
});

test('offers null only for a column that can hold it, in the row form and the cell editor', async ({ app, screen }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();
  const form = screen.getByRole('complementary', 'orders · id 1', { exact: true });

  // customerId and items refuse null in the schema. meta takes it there, but every row holds a value
  // in it, so its column is NOT NULL and a null would fail on save. note is nullish and holds a null
  await expect(form.getByRole('button', 'Set customerId to null', { exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', 'Set items to null', { exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', 'Set meta to null', { exact: true })).toHaveCount(0);
  await form.getByRole('textbox', 'note', { exact: true }).fill('gift');
  await expect(form.getByRole('button', 'Set note to null', { exact: true })).toBeVisible();
  await app.screenshot('Set null offered on note only, in the row form');
  await screen.getByRole('button', 'Discard', { exact: true }).tap();

  await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
  await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();
  await expect(screen.getByRole('textbox', 'customerId', { exact: true })).toBeVisible();
  await expect(screen.getByRole('button', 'Set null', { exact: true })).toHaveCount(0);
  await screen.getByRole('textbox', 'customerId', { exact: true }).press('Escape');

  await screen.getByRole('button', 'Edit note', { exact: true }).tap();
  await expect(screen.getByRole('button', 'Set null', { exact: true })).toBeVisible();
  await app.screenshot('Set null offered in the cell editor of note');
});

test('offers removing a key only where the schema lets it be left out, in the row form, the cell editor and inside JSON', async ({
  app,
  screen,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^orders/)
    .tap();
  await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();
  const form = screen.getByRole('complementary', 'orders · id 1', { exact: true });

  // note is nullish, so it can be left out; customerId and items are needed
  await expect(form.getByRole('button', 'Remove note', { exact: true })).toBeVisible();
  await expect(form.getByRole('button', 'Remove customerId', { exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', 'Remove items', { exact: true })).toHaveCount(0);
  // Inside JSON: the name of an item of a strict object is needed; a key of the record meta is not
  await expect(form.getByRole('button', 'Remove items.0.name', { exact: true })).toHaveCount(0);
  await expect(form.getByRole('button', 'Remove meta.source', { exact: true })).toBeVisible();
  await app.screenshot('Removing a key offered on note and meta.source only, in the row form');

  await screen.getByRole('button', 'Hide the row form', { exact: true }).tap();
  await screen.getByRole('button', 'Edit customerId', { exact: true }).tap();
  await expect(screen.getByRole('textbox', 'customerId', { exact: true })).toBeVisible();
  await expect(screen.getByRole('button', 'Remove field', { exact: true })).toHaveCount(0);
  await screen.getByRole('textbox', 'customerId', { exact: true }).press('Escape');

  await screen.getByRole('button', 'Edit note', { exact: true }).tap();
  await expect(screen.getByRole('button', 'Remove field', { exact: true })).toBeVisible();
  await app.screenshot('Remove field offered in the cell editor of note');
});

test('inserts into the selected data set, then updates and deletes the row in that file', async ({
  app,
  screen,
  browser,
}) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const baseDir = await dataDirOf(browser);
  const baseFile = join(baseDir, 'users.jsonl');
  const localDir = join(baseDir, 'local');
  const localFile = join(localDir, 'users.jsonl');
  const original = await readFile(baseFile, 'utf8');
  try {
    await screen.getByRole('button', 'Add record', { exact: true }).tap();
    const dialog = screen.getByRole('dialog', 'New row in users', { exact: true });
    await dialog.getByRole('combobox', 'Data directory', { exact: true }).selectOption(localDir);
    await dialog.getByRole('textbox', 'id', { exact: true }).fill('4');
    await dialog.getByRole('textbox', 'name', { exact: true }).fill('Local person');
    await dialog.getByRole('textbox', 'email', { exact: true }).fill('local@example.test');
    await app.screenshot('The insert destination selected');
    await dialog.getByRole('button', 'Add', { exact: true }).tap();
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect.poll(() => linesOf(localFile)).toEqual([{ id: 4, name: 'Local person', email: 'local@example.test' }]);
    const row = screen.getByRole('row').filter({ hasText: 'local@example.test' });
    await row.getByRole('button', 'Edit name', { exact: true }).tap();
    const form = screen.getByRole('complementary', 'users · id 4', { exact: true });
    await form.getByRole('textbox', 'name', { exact: true }).fill('Local updated');
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect
      .poll(() => linesOf(localFile))
      .toEqual([{ id: 4, name: 'Local updated', email: 'local@example.test' }]);
    await row.getByRole('checkbox', 'Select row', { exact: true }).tap();
    await screen.getByRole('button', /^Delete\s*1$/).tap();
    await screen.getByRole('button', 'Save 1 change', { exact: true }).tap();
    await expect(row).toBeHidden();
    expect((await readFile(localFile, 'utf8')).trim()).toBe('');
    expect(await readFile(baseFile, 'utf8')).toBe(original);
  } finally {
    await rm(localFile, { force: true });
  }
});

test('keeps the portaled cell editor open on a stored row click', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  const cell = screen
    .getByRole('row')
    .filter({ hasText: 'ada@example.test' })
    .getByRole('button', 'Edit name', { exact: true });
  await cell.tap();
  await expect(screen.getByRole('complementary', 'users · id 1', { exact: true })).toBeVisible();
  await cell.doubleTap();
  const editor = browser.locator('[data-slot="popover-content"][data-state="open"]');
  const input = editor.getByRole('textbox', 'name', { exact: true });
  await input.tap();
  await expect(input).toBeVisible();
  await input.fill('Ada Byron');
  await editor.getByRole('button', 'Set', { exact: true }).tap();
  await expect(cell).toHaveText('Ada Byron');
});

test('keeps the portaled cell editor open on an inserted row click', async ({ app, screen, browser }) => {
  await app.open('/');
  await screen
    .getByRole('navigation')
    .getByRole('button', /^users/)
    .tap();
  await screen.getByRole('button', 'Add record', { exact: true }).tap();
  const dialog = screen.getByRole('dialog', 'New row in users', { exact: true });
  await dialog.getByRole('combobox', 'Data directory', { exact: true }).selectOption(await dataDirOf(browser));
  await dialog.getByRole('textbox', 'id', { exact: true }).fill('3');
  await dialog.getByRole('textbox', 'name', { exact: true }).fill('Linus');
  await dialog.getByRole('textbox', 'email', { exact: true }).fill('linus@example.test');
  await dialog.getByRole('button', 'Add', { exact: true }).tap();
  await expect(screen.getByRole('complementary', 'users · new row', { exact: true })).toBeVisible();

  const cell = screen
    .getByRole('row')
    .filter({ hasText: 'linus@example.test' })
    .getByRole('button', 'Edit name', { exact: true });
  await cell.doubleTap();
  const editor = browser.locator('[data-slot="popover-content"][data-state="open"]');
  const input = editor.getByRole('textbox', 'name', { exact: true });
  await input.tap();
  await expect(input).toBeVisible();
  await input.fill('Linus Torvalds');
  await editor.getByRole('button', 'Set', { exact: true }).tap();
  await expect(cell).toHaveText('Linus Torvalds');
});
