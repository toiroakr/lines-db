---
'@lines-db/studio': minor
---

Compose an embedded Studio from `StudioProvider`, `StudioDefaultLayout`, or individual parts and hooks. The CLI and default layout place the heading above the row controls and move save, discard, and theme controls below the grid. The embedded stylesheet scopes resets and utility styles to Studio.

To migrate:

- Replace `<Studio client={client} />` with `<StudioProvider client={client}><StudioDefaultLayout /></StudioProvider>`, or place individual parts inside the Provider. Move `navigation` to the Provider and use `StudioProviderProps` in wrappers.
- Replace `renderTitle` with a component that reads `table` and `rowCounts` from `useStudioState()`. Place former `headerEnd` controls directly in the layout. For the former `hide.themeToggle` behavior, omit `StudioThemeToggle` from a custom layout or control the theme through `useStudioTheme()`.
- Update snapshots, position-dependent tests, and selectors to match the new default layout and action order. Style elements outside Studio with the host stylesheet. Use part props, documented attributes, and CSS variables to style Studio.
