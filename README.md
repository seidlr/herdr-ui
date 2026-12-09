# Herdr UI (`herdr-ui`)

A standalone, shadcn-style **native GPUI component library** and zero-dependency component installer for [Herdr](https://herdr.dev) Desktop mods — **293 named exports** spanning core primitives, forms, data infrastructure, advanced P1 widgets, a unified analytical chart engine, interactive flow graphs, and allowlisted declarative Interactive Artifacts.

- **Pure native GPUI (`gpui-kit` + `gpui-base` + `herdr`)** — zero HTML/CSS/React/webviews, zero runtime npm dependencies, zero `setTimeout` timers.
- **Sandbox-safe copy & sync CLI** — Herdr sandboxes every mod inside `~/.config/herdr-app/mods/<name>/` (no cross-mod `../` ES imports). `bin/herdr-ui.mjs` copies only the modules and SVG icons your mod needs into `mods/<your-mod>/ui/`, stamps asset paths, tracks SHA-256 hashes in `manifest.json`, and updates cleanly without clobbering local edits.
- **Light & dark `theme()` native** — every surface, border, text tone, chart series, and status pill resolves through `theme()` tokens automatically across 340–900+ logical px panels.
- **Multi-instance & agent ready** — every stateful controller accepts an explicit `id`, supports multiple instances per mod, cleans up in one line via `UIHost`, offers opt-in `scopeUI` snapshots under `workbench.ui.<scope>`, and supports `WidgetApiController` optimistic concurrency (`if_revision`, receipts) and `LinkBus` cross-widget selection.

> **[Screenshot / Demo Video Placeholder]**
> _Live Herdr Desktop capture of `mods/herdr-ui` coming next across all 6 interactive showcase tabs (**Primitives**, **Forms & Overlays**, **Data & Charts**, **P1 Widgets**, **Flow & Artifacts**, **Quick Start**) in both light and dark themes._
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

# 2. Add only the component tiers your mod needs (transitive dependencies resolved automatically)
node bin/herdr-ui.mjs add my-mod data forms table charts tree-grid gantt artifact toasts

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

Then open **Herdr UI: Component Library** from Herdr's Command Palette to explore all 6 showcase tabs:

1. **Primitives** — Buttons, badges/tags, cards, alerts, progress, steps, stat cards, key/value lists, code blocks, spinners, skeletons
2. **Forms & Overlays** — Inputs, textareas, checkboxes, switches, radios, segmented controls, `Select`, `Combobox`, `DropdownMenu`, `FilterBar`, confirm dialogs, drawers, toasts
3. **Data & Charts** — `DataStateView` + `FreshnessBadge`, `NotificationInbox`, upgraded `DataTable` (column filters, grouping, aggregates, CSV/JSON export), `TimeSeriesChart`, unified `AnalyticalChart` switcher (`bar`, `heatmap`, `scatter`, `waterfall`, `treemap`, `boxplot`), and 10 `Sparkline` types
4. **P1 Widgets** — `TreeGrid`, `TimelineGantt`, `StructuredForm`, `MasterDetail`, and `ComparisonMatrix`
5. **Flow & Artifacts** — `FlowGraph` (auto-layout, collapsible groups, read-only toggle, critical-path highlight) and `ArtifactHost` declarative dashboard (with cross-block linking and safe unknown-block fallback)
6. **Quick Start** — Copyable CLI snippets, `UIHost` usage, and Command Palette integration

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

## Component Catalog (`mods/herdr-ui/ui/index.js`)

All symbols below are re-exported from `mods/herdr-ui/ui/index.js` (**293 named exports**, zero ESM collisions) and selectively emitted into consumer `ui/index.js` barrels by `bin/herdr-ui.mjs`.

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

## Companion Toast Mod (`mods/herdr-ui-toast/`)

`mods/herdr-ui-toast/` is an optional, self-contained native GPUI notification renderer for `herdr-ui` mods:

- Semantic styling for `info` (`ansi4`), `success` (`ansi2`), `warning` (`ansi3`), and `error` (`ansi1`) with level labels and bundled Lucide-style status SVGs (`info.svg`, `success.svg`, `warning.svg`, `error.svg`, `close.svg`).
- Works with both timed `herdr.notify()` toasts and persistent (`timeout: null`) overlays via `createToastTransport()` / `ToastCenter.workbench("my-mod")`, which defaults to `mod: "herdr-ui-toast"`.
- Supports Escape dismissal, explicit close button, optional clickable `action` (`herdr.run`), custom icons, and `alert`/`status` accessibility roles without modifying Herdr's shipped toast mod.

Install by copying `mods/herdr-ui-toast/` to `~/.config/herdr-app/mods/herdr-ui-toast/` (or `$HERDR_APP_HOME/mods/herdr-ui-toast/`).

---

## Development & Verification

```bash
# Run all pure-JS unit and CLI tests (123 tests via Node built-in test runner, zero deps)
npm test

# Build the agent-first static docs bundle into _site/
npm run docs:build

# Validate both native GPUI mods with Herdr
herdr-app check ./mods/herdr-ui
herdr-app check ./mods/herdr-ui-toast
```

---

## Documentation

- **[skills/herdr-ui/SKILL.md](skills/herdr-ui/SKILL.md)** — Standalone Agent Skill guide for coding agents building Herdr GPUI mods
- **[RECIPE.md](RECIPE.md)** — Copy-paste recipes for every component tier (Tiers 1–12)
- **[ROADMAP.md](ROADMAP.md)** — Small Council component, visualization & infrastructure roadmap (Phase 1 & Phase 2 shipped status + Next)
- **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** — Herdr mod sandbox rules, `theme()` contract, responsive 340–900 px rules, `scopeUI`, data/link/Widget API infrastructure, and companion toast transport
- **[docs/SCHEMA.md](docs/SCHEMA.md)** — Allowlisted Declarative Interactive Artifact / Dashboard JSON schema specification (`schema_version: 1`)

---

## License

MIT — see [LICENSE](LICENSE).
