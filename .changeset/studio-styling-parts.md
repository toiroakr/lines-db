---
'@lines-db/studio': minor
---

Let a host restyle more of an embedded Studio without selecting the classes inside it. The name and the type of a column in the grid header (`column-name`, `column-type`), the name, the type and the reference link of a field in the row form (`field-name`, `field-type`, `field-reference`), and every badge (`badge`, with `data-kind` telling `default`, `not-in-schema`, `file-only`, `made-by-schema`, `field-type`, `in` and `out` apart) now carry `data-studio-part`. The sizes of small labels, running text and titles are the variables `--studio-text-meta`, `--studio-text-body` and `--studio-text-title`, set on `.lines-db-studio` itself or through the `className` or `style` of `StudioProvider`.

The labels that were 10px or 11px are now `0.6875rem` by default (`--studio-text-meta`), which is 11px unless the page changes the root font size. The README lists the parts and the variables.
