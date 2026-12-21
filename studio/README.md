# @lines-db/studio

[日本語](./README.ja.md)

Studio is a browser editor for [lines-db](https://github.com/toiroakr/lines-db). It runs a local server, reads JSONL tables, and validates edits against their schemas before saving.

## Start Studio

Studio uses CSS [`@scope`](https://caniuse.com/css-cascade-scope) in both the CLI and embedded layouts. Use Chrome or Edge 118+, Safari 17.4+, or Firefox 146+ for Studio's base styles and layout utilities to apply.

Requires Node.js 22.18.0 or later. Install both packages in the project.

```bash
npm install -D lines-db @lines-db/studio
npx lines-db studio ./data --open
```

The default URL is `http://127.0.0.1:4848`. Use `--port` to change the port, or `--port 0` to pick a free one. `--open` opens the browser. Press Ctrl+C to stop the server.

A table needs a primary key with a value on every row to be editable. Studio uses the `id` column or the schema's `primaryKey` definition. Tables without a primary key are read-only.

## Edit and save

Select a table to see its rows and columns. The row form beside the grid edits all fields of a record. Open it from the button on the right of the toolbar, and drag its edge to resize it. While the form is open, click a row to select it or double-click a cell to edit it. When the form is hidden, double-click a row to open it. Foreign key fields link to the referenced row.

Use **Add record** to create a row, or select rows to delete them. The dialog includes the primary key and checks the whole row as you enter values. Empty fields are omitted so the schema can fill them in.

Edits, additions, and deletions remain pending until **Save N changes** in the footer writes them in one transaction. **Discard** removes the pending changes. If validation fails, Studio shows the errors and keeps the edits for correction. A normal save rewrites the table's JSONL file, so formatting on unchanged lines can also change.

### Fields and JSON values

The cell editor validates values as you type and shows errors below the affected field. **Set** adds the value to the pending changes; it does not save the file. Press Enter to set a value, or Cmd/Ctrl+Enter in the JSON editor. Text fields grow to fit their contents, and Shift+Enter inserts a line break.

JSON objects have an input for each key, arrays have one for each item, and arrays of objects have a block for each item. Switch a block to the JSON editor to edit the value as text. Syntax errors are marked in place. Comments and trailing commas are accepted while editing and removed when you set the value.

Values supplied by the schema are dimmed and marked **default**. **Remove field** omits a field from the file so the schema can supply its value again. **Set null** sets it to null. Studio offers these actions only when the schema accepts them. It checks a sample row to determine whether a field can be removed or set to null, or whether keys can be added or removed within a JSON value.

By default, saves write explicitly supplied fields and generated primary keys. Other schema defaults remain omitted. Use `--write-filled-values all` to write every value, including defaults. See [write-back behavior](https://github.com/toiroakr/lines-db/blob/main/lib/README.md#values-the-schema-fills-in) for details.

When the schema transforms a value (a `create` hook turning `"1"` into `"ORD-1"`), the grid shows an **Input / Output / Both** switch. Input, the default, is what the file holds and what a cell edits; Output is what the schema makes of it and is read-only; a column whose lines hold values of another type than the schema makes (such as `"yes"` for a boolean) is edited in the Input view as text when the lines hold strings, and as JSON when they hold other values, such as numbers or objects; a new row is always filled in by these input types; a field only the lines hold, which the schema renames (a `backward` transformation) or removes, is shown in the Input view marked **file only**, and a field the schema makes from others is marked **made by the schema**, both read-only for a row of the file; a new row is given the fields the file holds, file only ones included, and not those the schema makes; Both shows the editable input marked **in** with the output marked **out** under it. With the default `--write-filled-values primaryKey`, a save writes the input, except for fields named in `writeBackFields`, foreign-key columns a `CASCADE` or `SET NULL` action can change, and values a line cannot hold, such as a bigint, which are written as the database has them; with `all` it writes the transformed value.

### Fix invalid rows

When a table contains rows that fail validation, Studio displays the original file and marks the affected rows and cells. Saving a correction validates the row and rewrites only that line. Other lines remain unchanged. Once every row passes validation, Studio loads the table normally.

Adding and deleting rows is disabled while the table has validation errors. Unknown fields rejected by the schema are marked **not in schema**; the column header can remove that field from every row.

## Inspect schemas

**Schema** shows columns, foreign keys, and indexes. Each column lists its type and whether it is optional or nullable. Foreign keys link to the referenced table's schema. The URL records the open schema, for example `#orders?schema=customers`.

Studio reads declared columns from the schema's Standard Schema `types` using the TypeScript installed in the project. It supports the compiler API in TypeScript 5 and 6 and the Corsa API in TypeScript 7.1 and later. If TypeScript is unavailable or the schema does not declare types, Studio infers columns from the rows and labels them accordingly.

The **Code** tab shows the schema file as stored on disk, with syntax highlighting. Tables with invalid rows show only the code. The theme control below the grid lets you choose system, light, or dark colors.

## Shared schemas and data sets

Use `--schema-dir` when the schema files live separately from the data.

```bash
npx lines-db studio seed/data/cogs --schema-dir seed/data
```

Repeat `--data-dir` to combine several data directories. A positional directory can also be combined with `--data-dir`. Multiple directories require `--schema-dir`.

```bash
npx lines-db studio --data-dir seed/data --data-dir seed/data/cogs --schema-dir seed/data
```

Validation, declared columns, foreign keys, and the Schema dialog use the shared schemas. Unique constraints and foreign keys are checked across all selected data sets.

Updates and deletions go back to each row's source file. In **Add record**, choose the destination directory; Studio creates the table file there if needed. If a save fails after writing a file, Studio attempts to restore the files it already wrote.

## Changes made outside Studio

Studio watches the files on disk, including the project files the schemas import, such as a table definition. With no pending edits, it reloads changed data automatically. With pending edits, it shows a notice.

Before saving, Studio reloads changed schemas and validates against them. If a file that the save would write has changed, the save stops, names the file, and reloads the tables without writing. This includes tables affected by foreign key actions such as `CASCADE` or `SET NULL`. Changes to unrelated table files do not stop the save.

## Local server

The server creates a token at startup and includes it in the page. The page stores it in `sessionStorage` and sends it with API requests. Requests without the token receive a 401 response. Pages on other sites cannot read the Studio page to obtain the token.

The server accepts requests addressed to its local host. Writes must come from the Studio page with an `application/json` content type.

## Start from code

```js
import { startStudioServer } from '@lines-db/studio';

const studio = await startStudioServer({ dataDir: './data', port: 4848 });
console.log(studio.url);
await studio.close();
```

## Serve from another server

`createStudioHandler` resolves to `{ token, fetch(request), close() }`. Its `fetch` is a Web-standard handler, `(request: Request) => Promise<Response>`, to mount in a server of your own instead of starting one. It checks neither the Host nor which path it is mounted under, so mount it at a path of your choice, strip that path from the URL it receives, and check the Host yourself.

```js
import { createStudioHandler } from '@lines-db/studio';

const studio = await createStudioHandler({
  dataDir: './data',
  frameAncestors: 'self',
  requestHeaders: { 'x-studio-host': 'embedded' },
});

// Create the handler once at startup and pass every request to `studio.fetch`.
// `close()` stops the file watchers and ends the event streams for good, so call it only at shutdown.
const response = await studio.fetch(request);
await studio.close();
```

- The page requests the API with addresses relative to its own, so it works at any path, as long as the page is opened with a trailing slash.
- `frameAncestors` is `'none'` by default, which keeps every page from framing the studio. `'self'` lets a page of the same origin frame it.
- `requestHeaders` are sent by the page with every API request except the live-reload stream, for a host that checks them before passing a request on. The stream is requested by an event source, which cannot send headers, so the host has to let `GET /api/events` through without them. The values are written into the page, so they are not secrets from anyone who can load it.
- A write is rejected when its `Origin` header is present and is not the origin of the request URL. A request without `Origin` passes this check, and a write still needs the token and `application/json`.

## Embed Studio in a React page

Use `StudioProvider` with the typed client from `@lines-db/studio/client`. Mount `StudioDefaultLayout` for the layout served by the CLI. Import the stylesheet once and give the Studio container a height.

```tsx
import { adoptPage, createStudioClient } from '@lines-db/studio/client';
import { StudioDefaultLayout, StudioProvider } from '@lines-db/studio/ui';
import '@lines-db/studio/ui/style.css';

const { token, headers } = adoptPage();
const client = createStudioClient({ token, headers, baseUrl: '/seed/' });

export function SeedStudio() {
  return (
    <StudioProvider client={client} style={{ height: '80vh' }}>
      <StudioDefaultLayout />
    </StudioProvider>
  );
}
```

- `adoptPage()` reads the Studio token and request headers from the page's metadata. Use the handler's mount path as `baseUrl`. It defaults to the current page's directory.
- Keep the client and any supplied `navigation` object stable across renders. Replacing either resets the editing session and loads the tables again.
- The default navigation is local to the Provider. Pass `navigation={hashNavigation}` to use the browser hash and history, as the CLI does.
- React and React DOM are peer dependencies. The client can also be used independently. Its `onChange` stream sends the token in its URL because browser event sources cannot send custom headers.

### Compose a two-row header

Use the table toolbar for the title, row count, Schema, value view, and reload. The row toolbar contains the filter and row operations, with the row-form toggle at its right edge.

```tsx
import {
  StudioProvider,
  StudioTableSearch,
  StudioTableList,
  StudioTableTitle,
  StudioRowCount,
  StudioSchemaButton,
  StudioViewSwitch,
  StudioReloadButton,
  StudioRowFilter,
  StudioAddRowButton,
  StudioDeleteSelectedButton,
  StudioRowFormToggle,
  StudioNotifications,
  StudioSaveBar,
  StudioDataGrid,
  StudioRowForm,
  StudioThemeToggle,
  StudioSchemaDialog,
  StudioNewRecordDialog,
} from '@lines-db/studio/ui';
import type { StudioClient } from '@lines-db/studio/client';
import '@lines-db/studio/ui/style.css';

function HostStudio({ client }: { client: StudioClient }) {
  return (
    <StudioProvider client={client} className="host-studio">
      <div className="host-shell">
        <aside className="host-tables">
          <StudioTableSearch />
          <StudioTableList />
        </aside>
        <main className="host-workspace">
          <header>
            <div className="host-table-toolbar">
              <StudioTableTitle />
              <StudioRowCount />
              <StudioSchemaButton />
              <StudioViewSwitch />
              <StudioReloadButton />
            </div>
            <div className="host-row-toolbar">
              <StudioRowFilter />
              <StudioAddRowButton />
              <StudioDeleteSelectedButton />
              <StudioRowFormToggle className="host-form-toggle" />
            </div>
          </header>
          <StudioNotifications />
          <div className="host-workbench">
            <StudioDataGrid />
            <StudioRowForm presentation="inline" />
          </div>
          <footer className="host-footer">
            <StudioSaveBar />
            <StudioThemeToggle />
          </footer>
        </main>
      </div>
      <StudioSchemaDialog />
      <StudioNewRecordDialog />
    </StudioProvider>
  );
}
```

```css
.host-studio {
  height: 80vh;
}

.host-shell {
  display: grid;
  grid-template-columns: minmax(10rem, 15rem) minmax(0, 1fr);
  height: 100%;
}

.host-tables,
.host-workspace {
  display: flex;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}

.host-table-toolbar,
.host-row-toolbar,
.host-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  padding: 0.5rem;
}

.host-form-toggle {
  margin-inline-start: auto;
}

.host-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  flex: 1;
  min-height: 0;
}

.host-workbench [data-studio-part='row-form'] {
  width: min(22rem, 35vw);
}
```

Mount `StudioSchemaDialog` or `StudioSchemaPanel` to display the schema opened by `StudioSchemaButton`. Mount `StudioNewRecordDialog` or `StudioNewRecordForm` for the draft opened by `StudioAddRowButton`. Use one of each modal per Provider. The inline row form follows the same toggle and selected row as the drawer.

### Customize the UI

Each part accepts `className` and `style` on its root. Buttons with a `text` prop use `label`, `ariaLabel`, and `tooltip`. Conditional controls such as the schema button, value switch, and delete button accept `visibility="always"` to render a disabled control when unavailable. Format counts with `StudioRowCount` and `StudioDeleteSelectedButton`'s `format` props. Pass children to `StudioSaveBar` to replace its actions.

Use `StudioDataGrid.renderEmpty`, `StudioRowForm.renderEmpty`, and `StudioNotifications.renderNotice` to customize those regions. To replace the grid yourself, read `status` and `emptyReason` from `useStudioState()`. The empty reasons are `no-tables`, `empty-table`, and `no-matches`.

`useStudioState()` exposes the table, counts, rows, pending changes, validation, and capabilities. `visibleRows` and the visible count reflect the filter on stored rows. Pending inserts are in `changes.inserts`. Read a row's `ref` from the current model and pass it to `useStudioActions()` or `useStudioCell()`. A stored reference becomes stale after a reload or save and edits using it are rejected. Operations report success with `{ ok: true }` or refusal with `{ ok: false, reason }`.

`useStudioRowForm()` and `useStudioNewRecord()` expose their fields, drafts, and validation. `useStudioCell(ref, column)` exposes display and editing values, changes, and live validation for custom cell editors. Call its `setInputValidity(false)` while an input cannot be parsed and `setInputValidity(true)` once it can. The hook removes its registration when the editor unmounts or changes target. `useStudioTheme()` reads, sets, or cycles the Provider's theme.

The stylesheet scopes the base rules and utilities to `.lines-db-studio`. Theme colors can be overridden on that element with variables such as `--background`, `--foreground`, `--primary`, and `--border`. The Provider applies `data-theme` for explicit light or dark choices and sets its own `color-scheme`. Dialogs and tooltips render inside the Provider.

Use `data-studio-part` to distinguish styling targets. The grid and view switch expose `data-view`. The sidebar and row-form toggles expose `data-state="open"` or `data-state="closed"`. These are the parts, so a host never has to select by the classes inside Studio, which change between versions:

| `data-studio-part`                                                                                                                | Element                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default-layout`, `sidebar`, `table-list`                                                                                         | The default layout, the sidebar, and its list of tables                                                                                                                           |
| `table-title`, `row-count`                                                                                                        | The name of the table and its count of rows                                                                                                                                       |
| `column-name`, `column-type`                                                                                                      | The name and the type of a column in the header of the grid                                                                                                                       |
| `data-grid`                                                                                                                       | The grid                                                                                                                                                                          |
| `row-form`                                                                                                                        | The form of the selected row                                                                                                                                                      |
| `field-name`, `field-type`, `field-reference`                                                                                     | The name and the type of a field in the form, and the link to the row it refers to                                                                                                |
| `badge`                                                                                                                           | Every small label except the count of rows, which is `row-count`. `data-kind` says which: `default`, `not-in-schema`, `file-only`, `made-by-schema`, `field-type`, `in`, or `out` |
| `row-filter`, `row-filter-input`, `table-search`, `table-search-input`, `view-switch`                                             | The row filter, the search of the table list, their inputs, and the switch between Input, Output, and Both                                                                        |
| `schema-button`, `reload-button`, `add-row-button`, `delete-selected-button`, `row-form-toggle`, `sidebar-toggle`, `theme-toggle` | The buttons                                                                                                                                                                       |
| `save-bar`, `save-button`, `discard-button`                                                                                       | The bar of unsaved changes and its buttons                                                                                                                                        |
| `schema-panel`, `schema-dialog`, `new-record-form`, `new-record-dialog`, `dialog-backdrop`, `notifications`                       | The schema and the new record, in a panel or a dialog, the backdrop, and the notices                                                                                              |

The sizes of text are variables on `.lines-db-studio`. Set them on that element to change them, with a rule such as `.lines-db-studio { --studio-text-meta: 0.75rem }` or with the `className` or `style` of `StudioProvider`. A value set on an element around it does not apply, because Studio declares its own on `.lines-db-studio`:

| Variable              | Default     | What it sizes                                                                                       |
| --------------------- | ----------- | --------------------------------------------------------------------------------------------------- |
| `--studio-text-meta`  | `0.6875rem` | Small labels: the type of a column or field, badges, the link to a referenced row, paths, and notes |
| `--studio-text-body`  | `0.875rem`  | Running text: the grid, the table list, notices, and empty states (it is Tailwind's `--text-sm`)    |
| `--studio-text-title` | `0.875rem`  | The titles of the sidebar, the table, the form, and a dialog                                        |

Field names and the text of fields use a fixed `0.75rem` that no variable changes.

```css
.lines-db-studio {
  --studio-text-meta: 0.75rem;
}

/* Tell a type from its name by the case and the color, not the size alone */
.lines-db-studio [data-studio-part='column-type'] {
  text-transform: none;
  color: var(--foreground);
}
```

### Migrate from Studio 0.16

1. Replace `<Studio client={client} />` with `<StudioProvider client={client}><StudioDefaultLayout /></StudioProvider>` or compose the parts as shown above. Move `navigation` to the Provider.
2. Replace `StudioProps` with `StudioProviderProps` in wrappers. Supply the layout as the Provider's children.
3. Replace `renderTitle` with a component that reads `table` and `rowCounts` from `useStudioState()`. Place controls previously passed through `headerEnd` in your JSX. To replace `hide.themeToggle`, omit `StudioThemeToggle` from your layout or add a custom control that calls `useStudioTheme()`.
4. Update snapshots, position-dependent tests, and CSS selectors for the split heading and toolbar, the new action order, and the save and theme controls below the grid. The CLI uses the same layout.
5. Add host styles for elements outside Studio that previously relied on the Studio stylesheet. Style Studio with part props, the documented attributes, and CSS variables.

With the matching version of lines-db, Studio loads TypeScript schemas and imports within the same package automatically, including when you start Studio from code. Node loads imports from other packages.
