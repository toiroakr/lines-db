---
'lines-db': patch
'@lines-db/studio': patch
---

Load TypeScript schemas and their local dependencies in the schema loader, including enums and constructor parameter properties. The CLI and Studio no longer need to register a separate TypeScript loader.
