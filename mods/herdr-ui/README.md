# Herdr UI gallery

Install the standalone native gallery with `node bin/herdr-ui.mjs install` from
the repository root. It validates all sections and opens on Herdr's right side.
Herdr Workbench is optional. See the repository README for the npm release path.

Search components, choose an example, copy its code or add command, and use
**Expand gallery** for a larger view. All data is illustrative. Sections cover
Buttons & Layout, Forms & Overlays, Tables & Charts, Advanced Widgets, Flows &
Artifacts, and Quick Start. Narrow views automatically use a category picker.

Reopen through **Herdr UI: Open Gallery** in the command palette or run
`node bin/herdr-ui.mjs open`. `update` without a mod name updates the gallery;
`remove` restores recorded files/layouts. Receipts and backups stay in the
selected Herdr home's `.herdr-ui/` directory.

For component development, `init my-mod` and `add my-mod <tier>` copy only the
needed UI modules and icons into that mod. Import from its local `./ui/index.js`.
Use `UIHost` to retain controllers and dispose them when the view closes.
