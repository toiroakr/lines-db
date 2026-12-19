---
'lines-db': minor
'@lines-db/studio': minor
---

Load TypeScript schemas and their local dependencies in the schema loader, including enums and constructor parameter properties. The CLI and Studio no longer need to register a separate TypeScript loader.

Breaking change: CommonJS TypeScript schemas and local `.cts` dependencies are no longer supported. Rename `<table>.schema.cts` to `<table>.schema.ts` or `<table>.schema.mts`, replace `require()` with ESM imports and use `export default` or `export const schema` instead of `module.exports`. Update local import paths too.
