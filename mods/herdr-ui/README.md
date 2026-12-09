# Herdr UI (`herdr-ui`)

A standalone, DaisyUI/shadcn-style native GPUI component library and zero-dependency component installer for [Herdr](https://herdr.dev) mods.

- **Native GPUI only** — zero HTML/CSS/webviews, zero `setTimeout` timers, semantic `theme()` tokens for both light and dark themes.
- **Self-contained copy/sync model** — Herdr sandboxes ES imports to each mod's own folder (no `../` cross-mod imports). Use `bin/herdr-ui.mjs` to copy only the components and icons your mod needs into `mods/<your-mod>/ui/`, with SHA-256 diffing and non-destructive updates.
- **Multi-instance safe** — parameterized controllers (`DataTableController`, `TimeSeriesController`, `TabStripController`, `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`, `CommandPaletteController`) prefix all GPUI IDs by `id` and scope `exposeUI` opt-in.
- **Single-line cleanup** — `UIHost` tracks retained handles and child controllers so `View.close()` is just `this.ui.dispose()`.

---

## 3-Step Adoption

```bash
# 1. Initialize foundation (config.js, lifecycle.js, core.js, icons, index.js)
npx herdr-ui init my-mod

# 2. Add only the components you need (dependency closure resolved automatically)
npx herdr-ui add my-mod forms table chart toasts

# 3. Validate your mod with Herdr
herdr-app check ~/.config/herdr-app/mods/my-mod
```

Then import from your mod's local barrel:

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, Card, Button, Badge, DataTableController } from "./ui/index.js";

export default class MyMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.table = this.ui.use(
      new DataTableController(),
      {
        id: "jobs",
        title: "Jobs",
        rows: [{ id: "1", name: "Build", status: "success", duration: 42 }],
        columns: [
          { key: "name", label: "Name", width: 160 },
          { key: "status", label: "Status", type: "status", width: 100 },
          { key: "duration", label: "Duration", type: "duration", width: 90 },
        ],
      },
      cx
    );
  }

  render(cx) {
    return v_flex()
      .size_full()
      .p(14)
      .gap(12)
      .child(
        Card("jobs-card", {
          title: "Recent jobs",
          extra: Badge("Live", { variant: "success", dot: true }),
        }).child(this.table.render(cx))
      );
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## CLI Reference (`bin/herdr-ui.mjs`)

| Command | Description |
| --- | --- |
| `herdr-ui list` | List available registry components and presets (`core`, `forms`, `sparkline`, `toasts`, `table`, `chart`, `tabs`, `command-palette`, `all`). |
| `herdr-ui init <mod-name> [--home <dir>]` | Scaffold `mods/<mod-name>/ui/` with stamped `config.js` (`iconPrefix: "mods/<mod-name>/ui/icons"`), `core.js`, `lifecycle.js`, `ui-state-model.js`, base icons, `manifest.json`, and `index.js`. |
| `herdr-ui add <mod-name> <component...> [--home <dir>] [--force]` | Resolve dependencies, copy files + icons (skipping locally edited files unless `--force`), update `manifest.json`, and regenerate `ui/index.js`. |
| `herdr-ui diff <mod-name> [--home <dir>]` | Compare installed SHA-256 hashes against `manifest.json` and the registry (`clean`, `modified`, `outdated`, `modified+outdated`, `missing`). |
| `herdr-ui update <mod-name> [--home <dir>] [--force]` | Update clean outdated files from the registry while preserving local edits (unless `--force`). |

---

## Component API Quick Reference

### Core (`ui/core.js`, `ui/config.js`, `ui/lifecycle.js`)
- **Config & Lifecycle:** `configureUI`, `uiConfig`, `iconPath`, `UIHost` (`track`, `use`, `dispose`), `scopeUI`
- **Actions & Display:** `text`, `Icon`, `Button` (`primary` | `secondary` | `outline` | `ghost` | `danger`; `sm` | `md` | `lg`; `loading`, `disabled`, `selected`, `icon`, `iconRight`), `IconButton`, `Badge` / `Tag` / `StatusPill` (`neutral` | `info` | `success` | `warning` | `error` | `working` | `blocked` | `done`; `dot`, `spinning`, `onRemove`)
- **Containers & Feedback:** `Card`, `Section`, `Divider`, `Alert`, `EmptyState`, `Spinner`, `Skeleton`, `ProgressBar`, `StatCard`, `KeyValue`, `CodeBlock`, `CopyButton`, `Kbd`, `Breadcrumb`, `Steps`

### Forms & Overlays (`ui/forms.js`)
- **Fields & Toggles:** `FormField`, `StyledInput`, `StyledTextarea`, `StyledCheckbox`, `StyledSwitch`, `StyledRadioGroup`, `SegmentedControl`
- **Controllers:** `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`
- **Overlays:** `openConfirmDialog`, `openDrawer`

### Data, Charts & Navigation (`ui/composites.js`, `ui/sparkline.js`, `ui/toasts.js`)
- **Controllers:** `TabStripController`, `DataTableController`, `TimeSeriesController`, `CommandPaletteController`, `SparklineController` (`Sparkline`)
- **Notifications:** `ToastCenter`, `createToastTransport` (alias: `createWorkbenchToastTransport`)

---

## Interactive Showcase Mod

Open the interactive showcase directly inside Herdr via the Command Palette:

- **Command Palette:** `Herdr UI: Component Library` (`mod.open {"name":"herdr-ui"}`)
- **Validate:** `herdr-app check ~/.config/herdr-app/mods/herdr-ui`
- **Run unit & CLI tests (from repo root):** `npm test`
