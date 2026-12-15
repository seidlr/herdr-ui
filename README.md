# Herdr UI (`herdr-ui`)

[![CI](https://github.com/seidlr/herdr-ui/actions/workflows/ci.yml/badge.svg)](https://github.com/seidlr/herdr-ui/actions/workflows/ci.yml)
[![Pages](https://github.com/seidlr/herdr-ui/actions/workflows/pages.yml/badge.svg)](https://seidlr.github.io/herdr-ui/)
[![Live Docs](https://img.shields.io/badge/docs-seidlr.github.io%2Fherdr--ui-2563eb)](https://seidlr.github.io/herdr-ui/)
[![Agents llms.txt](https://img.shields.io/badge/agents-llms.txt-0f766e)](https://seidlr.github.io/herdr-ui/llms.txt)
![Zero runtime dependencies](https://img.shields.io/badge/deps-0-16a34a)
[![License: MIT](https://img.shields.io/badge/license-MIT-64748b)](./LICENSE)

A standalone, shadcn-style **native GPUI component library** and zero-dependency component installer for [Herdr](https://herdr.dev) Desktop mods — **293 named exports** spanning core primitives, forms, data infrastructure, advanced P1 widgets, a unified analytical chart engine, interactive flow graphs, and allowlisted declarative Interactive Artifacts.

> **Live Docs & Agent Endpoints:** **[seidlr.github.io/herdr-ui](https://seidlr.github.io/herdr-ui/)** · [`llms.txt`](https://seidlr.github.io/herdr-ui/llms.txt) · [`llms-full.txt`](https://seidlr.github.io/herdr-ui/llms-full.txt) · [`catalog.json`](https://seidlr.github.io/herdr-ui/catalog.json) · [`SKILL.md`](https://seidlr.github.io/herdr-ui/SKILL.md)

- **Pure native GPUI (`gpui-kit` + `gpui-base` + `herdr`)** — zero HTML/CSS/React/webviews, zero runtime npm dependencies, zero `setTimeout` timers.
- **Sandbox-safe copy & sync CLI** — Herdr sandboxes every mod inside `~/.config/herdr-app/mods/<name>/` (no cross-mod `../` ES imports). `bin/herdr-ui.mjs` copies only the modules and SVG icons your mod needs into `mods/<your-mod>/ui/`, stamps asset paths, tracks SHA-256 hashes in `manifest.json`, and updates cleanly without clobbering local edits.
- **Light & dark `theme()` native** — every surface, border, text tone, chart series, and status pill resolves through `theme()` tokens automatically across 340–900+ logical px panels.
- **Multi-instance & agent ready** — every stateful controller accepts an explicit `id`, supports multiple instances per mod, cleans up in one line via `UIHost`, offers opt-in `scopeUI` snapshots under `workbench.ui.<scope>`, and supports `WidgetApiController` optimistic concurrency (`if_revision`, receipts) and `LinkBus` cross-widget selection.

## Try it in Herdr

![Herdr UI live native GPUI showcase cycling all 6 tabs in Herdr Desktop](docs/assets/showcase.gif)

<details>
<summary>Browse crisp individual tab screenshots (all 6 live native GPUI tabs)</summary>

| Tab | Preview |
| --- | --- |
| **1. Buttons & Layout (Primitives)** | ![Primitives tab](docs/assets/showcase.png) |
| **2. Forms & Overlays** | ![Forms & Overlays tab](docs/assets/tab-forms.png) |
| **3. Tables & Charts** | ![Data & Charts tab](docs/assets/tab-data.png) |
| **4. Advanced Widgets** | ![P1 Widgets tab](docs/assets/tab-widgets.png) |
| **5. Flows & Artifacts** | ![Flow & Artifacts tab](docs/assets/tab-flow.png) |
| **6. Quick Start** | ![Quick Start tab](docs/assets/tab-quickstart.png) |

</details>

Installing should leave you with a working native component gallery on the right
of Herdr. **No other mods are required.** Existing terminals and sidebars
stay in place.

From a repository checkout:

```bash
gh repo clone seidlr/herdr-ui
cd herdr-ui
node bin/herdr-ui.mjs install
```

The npm release entry point is:

```bash
npx herdr-ui@latest install
```

The npm package has not been published yet; use the checkout command until the
first release. Node 22+ and Herdr 0.1.20+ are required. The installer detects
`herdr-app`, including a standard macOS app installation. Use `--app <path>` for
a custom executable and `--home <dir>` or `$HERDR_APP_HOME` for another window.

The installer copies the gallery, its toast renderer, and a small native launcher.
It checks **all six gallery sections** before changing your layout. A compatible
personal right panel is reused. Shipped layouts get a personal clone; unfamiliar
layouts keep their existing tree beside a new right panel. No extra workspace
mods or provider accounts are installed.

**Ready to explore** is printed only after the running gallery acknowledges a
fresh request after rendering. If Herdr is closed, the files are installed and
validated, and the output explains how to finish opening it. `--no-open` installs
without changing the current layout; `--dry-run` previews without writing files.

### Explore, reopen, update, remove

Search by component name or intent, choose an example, and use **Copy example**
or **Copy add command**. **Show code** displays the snippet in place. **Expand
gallery** gives complex charts and canvases more room. All examples use sample
data; the category is remembered between visits. Narrow panels use a category
picker; wider views use tabs.

Reopen through **Herdr UI: Open Gallery** in Herdr's command palette, or run:

```bash
node bin/herdr-ui.mjs open
node bin/herdr-ui.mjs update          # update the installed gallery
node bin/herdr-ui.mjs remove          # restore the original files/layout
```

These commands are also available through `npx herdr-ui` once published.
Reopening reveals the existing gallery rather than creating another copy.
Installation is repeatable. Unmanaged name collisions get new names, and local
edits are preserved by refusing conflicting updates/removal. `install --force`
backs up and replaces edited managed source files. Receipts and backups live in
`<Herdr home>/.herdr-ui/`. Consumer mods and installed agent skills are retained
when the gallery is removed. If a managed layout was edited later, review those
changes before removal; the installer will not overwrite them.

The six sections are **Buttons & Layout**, **Forms & Overlays**, **Tables &
Charts**, **Advanced Widgets**, **Flows & Artifacts**, and **Quick Start**.

## Build with a component

Once you find a component you want to use:

```bash
node bin/herdr-ui.mjs init my-mod
node bin/herdr-ui.mjs add my-mod forms table charts
herdr-app check ~/.config/herdr-app/mods/my-mod
```

The existing component CLI remains independent of the gallery. `update my-mod`
updates copied components while `update` with no mod name updates the gallery.

> Use `--home <dir>` or set `$HERDR_APP_HOME` to target a non-default Herdr configuration directory (defaults to `~/.config/herdr-app`).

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
| `herdr-ui install [--app <path>] [--home <dir>] [--no-open] [--dry-run]` | Install and validate the gallery, then open it on the right. |
| `herdr-ui open` | Reveal the installed gallery and wait for a live render acknowledgement. |
| `herdr-ui update` | Update the managed gallery while preserving local edits. |
| `herdr-ui remove [--dry-run]` | Restore original files/layout and remove the managed gallery. |
| `herdr-ui list` | List all registry tiers, aliases, and the `all` preset. |
| `herdr-ui init <mod-name> [--home <dir>] [--force]` | Scaffold `mods/<mod-name>/ui/` with stamped `config.js` (`iconPrefix: "mods/<mod-name>/ui/icons"`), `lifecycle.js`, `ui-state-model.js`, `core.js`, base SVG icons, `manifest.json`, and `index.js`. |
| `herdr-ui add <mod-name> <component...> [--home <dir>] [--force]` | Resolve transitive dependencies, copy files + icons (preserving locally modified files unless `--force`), update `manifest.json`, and regenerate a collision-free `ui/index.js`. |
| `herdr-ui diff <mod-name> [--home <dir>]` | Compare installed file SHA-256 digests against `manifest.json` and the registry (`clean`, `modified`, `outdated`, `modified+outdated`, `missing`). |
| `herdr-ui update <mod-name> [--home <dir>] [--force]` | Update clean outdated files from the registry while keeping local edits intact (unless `--force`). |
| `herdr-ui skill install [--agent agents\|claude\|codex\|cursor\|gemini\|all] [--scope global\|project] [--dir <path>] [--force] [--dry-run]` | Install the bundled `herdr-ui` agent skill (`skills/herdr-ui/SKILL.md`) into standard coding-agent skill directories without overwriting existing installs unless `--force` is passed. |
| `herdr-ui skill print` / `herdr-ui skill path` | Print `skills/herdr-ui/SKILL.md` to stdout or print its resolved file path. |

Common flags: `--home <dir>`, `--registry <dir>`, `--force` / `-f`, `--json`, `--help` / `-h`.

### Registry Tiers

| Tier | Aliases | What It Installs |
| --- | --- | --- |
| `core` | — | Primitives, `config.js`, `ui-state-model.js`, `UIHost` / `scopeUI`, base SVG icons |
| `data` | — | `DataStateView` / `AsyncStateContainer`, `FreshnessBadge`, `DataSourceController`, `LinkBus`, `WidgetApiController`, `ViewStateStore`, `NotificationInbox` |
| `forms` | — | Form controls, `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`, `openConfirmDialog`, `openDrawer` |
| `sparkline` | — | `SparklineController` & `Sparkline` (10 micro-chart types) |
| `toasts` | — | Scoped `ToastCenter` & `createToastTransport` / `createWorkbenchToastTransport` |
| `table` | — | `DataTableController` / `DataTable` (column filters, grouping, aggregates, CSV/JSON export, sparklines, `LinkBus` sync) |
| `chart` | — | `TimeSeriesController` / `TimeSeriesChart` (zoom brushing, hover/keyboard inspection) |
| `tabs` | — | `TabStripController` / `TabStrip` (pill & underline, roving focus) |
| `command-palette` | — | `CommandPaletteController` / `CommandPalette` (grouped searchable command popover) |
| `tree-grid` | — | `TreeGridController` / `TreeGrid` (hierarchical rows, indentation guides, sort/filter, keyboard tree nav) |
| `gantt` | `timeline-gantt` | `TimelineGanttController` / `TimelineGantt` (lanes, bars, milestones, zoom/pan, inspection) |
| `structured-form` | — | `StructuredFormController` / `StructuredForm` (schema-driven typed fields, conditional sections, sync/async validation, draft/review/approve lifecycle) |
| `master-detail` | — | `MasterDetailController` / `MasterDetail` (responsive split >640 px / stacked drill-in 340–640 px inspector) |
| `comparison` | `comparison-matrix` | `ComparisonMatrixController` / `ComparisonMatrix` (weighted scoring, disagreement highlights, expandable evidence, recommendation callout) |
| `charts` | — | Unified `ChartController` / `AnalyticalChart` engine (`bar`, `heatmap`, `scatter`, `histogram`, `waterfall`, `treemap`, `boxplot`, `line`, `area`) + CSV/JSON export |
| `flow` | — | `FlowGraphController` / `FlowGraph` + `FlowController` (auto-layout, collapsible groups, read-only mode, multi-select, resize, search/focus, critical-path highlight, portable JSON) |
| `artifact` | — | `ArtifactHost` / `ArtifactView` / `ArtifactController` + `validateArtifactDocument` (13 allowlisted declarative block types, safe fallbacks, link bus, Widget API; pulls all required sibling tiers automatically) |
| `all` | — | Preset installing every tier and all 27 bundled icons |

---

## Component Catalog (`gallery/mods/herdr-ui/ui/index.js`)

All symbols below are re-exported from `gallery/mods/herdr-ui/ui/index.js` (**293 named exports**, zero ESM collisions) and selectively emitted into consumer `ui/index.js` barrels by `bin/herdr-ui.mjs`.

### Config, Lifecycle & State (`config.js`, `lifecycle.js`, `ui-state-model.js`)
- **Configuration:** `configureUI`, `uiConfig`, `iconPath`
- **Lifecycle & State:** `UIHost` (`track`, `use`, `dispose`, `close`), `scopeUI`, `UI_STATE_PREFIX`, `plainState`, `nextSnapshot`

### Core Primitives (`core.js`)
- **Typography & Icons:** `text`, `Icon`, `Spinner`
- **Actions:** `Button` (`primary` | `secondary` | `outline` | `ghost` | `danger`; `sm` | `md` | `lg`; `loading`, `disabled`, `selected`, `icon`, `iconRight`), `IconButton`, `CopyButton`
- **Status & Feedback:** `Badge` (aliases: `Tag`, `StatusPill`), `Alert`, `EmptyState`, `Skeleton`, `ProgressBar`
- **Layout & Data Display:** `Card`, `Section`, `Divider`, `StatCard`, `KeyValue`, `CodeBlock`, `Kbd`, `Breadcrumb`, `Steps`

### Cross-Cutting Data & Agent Infrastructure (`data-model.js`, `data.js`)
- **Async States & Freshness:** `DATA_STATES`, `DATA_SOURCES`, `normalizeDataState`, `formatAge`, `computeFreshness`, `createDataEnvelope`, `DataSourceController`, `createDataSource`, `FreshnessBadge`, `DataStateView`, `AsyncStateContainer`
- **Cross-Widget Linking & View Persistence:** `LinkBus`, `createLinkBus`, `ViewStateStore`, `createViewStateStore`
- **Agent Widget API:** `WIDGET_API_VERSION`, `MAX_WIDGET_API_RECEIPTS`, `WIDGET_API_ERRORS`, `WidgetApiController`, `createWidgetApi`
- **Notification Inbox:** `NOTIFICATION_LEVELS`, `NotificationInboxController`, `createNotificationInbox`, `NotificationInbox`, `NotificationInboxView`

### Forms & Overlays (`forms.js`, `forms-model.js`)
- **Controls:** `FormField`, `StyledInput`, `StyledTextarea`, `StyledCheckbox`, `StyledSwitch`, `StyledRadioGroup`, `SegmentedControl`
- **Stateful Controllers:** `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`
- **Overlays:** `openConfirmDialog`, `openDrawer`
- **Pure Form Helpers:** `isOptionDisabled`, `normalizeOption`, `filterOptions`, `nextEnabledIndex`, `firstEnabledIndex`, `lastEnabledIndex`, `validateField`

### Data, Time-Series, Sparklines & Navigation (`composites.js`, `model.js`, `sparkline.js`, `sparkline-model.js`)
- **Controllers & `View` Wrappers:**
  - `DataTableController` / `DataTable` — search, status pills, per-column filters (`setColumnFilter`), row grouping (`setGroupBy`), column aggregates (`computeAggregates`), CSV/JSON export (`exportData`), sortable & drag/keyboard-resizable columns, pagination, selection + optional `linkBus`, expandable details, inline sparklines
  - `TimeSeriesController` / `TimeSeriesChart` — line/area modes, auto-domain, range toggles, hover & keyboard inspection, drag-to-zoom brushing
  - `TabStripController` / `TabStrip` — pill & underline variants with roving keyboard focus
  - `CommandPaletteController` / `CommandPalette` — grouped searchable command menu backed by lazy `Popover`
  - `SparklineController` / `Sparkline` — 10 micro-chart types (`SPARKLINE_TYPES`: `line`, `area`, `column`, `bar`, `winLoss`, `stackedColumn`, `bullet`, `pie`, `donut`, `boxPlot`), `sparklineModel`, `hitSparkline`, `formatSparkValue`, `sparklineMetric`, `quantile`
- **Pure Table & Time-Series Helpers (`model.js`):** `clamp`, `matchesColumnFilter`, `filterSort`, `computeAggregates`, `groupRows`, `escapeCsvCell`, `exportTableData`, `paginate`, `columnWidth`, `formatDuration`, `timeWindow`, `nearestIndex`, `nearestPoint`, `seriesSegments`, `computeDomain`, `brushWindow`, `formatTime`, `sparklineGeometry`, `matchingCommands`

### Advanced P1 Widgets (`tree-grid*.js`, `timeline-gantt*.js`, `structured-form*.js`, `master-detail*.js`, `comparison-matrix*.js`)
- **TreeGrid:** `TreeGridController`, `TreeGrid`, `TreeGridModel`, `sortTree`, `filterTree`, `flattenTree`, `resolveTreeColumns`, `handleTreeKey`, `getCellValue`, `buildNodeIndex`, `collectInitialExpanded`, `collectExpandableIds`, `countTreeNodes`, `formatTreeDuration`
- **TimelineGantt:** `TimelineGanttController`, `TimelineGantt`, `TimelineGanttModel`, `TIMELINE_STATUSES`, `computeTimelineBarGeometry` (aliased from `computeBarGeometry`), `computeMilestoneGeometry`, `computeTimeBounds`, `computeTimeTicks`, `zoomWindow`, `panWindow`, `getTimelineStatusMeta`, `formatTimelineDuration`, `formatTimelineTick`, `toEpochMs`
- **StructuredForm:** `StructuredFormController`, `StructuredForm`, `StructuredFormModel`, `FIELD_TYPES`, `WORKFLOW_STATES`, `WORKFLOW_TRANSITIONS`, `normalizeSchema`, `evaluateCondition`, `coerceFieldValue`, `validateTypedField`, `computeDiff`, `canTransitionWorkflow`, `isValidIsoDate`
- **MasterDetail:** `MasterDetailController`, `MasterDetail`, `MasterDetailModel`, `DEFAULT_SPLIT_BREAKPOINT`, `DEFAULT_SPLIT_RATIO`, `DETAIL_FIELD_TYPES`, `resolveLayoutMode`, `resolveSplitLayout`, `projectDetail`, `filterSortMasterRecords`
- **ComparisonMatrix:** `ComparisonMatrixController`, `ComparisonMatrix`, `ComparisonMatrixModel`, `COMPACT_MATRIX_BREAKPOINT`, `COMPARISON_CELL_TYPES`, `computeTotals`, `detectDisagreements`, `resolveRecommendation`, `resolveMatrixLayoutMode`

### Unified Analytical Chart Engine (`charts.js`, `charts-model.js`)
- **Controller & View:** `ChartController` (GPUI renderer controller), `ChartModelController` (pure-JS base controller alias), `AnalyticalChart`, `renderAnalyticalChart`
- **Chart Types & Shared Engine:** `CHART_TYPES` (`bar`, `heatmap`, `scatter`, `histogram`, `waterfall`, `treemap`, `boxplot`, `line`, `area`), `CHART_PALETTE`, `resolveResponsiveLayout`, `computeNiceTicks`, `computeLinearScale`, `formatChartValue`, `normalizeChartType`, `normalizeChartConfig`, `computeBarGeometry`, `computeHeatmapGeometry`, `computeScatterGeometry`, `computeHistogramBins`, `computeWaterfallGeometry`, `computeTreemapGeometry`, `computeBoxPlotStats`, `computeBoxPlotGeometry`, `computeLineAreaGeometry`, `computeChartGeometry`, `hitChart`, `exportChartData`

### Flow / Graph Canvas (`flow.js`, `flow-model.js`)
- **Controllers & View:** `FlowGraphController` (GPUI), `FlowGraph` (`View`), `FlowController` (pure model)
- **Layout, Groups, Search & Path Helpers:** `FLOW_SCHEMA_VERSION`, `NODE`, `NODE_TYPES`, `NODE_STATUSES`, `LAYOUT_DIRECTIONS`, `LAYOUT_MODES`, `HIGHLIGHT_MODES`, `FLOW_LIMITS`, `flowClamp` (aliased from `clamp`), `clone`, `computeAutoLayout`, `computeVisibleGraph`, `computeDependencies`, `computeCriticalPath`, `searchGraphNodes`, `validateGraphJson`, `restoreFlow`, `sampleFlow`

### Declarative Interactive Artifacts (`artifact.js`, `artifact-model.js`)
- **Renderer & Controller:** `ArtifactHost`, `ArtifactView`, `ArtifactController`, `DEFAULT_BLOCK_RENDERERS`, `renderUnknownBlockFallback`
- **Schema & Validation:** `ARTIFACT_SCHEMA_VERSION`, `ALLOWLISTED_BLOCK_TYPES` (13 types), `ALLOWLISTED_DOCUMENT_KINDS`, `ALLOWLISTED_ASYNC_STATUSES`, `ALLOWLISTED_DASHBOARD_PRESETS`, `RESERVED_KEYS`, `ArtifactValidationError`, `validateArtifact`, `validateArtifactDocument`, `parseArtifact`, `resolveResponsiveTier`, `resolveMetricsColumns`, `resolveMasterDetailMode`, `resolveDashboardLayout`, `parseMarkdownBlocks`, `parseMarkdownInline`, `evaluateVisibleWhen`

### Notifications (`toasts.js`)
- `ToastCenter` (`show`, `replace`, `dismiss`, `clear`, `close`, `ToastCenter.workbench`)
- `createToastTransport` (backwards-compatible alias: `createWorkbenchToastTransport`)

### Bundled Icons (`ui/icons/` — 27 Lucide-style SVGs)
`activity`, `alert`, `archive`, `bookmark`, `branch`, `check`, `chevron-down`, `chevron-right`, `circle`, `clock`, `close`, `down`, `edit`, `filter`, `grip`, `heart`, `inspect`, `layers`, `left`, `message`, `more`, `plus`, `right`, `search`, `settings`, `spinner`, `undo`.

---

## Companion Toast Mod (`toast/mods/herdr-ui-toast/`)

`toast/mods/herdr-ui-toast/` is an optional, self-contained native GPUI notification renderer for `herdr-ui` mods:

- Semantic styling for `info` (`ansi4`), `success` (`ansi2`), `warning` (`ansi3`), and `error` (`ansi1`) with level labels and bundled Lucide-style status SVGs (`info.svg`, `success.svg`, `warning.svg`, `error.svg`, `close.svg`).
- Works with both timed `herdr.notify()` toasts and persistent (`timeout: null`) overlays via `createToastTransport()` / `ToastCenter.workbench("my-mod")`, which defaults to `mod: "herdr-ui-toast"`.
- Supports Escape dismissal, explicit close button, optional clickable `action` (`herdr.run`), custom icons, and `alert`/`status` accessibility roles without modifying Herdr's shipped toast mod.

Install by copying `toast/mods/herdr-ui-toast/` to `~/.config/herdr-app/mods/herdr-ui-toast/` (or `$HERDR_APP_HOME/mods/herdr-ui-toast/`).

---

## Development & Verification

```bash
# Run all pure-JS unit and CLI tests (Node built-in test runner, zero deps)
npm test

# Build the agent-first static docs bundle into _site/
npm run docs:build

# Validate all three native GPUI mods with Herdr
herdr-app check ./gallery/mods/herdr-ui
herdr-app check ./gallery/mods/herdr-ui-launcher
herdr-app check ./toast/mods/herdr-ui-toast
```

### Repository layout

Each top-level mod folder is one [herdr.dev/mods](https://herdr.dev/mods) listing, with its own `RECIPE.md`, `preview.png` and `mods/`:

- `gallery/`: the component gallery (`mods/herdr-ui`) and its command-palette launcher (`mods/herdr-ui-launcher`).
- `toast/`: the companion notification renderer (`mods/herdr-ui-toast`).

`bin/`, `scripts/`, `skills/` and `docs/` hold the CLI, the docs site builder, the Agent Skill and the reference docs.

---

## Documentation

- **[Live Docs](https://seidlr.github.io/herdr-ui/)** — Deployed documentation site with [`llms.txt`](https://seidlr.github.io/herdr-ui/llms.txt), [`llms-full.txt`](https://seidlr.github.io/herdr-ui/llms-full.txt), [`catalog.json`](https://seidlr.github.io/herdr-ui/catalog.json), and [`SKILL.md`](https://seidlr.github.io/herdr-ui/SKILL.md)
- **[skills/herdr-ui/SKILL.md](skills/herdr-ui/SKILL.md)** — Standalone Agent Skill guide for coding agents building Herdr GPUI mods
- **[gallery/RECIPE.md](gallery/RECIPE.md)** — Copy-paste recipes for every component tier (Tiers 1–12)
- **[ROADMAP.md](ROADMAP.md)** — Component, visualization & infrastructure roadmap (Phase 1 & Phase 2 shipped status + Next)
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Herdr mod sandbox rules, `theme()` contract, responsive 340–900 px rules, `scopeUI`, data/link/Widget API infrastructure, and companion toast transport
- **[docs/SCHEMA.md](docs/SCHEMA.md)** — Allowlisted Declarative Interactive Artifact / Dashboard JSON schema specification (`schema_version: 1`)

---

## License

MIT — see [LICENSE](LICENSE).
