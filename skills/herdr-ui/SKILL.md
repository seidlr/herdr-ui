---
name: herdr-ui
description: Install and explore the Herdr UI native component gallery, or build Herdr GPUI mods with its component registry. Use for herdr-ui installation, gallery access, and adding its components to a mod.
---

# Herdr UI (`herdr-ui`)

Use `herdr-ui` to build native GPUI interfaces inside [Herdr](https://herdr.dev) desktop mods without writing low-level layout boilerplate from scratch.

## Installing or trying the gallery

When the user gives this repository and asks to install or try Herdr UI, run
`node bin/herdr-ui.mjs install` from the checkout. For a published npm release,
use `npx herdr-ui@latest install`. The package is not published yet; do not claim
an npm install works until a release exists. Do not substitute `init my-mod` or
`skill install`: those serve component development and agent discovery.

The installer validates every gallery section, preserves existing terminals and
sidebars, and opens a native right panel. No other mods are required.
`--home` / `HERDR_APP_HOME` selects the destination; `--app` selects an executable.
A repository link and an npm command should reach this same installer, rather
than prompting an agent to improvise file copies or layout changes.

Distinguish the output's `ready: true` live render acknowledgement from installed
files. If Herdr is closed, explain the reported next step: open Herdr and run
`herdr-ui open`. The palette entry **Herdr UI: Open Gallery** reveals the existing
panel. `update` without a mod name updates the gallery; `remove` restores the
recorded original files/layout. Local edits block conflicting updates/removal.
Use `--dry-run` to inspect a plan. Agent skills and consumer mods are separate
and are not removed with the gallery.

The gallery supports component search, copyable examples/add commands, compact
category navigation, and an expanded view. Its data is illustrative. Move to the
component workflow below when the user wants to build with a chosen component.

## Herdr Mod Sandbox Rules

Every Herdr mod runs in an embedded native GPUI runtime (`gpui-kit`, `gpui-base`, `herdr`). Follow these hard constraints at all times:

- **Native GPUI only**: Zero HTML, CSS, React, webviews, or browser DOM APIs. Zero Node.js built-ins inside mod code.
- **Zero runtime npm dependencies**: Every `herdr-ui` module is pure ESM JavaScript using only `gpui-kit`, `gpui-base`, `herdr`, and sibling `./` files.
- **Zero cross-mod `../` imports**: Herdr sandboxes ES module imports to each mod's own directory. Always copy components into `~/.config/herdr-app/mods/<your-mod>/ui/` (or `$HERDR_APP_HOME/mods/<your-mod>/ui/`) using the CLI and import exclusively from `./ui/index.js`.
- **Semantic `theme()` tokens only**: Never hardcode hex colors; use `theme()` tokens (`foreground`, `muted`, `background`, `surface`, `raised`, `popover`, `border`, `accent`, `ansi1`–`ansi6`, etc.) so both light and dark themes work automatically.
- **No browser timers**: `setTimeout` and `setInterval` do not exist inside mods. Use `cx.spawn(async cx => { await cx.sleep(ms); cx.notify(); })` for delayed UI updates.
- **Retained handles & lifecycle**: Create retained handles (`InputState.new`, `ScrollHandle.new`, `cx.focus_handle()`) only in `init()` or live event handlers—never in `render()`. Never store `cx` on `this`. Track all handles and child controllers via `UIHost` (`this.ui.track(...)` / `this.ui.use(...)`) and release everything in `close() { this.ui.dispose(); }`.
- **Multi-instance ID safety**: Always pass a unique `id` option to every controller (`DataTableController`, `TimeSeriesController`, `TabStripController`, `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`, `CommandPaletteController`, `SparklineController`). All internal GPUI element IDs are prefixed by `id`.
- **Lazy closed menus**: Never construct option lists while dropdowns, comboboxes, or command palettes are closed.
- **Opt-in state inspection**: Pass `{ expose: true }` to `scopeUI(scope, state, { expose: true })` (or to controllers) to publish plain JSON snapshots under `workbench.ui.<modName>.<scope>`. Never publish native handles or secrets. `scopeUI()` and `createToastTransport()` automatically guard `checking()` so `herdr-app check` stays side-effect free.

## CLI Workflow

Run via `npx herdr-ui` (or `node bin/herdr-ui.mjs` from a local clone). Targets `$HERDR_APP_HOME` or `~/.config/herdr-app` by default (override with `--home <dir>`).

```bash
# List available registry tiers and presets
npx herdr-ui list

# 1. Initialize ui/ inside a target mod (stamps iconPrefix: "mods/<mod>/ui/icons")
npx herdr-ui init my-mod

# 2. Add only the tiers you need (dependencies + SVG icons + ui/index.js updated automatically)
npx herdr-ui add my-mod data forms sparkline table chart tabs command-palette tree-grid gantt structured-form master-detail comparison charts flow artifact toasts

# Or install every component tier and all 27 icons in one command
npx herdr-ui add my-mod all

# 3. Inspect local modifications vs upstream registry
npx herdr-ui diff my-mod

# 4. Pull upstream fixes for clean files while preserving local edits (add --force to overwrite)
npx herdr-ui update my-mod
```

## Registry Tiers & Exports (`./ui/index.js`)

| Tier | Dependencies | Key Exports |
| --- | --- | --- |
| `core` | — | `configureUI`, `uiConfig`, `iconPath`, `UIHost`, `scopeUI`, `UI_STATE_PREFIX`, `plainState`, `nextSnapshot`, `text`, `Icon`, `Button`, `IconButton`, `Badge`, `Tag`, `StatusPill`, `Card`, `Section`, `Divider`, `Alert`, `EmptyState`, `Spinner`, `Skeleton`, `ProgressBar`, `StatCard`, `KeyValue`, `CodeBlock`, `CopyButton`, `Kbd`, `Breadcrumb`, `Steps` (+ 21 base SVG icons) |
| `data` | `core` | `DataStateView`, `AsyncStateContainer`, `FreshnessBadge`, `NotificationInbox`, `NotificationInboxView`, `NotificationInboxController`, `DataSourceController`, `LinkBus`, `WidgetApiController`, `ViewStateStore`, `computeFreshness`, `createDataEnvelope` |
| `forms` | `core` | `FormField`, `StyledInput`, `StyledTextarea`, `StyledCheckbox`, `StyledSwitch`, `StyledRadioGroup`, `SegmentedControl`, `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`, `openConfirmDialog`, `openDrawer`, `validateField` |
| `sparkline` | `core` | `SparklineController`, `Sparkline`, `SPARKLINE_TYPES`, `sparklineModel` (10 chart types: `line`, `area`, `column`, `bar`, `winLoss`, `stackedColumn`, `bullet`, `pie`, `donut`, `boxPlot`) |
| `toasts` | `core` | `ToastCenter`, `createToastTransport` (alias: `createWorkbenchToastTransport`) |
| `table` | `core`, `sparkline` | `DataTableController`, `DataTable` (search, column filters, status pills, grouping, aggregates, CSV/JSON export, sort, pagination, expandable rows, inline sparklines) |
| `chart` | `core`, `sparkline` | `TimeSeriesController`, `TimeSeriesChart` (auto-domain via `domain: null`, time ranges, hover/keyboard inspection, drag-to-zoom) |
| `tabs` | `core`, `sparkline` | `TabStripController`, `TabStrip` (pill & underline variants, keyboard navigation) |
| `command-palette` | `core`, `sparkline` | `CommandPaletteController`, `CommandPalette` (grouped searchable actions, keyboard nav, lazy closed render) |
| `tree-grid` | `core` | `TreeGridController`, `TreeGrid`, `TreeGridModel` (hierarchical rows, expand/collapse, search, sort, keyboard nav) |
| `gantt` (`timeline-gantt`) | `core` | `TimelineGanttController`, `TimelineGantt`, `TimelineGanttModel`, `computeTimelineBarGeometry` (parallel bars, milestones, zoom/pan, inspector) |
| `structured-form` | `core`, `forms` | `StructuredFormController`, `StructuredForm`, `StructuredFormModel` (schema-driven fields, `visible_when`, validation, diff, draft/review/submit workflow) |
| `master-detail` | `core` | `MasterDetailController`, `MasterDetail`, `MasterDetailModel` (responsive split-pane >640px / stacked ≤640px inspector, 7 typed detail fields) |
| `comparison` (`comparison-matrix`) | `core` | `ComparisonMatrixController`, `ComparisonMatrix`, `ComparisonMatrixModel` (weighted criteria scoring, disagreement highlights, evidence, recommendation) |
| `charts` | `core` | `ChartController`, `ChartModelController`, `AnalyticalChart`, `renderAnalyticalChart`, `CHART_TYPES`, `computeBarGeometry`, `exportChartData` (9 analytical chart types: `bar`, `heatmap`, `scatter`, `histogram`, `waterfall`, `treemap`, `boxplot`, `line`, `area`) |
| `flow` | `core` | `FlowGraphController`, `FlowGraph`, `FlowController`, `flowClamp`, `computeAutoLayout`, `computeCriticalPath`, `sampleFlow` (DAG canvas, LR/TB auto-layout, collapsible groups, read-only mode, search/focus, JSON import/export) |
| `artifact` | `core`, `data`, `forms`, `sparkline`, `table`, `chart`, `tabs`, `tree-grid`, `structured-form`, `master-detail`, `comparison`, `charts`, `flow` | `ArtifactHost`, `ArtifactView`, `ArtifactController`, `DEFAULT_BLOCK_RENDERERS`, `validateArtifact`, `parseArtifact` (13 allowlisted JSON block types, safe fallbacks, link bus, Widget API actions) |
| `all` | all tiers | Installs all tiers and all 27 bundled SVG icons |

### Companion Toast Renderer (`toast/mods/herdr-ui-toast/` in the repo)

`createToastTransport()` sends timed toasts through Herdr's native `notify()` and opens persistent (`timeout: null`) toasts via `openOverlay({ mod: "herdr-ui-toast", ... })` (override via `{ mod: "custom-toast" }`). Install the companion mod into `~/.config/herdr-app/mods/herdr-ui-toast` when using persistent toasts.

## Minimal Consumer Mod Pattern

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import {
  UIHost,
  Card,
  Button,
  Badge,
  DataTableController,
  ToastCenter,
  createToastTransport,
} from "./ui/index.js";

export default class MyMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.toasts = this.ui.track(new ToastCenter("my-mod", createToastTransport()));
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
      .p(16)
      .gap(12)
      .child(
        Card("jobs-card", {
          title: "Recent Jobs",
          extra: Badge("Live", { variant: "success", dot: true }),
        })
          .child(this.table.render(cx))
          .child(
            Button("notify-btn", {
              label: "Notify",
              variant: "primary",
              onClick: () => this.toasts.show({ title: "Updated", level: "success" }),
            })
          )
      );
  }

  close() {
    this.ui.dispose();
  }
}
```

## Verification Checklist

Before finishing any mod change:

1. Run `herdr-app check ~/.config/herdr-app/mods/<your-mod>` (never modify shipped mods in place).
2. Confirm `ui/config.js` is stamped with `iconPrefix: "mods/<your-mod>/ui/icons"` and zero `../` imports exist inside your mod.
3. Confirm every controller has a unique `id` and `close()` calls `this.ui.dispose()`.
4. Never commit Herdr-generated `gpui-kit.d.ts`, `herdr.d.ts`, `jsconfig.json`, or `*.error` files.
