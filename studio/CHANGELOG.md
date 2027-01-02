# @lines-db/studio

## 0.19.0

### Minor Changes

- 280835d: Load TypeScript schemas and their local dependencies in the schema loader, including enums and constructor parameter properties. The CLI and Studio no longer need to register a separate TypeScript loader.
  
  Breaking change: CommonJS TypeScript schemas and local `.cts` dependencies are no longer supported. Rename `<table>.schema.cts` to `<table>.schema.ts` or `<table>.schema.mts`, replace `require()` with ESM imports and use `export default` or `export const schema` instead of `module.exports`. Update local import paths too.

### Patch Changes

- Updated dependencies [280835d]
- Updated dependencies [a857461]
- Updated dependencies [fa4fbc8]
- Updated dependencies [55390b5]
- Updated dependencies [14ffb99]
- Updated dependencies [ecf71e1]
- Updated dependencies [dee41f7]
- Updated dependencies [7be9ede]
  - lines-db@0.20.0

## 0.18.0

### Minor Changes

- d7e519e: Let a host restyle more of an embedded Studio without selecting the classes inside it. The name and the type of a column in the grid header (`column-name`, `column-type`), the name, the type and the reference link of a field in the row form (`field-name`, `field-type`, `field-reference`), and every badge (`badge`, with `data-kind` telling `default`, `not-in-schema`, `file-only`, `made-by-schema`, `field-type`, `in` and `out` apart) now carry `data-studio-part`. The sizes of small labels, running text and titles are the variables `--studio-text-meta`, `--studio-text-body` and `--studio-text-title`, set on `.lines-db-studio` itself or through the `className` or `style` of `StudioProvider`.
  
  The labels that were 10px or 11px are now `0.6875rem` by default (`--studio-text-meta`), which is 11px unless the page changes the root font size. The README lists the parts and the variables.

### Patch Changes

- Updated dependencies [d387568]
  - lines-db@0.19.7

## 0.17.0

### Minor Changes

- e387def: Compose an embedded Studio from `StudioProvider`, `StudioDefaultLayout`, or individual parts and hooks. The CLI and default layout place the heading above the row controls and move save, discard, and theme controls below the grid. The embedded stylesheet scopes resets and utility styles to Studio.
  
  To migrate:
  
  - Replace `<Studio client={client} />` with `<StudioProvider client={client}><StudioDefaultLayout /></StudioProvider>`, or place individual parts inside the Provider. Move `navigation` to the Provider and use `StudioProviderProps` in wrappers.
  - Replace `renderTitle` with a component that reads `table` and `rowCounts` from `useStudioState()`. Place former `headerEnd` controls directly in the layout. For the former `hide.themeToggle` behavior, omit `StudioThemeToggle` from a custom layout or control the theme through `useStudioTheme()`.
  - Update snapshots, position-dependent tests, and selectors to match the new default layout and action order. Style elements outside Studio with the host stylesheet. Use part props, documented attributes, and CSS variables to style Studio.

## 0.16.10

### Patch Changes

- 972c7eb: Add `@lines-db/studio/client`, a typed client for the studio's API, and `@lines-db/studio/ui`, the studio page as a React component. A host can put the studio in its own page, replace the title of the header, add controls to it, hide the theme button, and set the colors with CSS variables.
- Updated dependencies [6197de4]
  - lines-db@0.19.5

## 0.16.9

### Patch Changes

- c9f3c43: fix(studio): update Zygiella to v0.1.5 to preserve Node.js 22.18.0 support
- Updated dependencies [feb9ed0]
- Updated dependencies [d69d352]
- Updated dependencies [7c9767d]
- Updated dependencies [1e6bca5]
  - lines-db@0.19.4

## 0.16.8

### Patch Changes

- 2e3c0ef: Add `createStudioHandler`, which resolves to `{ token, fetch(request), close() }`. Its `fetch` is a Web-standard `(request: Request) => Promise<Response>` handler, so the studio can be served from a server of your own and framed by a page of the same origin. `startStudioServer` is now a thin `node:http` wrapper around it and behaves as before.
  
  The page asks for the API with addresses relative to its own, so it works below any path, as long as it is opened with a trailing slash. `frameAncestors: 'self'` lets a page of the same origin frame the studio (`'none'` by default), and `requestHeaders` has the page send the given headers with every API request except the event stream, which an `EventSource` cannot give headers, for a host that checks them before passing a request on. The values are written into the page, so they are not secrets from whoever can load it. A write is rejected when its `Origin` is present and not the origin of the request URL.

## 0.16.7

### Patch Changes

- 1a510a8: An inserted row's field the validation schema transforms is now written to the JSONL file as it was given, not as the schema made it. With a schema that turns the `code` `"1"` into `"ORD-1"` (a TailorDB `create` hook does this), `insert('orders', { id: 3, code: '1' })` used to write `"ORD-1"`, and the next load of the file turned it into `"ORD-ORD-1"`. It now writes `"1"`, as `update` already did, so the file holds the side a seed file holds and the schema applies its transformation once, on load. This applies to `insert` and `batchInsert` when `writeFilledValues` is `'primaryKey'` (the studio's default), except for fields named in `writeBackFields` and foreign-key columns a `CASCADE` or `SET NULL` action can change, and values a line cannot hold, such as a bigint, which are still written as the database has them; with `'all'` every value the schema gives is still written.
  
  `findWithDefaults()` now also returns `input` for each row: the row as its line holds it, the values before the schema transformed them, without the fields the schema filled in. The studio's rows response carries it as `inputs`, and the studio can show each value as its input, its output (read-only), or both, the input marked `in` above the output marked `out`; the input is what a cell and the form edit.
  
  Updating one field of a row no longer rewrites the other fields of its line with the values the schema made of them: with the line `{"id":1,"code":"a","note":"n"}`, changing only `note` used to write `"code":"ORD-a"`, which the schema turned into `"ORD-ORD-a"` on the next load. With `writeFilledValues: 'primaryKey'`, a field the line holds and nothing set now keeps the line's value; `'all'` still writes the value the schema gives.
  
  A write-back finds the line of a row again by the primary key the schema makes of it, so a table whose schema transforms its primary key keeps the keys its lines hold, and a table without a primary key, and a row whose primary key was changed, find it by the position its line had when the file was read, kept up to date as rows are added and removed. The studio edits a column whose lines hold another type than the schema makes in its Input view, and every new row, as text when the lines hold strings and as JSON otherwise. A rowid change made by an ON UPDATE CASCADE, or by raw SQL, carries the row's recorded position with it, and a row with a recorded position keeps its line even when its key moves onto another row's old key.
  
  A line's fields that the schema does not know, and the fields a migration `transform` set, now stay with their own row when a table's integer primary keys are not in order in the file: with the lines `{"id":3,"extra":"x3"}` and `{"id":1,"extra":"x1"}`, updating row 1 used to swap the two `extra` values.
  
  A row whose key changes while a write-back of its table is in progress keeps its line, and the log of rowid changes works with the SQLite that Bun ships, which refuses a qualified table name in a trigger.
  
  `update` now stores what the validation schema makes of each value it is given, as `insert` does: updating `code` to `"b"` used to leave `"b"` in the database, so the studio's Output view and `find()` showed `"b"` instead of `"ORD-b"` until the file was loaded again. The line still holds `"b"`.
- Updated dependencies [1a510a8]
  - lines-db@0.19.2

## 0.16.6

### Patch Changes

- 4bfd4b7: Read the files a schema file imports anew when one of them changed, so an edit to a project file the schema imports, such as a table definition, is validated against instead of the version first loaded. Once the first read has recorded the imports, a file is evaluated again only when it or a file it imports changed, except after a read that failed, so reading the tables again many times does not grow memory with the number of files. A package from `node_modules`, and a file of another package, such as one linked from a workspace, stay one module. A runtime without synchronous module hooks still reads only the schema file itself again, and CommonJS schemas (`.schema.cts`) keep their first evaluation, as before.
  
  `hasExternalChanges()` and `findExternalChanges()` now report an edit to, or the removal of, a project file the schemas imported, so the studio reloads when only a table definition changed. `listSchemaDependencies()` lists the project files a database's schemas imported. With synchronous module hooks, a relative import of a file that was not there when the tables were read is tracked too, so creating the file is reported as a change. Calling `initialize()` again in the same process before an earlier call has finished can leave `hasExternalChanges()` reporting no change for a file edited while the earlier call was reading; the studio reads the tables one reload at a time and is not affected. The studio watches the imported files too, so an open page is told as soon as one of them is edited or created, even when it is outside the watched directories; a file that is not there yet is watched through the directory that would hold it, or the nearest one that exists.
- Updated dependencies [4bfd4b7]
  - lines-db@0.19.1

## 0.16.5

### Patch Changes

- 3833022: Watch the data and schema directories with `zygiella` instead of `fs.watch` for live reload. The Node.js requirement of Studio is now 22.18.0 or later, the same as `lines-db`, which Studio already depends on as a peer.

## 0.16.4

### Patch Changes

- aa9725e: `lines-db studio` now lists a table whose JSONL file has no rows, and a table with a primary key can have its first row added in the studio. The studio reads the columns of such a table from the types of its schema file, so the table is listed when the schema declares its input type through `~standard.types` (zod and valibot do; a hand-written Standard Schema has to declare `types`). Without types, the table stays out of the list as before. `DatabaseConfig` has a new `schemaOfEmptyTable` option to give the columns of a table with no rows. `lines-db validate` no longer says a table has "validation errors" when it only skips the foreign keys that point at an empty table; it says the table has no rows to read its columns from.
- Updated dependencies [8deddc8]
- Updated dependencies [aa9725e]
- Updated dependencies [376a141]
- Updated dependencies [8deddc8]
- Updated dependencies [8deddc8]
  - lines-db@0.19.0

## 0.16.3

### Patch Changes

- 7943f11: Update the bundled Studio UI to matching React and React DOM 19.3.1 versions.

## 0.16.2

### Patch Changes

- Updated dependencies [8f9912e]
  - lines-db@0.18.0

## 0.16.1

### Patch Changes

- Updated dependencies [d711b36]
  - lines-db@0.17.0

## 0.16.0

### Minor Changes

- 19259c2: Move the Studio server and browser assets into @lines-db/studio. Install the new package to continue using lines-db studio. Other CLI commands and the database library no longer ship Studio.
  
  Rename the core package from @toiroakr/lines-db to lines-db. Update imports and installation commands to use lines-db.
  
  Update CLI imports, generated types, editor integration, and documentation for the new package names. Publish both packages from the release workflow.
  
  Use the current TypeScript 7.1 synchronous API for Studio schema inspection and verify declared columns with TypeScript 5 and 7.1 in CI.

### Patch Changes

- Updated dependencies [19259c2]
  - lines-db@0.16.0
