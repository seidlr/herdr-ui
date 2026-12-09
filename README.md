# Herdr UI (`herdr-ui`)

A standalone, shadcn-style **native GPUI component library** and zero-dependency component installer for [Herdr](https://herdr.dev) Desktop mods.

- **Pure native GPUI (`gpui-kit` + `gpui-base` + `herdr`)** — zero HTML/CSS/React/webviews, zero runtime npm dependencies, zero `setTimeout` timers.
- **Sandbox-safe copy & sync CLI** — Herdr sandboxes every mod inside `~/.config/herdr-app/mods/<name>/` (no cross-mod `../` ES imports). `bin/herdr-ui.mjs` copies only the modules and SVG icons your mod needs into `mods/<your-mod>/ui/`, stamps asset paths, tracks SHA-256 hashes in `manifest.json`, and updates cleanly without clobbering local edits.
- **Light & dark `theme()` native** — every surface, border, text tone, chart series, and status pill resolves through `theme()` tokens automatically.
- **Multi-instance & agent ready** — every stateful controller accepts an explicit `id`, supports multiple instances per mod, cleans up in one line via `UIHost`, and offers opt-in `scopeUI` snapshots under `workbench.ui.<scope>`.

> **[Screenshot Placeholder]**
> _Showcase preview of `mods/herdr-ui` running natively in Herdr Desktop (light & dark themes across Core, Forms, DataTable, TimeSeriesChart, Sparklines, Tabs, Command Palette, and Toasts)._
> _Open locally in Herdr via Command Palette → **Herdr UI: Component Library** (`mod.open {"name":"herdr-ui"}`)._

---

## Quickstart

### Option 1: Install Components into Your Mod via CLI (Recommended)

Run via `npx` or directly from a cloned checkout of this repository:

```bash
# List available registry components and presets
npx herdr-ui list
# (or from a local clone)
node bin/herdr-ui.mjs list

# 1. Initialize foundation (config.js, lifecycle.js, ui-state-model.js, core.js, base icons, index.js)
node bin/herdr-ui.mjs init my-mod

# 2. Add only the component tiers your mod needs (dependency closure resolved automatically)
node bin/herdr-ui.mjs add my-mod forms table chart tabs toasts

# 3. Validate the consumer mod with Herdr
herdr-app check ~/.config/herdr-app/mods/my-mod
```

> Use `--home <dir>` or set `$HERDR_APP_HOME` to target a non-default Herdr configuration directory (defaults to `~/.config/herdr-app`).

### Option 2: Install the Interactive Showcase & Companion Toast Mods

Clone this repository and copy (or symlink) the installable mods into `~/.config/herdr-app/mods/`:

```bash
git clone <repo-url> herdr-ui
cp -R herdr-ui/mods/herdr-ui ~/.config/herdr-app/mods/herdr-ui
cp -R herdr-ui/mods/herdr-ui-toast ~/.config/herdr-app/mods/herdr-ui-toast

# Verify both mods load cleanly under Herdr
herdr-app check ~/.config/herdr-app/mods/herdr-ui
herdr-app check ~/.config/herdr-app/mods/herdr-ui-toast
```

Then open **Herdr UI: Component Library** from Herdr's Command Palette.

### Minimal Consumer Mod Example

Import exclusively from your mod's generated `./ui/index.js` barrel, register controllers with `UIHost`, and dispose once in `close()`:

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, Card, Badge, DataTableController } from "./ui/index.js";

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

## Install the Agent Skill

Teach any coding agent (Claude Code, Codex, Antigravity, Cursor, OpenCode, Gemini) how to build Herdr native GPUI mods with `herdr-ui` using the bundled [`skills/herdr-ui/SKILL.md`](skills/herdr-ui/SKILL.md):

```bash
# Universal Agent Skills CLI
npx skills add seidlr/herdr-ui

# Or use herdr-ui's zero-dependency built-in installer
npx herdr-ui skill install
npx herdr-ui skill install --agent all --scope global
npx herdr-ui skill install --agent claude --scope project
```

Supported `--agent` targets: `agents` (default, `~/.agents/skills/herdr-ui`), `claude`, `codex`, `cursor`, `gemini`, or `all`. Supported `--scope` values: `global` (default) or `project`. You can also run `npx herdr-ui skill print` or `npx herdr-ui skill path`.

---

## CLI Reference (`bin/herdr-ui.mjs`)

| Command | Description |
| --- | --- |
| `herdr-ui list` | List registry components (`core`, `forms`, `sparkline`, `toasts`, `table`, `chart`, `tabs`, `command-palette`) and the `all` preset. |
| `herdr-ui init <mod-name> [--home <dir>] [--force]` | Scaffold `mods/<mod-name>/ui/` with stamped `config.js` (`iconPrefix: "mods/<mod-name>/ui/icons"`), `lifecycle.js`, `ui-state-model.js`, `core.js`, base SVG icons, `manifest.json`, and `index.js`. |
| `herdr-ui add <mod-name> <component...> [--home <dir>] [--force]` | Resolve dependencies, copy files + icons (preserving locally modified files unless `--force`), update `manifest.json`, and regenerate `ui/index.js`. |
| `herdr-ui diff <mod-name> [--home <dir>]` | Compare installed file SHA-256 digests against `manifest.json` and the registry (`clean`, `modified`, `outdated`, `modified+outdated`, `missing`). |
| `herdr-ui update <mod-name> [--home <dir>] [--force]` | Update clean outdated files from the registry while keeping local edits intact (unless `--force`). |
| `herdr-ui skill install [--agent agents\|claude\|codex\|cursor\|gemini\|all] [--scope global\|project] [--dir <path>] [--force] [--dry-run]` | Install the bundled `herdr-ui` agent skill (`skills/herdr-ui/SKILL.md`) into standard coding-agent skill directories without overwriting existing installs unless `--force` is passed. |
| `herdr-ui skill print` / `herdr-ui skill path` | Print `skills/herdr-ui/SKILL.md` to stdout or print its resolved file path. |

Common flags: `--home <dir>`, `--registry <dir>`, `--force` / `-f`, `--json`, `--help` / `-h`.

---

## Component Catalog (`mods/herdr-ui/ui/index.js`)

All symbols below are re-exported from `mods/herdr-ui/ui/index.js` (and selectively generated into a consumer mod's local `ui/index.js` based on installed tiers).

### Config & Lifecycle (`config.js`, `lifecycle.js`)
- **Configuration:** `configureUI`, `uiConfig`, `iconPath`
- **Lifecycle & State:** `UIHost` (`track`, `use`, `dispose`, `close`), `scopeUI` (opt-in publisher to `workbench.ui.<scope>`)

### Core Primitives (`core.js`)
- **Typography & Icons:** `text`, `Icon`, `Spinner`
- **Actions:** `Button` (`primary` | `secondary` | `outline` | `ghost` | `danger`; `sm` | `md` | `lg`; `loading`, `disabled`, `selected`, `icon`, `iconRight`), `IconButton`, `CopyButton`
- **Status & Feedback:** `Badge` (aliases: `Tag`, `StatusPill`), `Alert`, `EmptyState`, `Skeleton`, `ProgressBar`
- **Layout & Data Display:** `Card`, `Section`, `Divider`, `StatCard`, `KeyValue`, `CodeBlock`, `Kbd`, `Breadcrumb`, `Steps`

### Forms & Overlays (`forms.js`)
- **Controls:** `FormField`, `StyledInput`, `StyledTextarea`, `StyledCheckbox`, `StyledSwitch`, `StyledRadioGroup`, `SegmentedControl`
- **Stateful Controllers:** `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`
- **Overlays:** `openConfirmDialog`, `openDrawer`
- **Pure Form Helpers:** `filterOptions`, `nextEnabledIndex`, `firstEnabledIndex`, `lastEnabledIndex`, `validateField`

### Data, Charts & Navigation (`composites.js`, `sparkline.js`, `model.js`)
- **Controllers & `View` Wrappers:**
  - `DataTableController` / `DataTable` — search, status filter pills, sortable & drag/keyboard-resizable columns, pagination, selection, expandable details, inline sparklines
  - `TimeSeriesController` / `TimeSeriesChart` — line/area modes, auto-domain, range toggles, hover & keyboard inspection, drag-to-zoom brushing
  - `TabStripController` / `TabStrip` — pill & underline variants with roving keyboard focus
  - `CommandPaletteController` / `CommandPalette` — grouped searchable command menu backed by lazy `Popover`
  - `SparklineController` / `Sparkline` — 10 micro-chart types (`line`, `area`, `column`, `bar`, `winLoss`, `stackedColumn`, `bullet`, `pie`, `donut`, `boxPlot`) with hover/keyboard inspection and pinning
- **Pure Data & Geometry Helpers (`model.js`):** `clamp`, `filterSort`, `paginate`, `columnWidth`, `formatDuration`, `timeWindow`, `nearestIndex`, `nearestPoint`, `seriesSegments`, `computeDomain`, `brushWindow`, `formatTime`, `sparklineGeometry`, `matchingCommands`

### Notifications (`toasts.js`)
- `ToastCenter` (`show`, `replace`, `dismiss`, `clear`, `close`, `ToastCenter.workbench`)
- `createToastTransport` (backwards-compatible alias: `createWorkbenchToastTransport`)

### Bundled Icons (`ui/icons/` — 27 Lucide-style SVGs)
`activity`, `alert`, `archive`, `bookmark`, `branch`, `check`, `chevron-down`, `chevron-right`, `circle`, `clock`, `close`, `down`, `edit`, `filter`, `grip`, `heart`, `inspect`, `layers`, `left`, `message`, `more`, `plus`, `right`, `search`, `settings`, `spinner`, `undo`.

---

## Companion Toast Mod (`mods/herdr-ui-toast/`)

`mods/herdr-ui-toast/` is an optional, self-contained native GPUI notification renderer for `herdr-ui` mods:

- Semantic styling for `info` (`ansi4`), `success` (`ansi2`), `warning` (`ansi3`), and `error` (`ansi1`) with level labels and bundled Lucide-style status SVGs (`info.svg`, `success.svg`, `warning.svg`, `error.svg`, `close.svg`).
- Works with both timed `herdr.notify()` toasts and persistent (`timeout: null`) overlays via `createToastTransport()` / `ToastCenter.workbench("my-mod")`, which defaults to `mod: "herdr-ui-toast"`.
- Supports Escape dismissal, explicit close button, optional clickable `action` (`herdr.run`), custom icons, and `alert`/`status` accessibility roles without modifying Herdr's shipped toast mod.

Install by copying `mods/herdr-ui-toast/` to `~/.config/herdr-app/mods/herdr-ui-toast/` (or `$HERDR_APP_HOME/mods/herdr-ui-toast/`).

---

## Development & Verification

```bash
# Run all pure-JS unit and CLI tests (Node built-in test runner, zero deps)
npm test

# Validate both native GPUI mods with Herdr
herdr-app check ./mods/herdr-ui
herdr-app check ./mods/herdr-ui-toast
```

---

## Documentation

- **[skills/herdr-ui/SKILL.md](skills/herdr-ui/SKILL.md)** — Standalone Agent Skill guide for coding agents building Herdr GPUI mods
- **[RECIPE.md](RECIPE.md)** — Copy-paste recipes for every component tier
- **[ROADMAP.md](ROADMAP.md)** — Small Council component, visualization & infrastructure roadmap (P0–P2)
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Herdr mod sandbox rules, `theme()` contract, responsive 340–900 px rules, `scopeUI`, and Agent Widget API protocol
- **[docs/SCHEMA.md](docs/SCHEMA.md)** — Phase 2 P0 Declarative Interactive Artifact / Dashboard JSON schema specification

---

## License

MIT — see [LICENSE](LICENSE).
