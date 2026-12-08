# @lines-db/studio

[日本語](./README.ja.md)

Studio is a browser editor for [lines-db](https://github.com/toiroakr/lines-db). It runs a local server, reads JSONL tables, and validates edits against their schemas before saving.

## Start Studio

Requires Node.js 22.18.0 or later. Install both packages in the project.

```bash
npm install -D lines-db @lines-db/studio
npx lines-db studio ./data --open
```

The default URL is `http://127.0.0.1:4848`. Use `--port` to change the port, or `--port 0` to pick a free one. `--open` opens the browser. Press Ctrl+C to stop the server.

A table needs a primary key with a value on every row to be editable. Studio uses the `id` column or the schema's `primaryKey` definition. Tables without a primary key are read-only.

## Edit and save

Select a table to see its rows and columns. The row form beside the grid edits all fields of a record. Open it from the button on the right of the header, and drag its edge to resize it. While the form is open, click a row to select it or double-click a cell to edit it. When the form is hidden, double-click a row to open it. Foreign key fields link to the referenced row.

Use **Add record** to create a row, or select rows to delete them. The dialog includes the primary key and checks the whole row as you enter values. Empty fields are omitted so the schema can fill them in.

Edits, additions, and deletions remain pending until **Save N changes** writes them in one transaction. **Discard** removes the pending changes. If validation fails, Studio shows the errors and keeps the edits for correction. A normal save rewrites the table's JSONL file, so formatting on unchanged lines can also change.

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

The **Code** tab shows the schema file as stored on disk, with syntax highlighting. Tables with invalid rows show only the code. The header also lets you choose system, light, or dark colors.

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

## Show the studio in your own React page

The page the handler serves is made of two parts you can use apart: a typed client for its API, and the page itself as a React component. Use the component to put the studio inside a page of your own and change what you need of it, or the client alone to build a page of your own.

```tsx
import { adoptPage, createStudioClient } from '@lines-db/studio/client';
import { Studio } from '@lines-db/studio/ui';
import '@lines-db/studio/ui/style.css';

// Serve your page with `<meta name="studio-token" content={studio.token}>` in its head, and read it back here
const { token, headers } = adoptPage();
const client = createStudioClient({ token, headers, baseUrl: '/seed/' });

// `MyTitle` and `DatasetSelect` are components of your own
export function SeedStudio() {
  return (
    <Studio
      client={client}
      renderTitle={(table) => <MyTitle name={table?.name} rows={table?.shown} />}
      headerEnd={<DatasetSelect />}
      hide={{ themeToggle: true }}
    />
  );
}
```

- `baseUrl` is where the handler is mounted (`/seed` and `/seed/` are the same). It defaults to the address the page was served from.
- Create the client once and pass the same one on every render. A different client resets the studio: unsaved edits are dropped and the tables are loaded again.
- The studio keeps the table and the schema it shows to itself, so the address bar and history of your page are left alone. Pass `navigation` to keep them elsewhere, the same one on every render (a different one resets the studio, as a different client does): `hashNavigation` (from `@lines-db/studio/ui`) uses the `#table` of the address, as the page the handler serves does.
- `renderTitle` replaces the table name and row count at the start of the header. It is told the open table's `name`, `rowCount` and how many rows are `shown`, or nothing when there are no tables.
- `headerEnd` is shown after the studio's own controls at the end of the header. `hide.themeToggle` removes the theme button, for a host that decides the theme.
- Colors are CSS variables (`--background`, `--foreground`, `--card`, `--primary`, `--border` and the like, the names the Tailor Platform's AppShell uses; the full list is in `studio-ui/src/studio.css`). The defaults sit under `:where(.lines-db-studio)`, so any rule of yours beats them whatever the order. The studio puts itself in a `.lines-db-studio` element and marks only that: the theme button sets `data-theme` on it and remembers the choice in `localStorage` under its own key, and `color-scheme` is set on it, not on `<html>`. A `dark` or `light` class on `<html>` or on any ancestor of the studio, or `data-theme="dark"` or `"light"`, picks the colors until the button is used; with none, the studio follows the system. Dialogs and tooltips are put inside that element too.
- The style sheet holds Tailwind's base styles and the studio's utilities, and leaves `html`, `body` and the page size to you. The base styles are not limited to the studio: they also reset the elements of your page that you do not style yourself (headings become 16px with normal weight, buttons lose their background and border), so give those the styles you want. Give the component a parent with a height.
- `react` and `react-dom` are peer dependencies of `@lines-db/studio/ui`, and the component uses the `@lines-db/studio/client` your page has.
- `createStudioClient` has `tables`, `schema`, `rows`, `save`, `check` and `onChange`, with the response types exported next to it. It reads the token again on every request when given a function, and sends `headers` with each one. `onChange` is the exception: an event source cannot send headers, so it carries the token in the address, read once when it opens, and the browser reconnects with that same one.

TypeScript schema files require a loader such as `amaro/transform`. The lines-db CLI registers it automatically. When starting from code, register a loader before loading the schemas.
