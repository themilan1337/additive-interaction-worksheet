# Third-party code

Component source copied into `src/components/`. Packages installed from npm (including the Inter, Plus Jakarta Sans and
IBM Plex Mono fonts, KaTeX and Hugeicons) carry their own licences in `node_modules/`.

| Component | Source | Licence | File | Changes |
|---|---|---|---|---|
| Copy Button (Evil Buttons) | https://www.evilbuttons.com/docs/copy-button, https://github.com/radiumcoders/Evil-Buttons | Apache License 2.0 (`licenses/evil-buttons-LICENSE.txt`) | `evil-buttons/copy-button.tsx` | theme colours, tonal fill and focus outline, Hugeicons |
| Fluid Tabs (Sona UI) | https://www.sonaui.com/docs/fluid-tabs, https://github.com/Dinil-Thilakarathne/sona-ui | MIT, Copyright (c) 2026 Dinil Thilakarathne (`licenses/sona-ui-LICENSE.txt`) | `sona/fluid-tabs.tsx` | ported to Radix, theme colours, focus outline |
| shadcn/ui: popover, table, tooltip | https://ui.shadcn.com | MIT, Copyright (c) 2023 shadcn (`licenses/shadcn-ui-LICENSE.md`) | `ui/` | theme colours; the table's scroll area is focusable |
