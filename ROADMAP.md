# Herdr UI Roadmap

This roadmap tracks the component, visualization, and infrastructure architecture for `herdr-ui`, a standalone native GPUI widget library for Herdr Desktop right-panel workflows.

> **Guiding Thesis:** Do not pile up disconnected generic controls. Turn native GPUI widgets into portable, reusable, **data-connected** components designed for narrow right-side panels (340–900 logical px), native keyboard navigation, light/dark themes, inspectable UI state, and agent read/write interoperability.

**Current status:** Phase 1 and all Phase 2 milestones (Cross-Cutting Infrastructure, P0 Interactive Artifacts, P1 Advanced Widgets, P1 Unified Analytical Chart Engine, and P2 Flow/Graph Upgrades) are **Shipped** — **293 named exports** in `gallery/mods/herdr-ui/ui/index.js`, **17 CLI registry tiers + 2 aliases** + gallery (`install`/`open`/`update`/`remove`) & `skill` commands in `bin/herdr-ui.mjs`, and **136/136 unit tests** passing under `node --test`.

---

## Cross-Cutting Component Infrastructure — **Shipped**

Implemented in `gallery/mods/herdr-ui/ui/data-model.js`, `gallery/mods/herdr-ui/ui/data.js`, `gallery/mods/herdr-ui/ui/model.js`, and `gallery/mods/herdr-ui/ui/composites.js`; verified in `gallery/mods/herdr-ui/tests/infra.test.mjs` and `gallery/mods/herdr-ui/tests/composites.test.mjs`.

### 1. Responsive 340–900 Logical px Layouts — **Shipped**
- Every component targets Herdr's right-panel width envelope (**340 px min**, **420 px default**, **900 px+ expanded**) using zoom-safe logical width measurement (`width / settings().zoom` in `on_size_change`).
- Narrow widths (`340–479 px`) automatically collapse columns, stack `MasterDetail` drill-in panes, compact `TreeGrid`/`TimelineGantt`/`ComparisonMatrix`/`AnalyticalChart`, wrap filter bars, and auto-hide the flow minimap.

### 2. Native Keyboard Navigation & Light/Dark `theme()` Fidelity — **Shipped**
- Native `FocusHandle` tracking, roving focus, arrow/Home/End/Enter/Space/Escape navigation, and accessible roles across all controllers.
- Zero hardcoded colors (`theme()` tokens only) paired with icons/labels; zero JS timers (`setTimeout`/`setInterval`).

### 3. Consistent Async & Data States (Live-First Default) — **Shipped**
- Shipped `DATA_STATES` (`loading`, `warming-up`, `ready`, `empty`, `error`, `stale`), `computeFreshness()`, `DataSourceController` / `createDataSource` (live-first `warming-up` default, opt-in `{ isSample: true }`, stale preservation on error), `DataStateView` / `AsyncStateContainer`, and `FreshnessBadge`.

### 4. Reusable Data-Source Adapters & Cross-Widget Linking Bus — **Shipped**
- Shipped pull-based `DataSourceController` and cycle-safe `LinkBus` / `createLinkBus` (`publish`, `subscribe`, `select`, `filter`, `focus`, `clear`, self-echo & propagation-depth guards) wired into `DataTableController`, `MasterDetailModel`, and `ArtifactController`.

### 5. `DataTable` Upgrades — **Shipped**
- Backward-compatible upgrades in `gallery/mods/herdr-ui/ui/model.js` & `gallery/mods/herdr-ui/ui/composites.js`:
  - Per-column filtering (`setColumnFilter`, `clearColumnFilters`, `matchesColumnFilter`, removable filter chips).
  - Collapsible row grouping (`setGroupBy`, `toggleGroup`, `groupRows`) and column aggregates (`computeAggregates`: `sum`, `avg`, `min`, `max`, `count`, or custom fn).
  - RFC-4180 CSV and formatted JSON export (`exportData(format, { scope: "selected" | "filtered" | "all" })`, `exportTableData`).
  - Optional `linkBus` binding and compact `<=420 px` responsive chrome.

### 6. Agent Widget API & State Exposure Compatibility — **Shipped**
- Shipped `WidgetApiController` / `createWidgetApi` in `data-model.js` and `ArtifactController.dispatchAction` in `artifact-model.js` implementing Herdr's native Widget API contract ([docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#6-agent-widget-api-protocol)): monotonic `revision`, `if_revision`, `CONFLICT`/`BUSY`/`CONTEXT_CHANGED`/`REVISION_REQUIRED`/`EXPIRED`/`ID_REUSED`/`INVALID_ACTION`/`ASYNC_UNSUPPORTED`, synchronous execution, 16-receipt idempotency cache, and opt-in `scopeUI` under `workbench.ui.<scope>`.

### 7. Persistent View State & Notification Inbox — **Shipped**
- Shipped `ViewStateStore` / `createViewStateStore` (`get`, `set`, `patch`, `reset`, `serialize`, `hydrate`) and `NotificationInboxController` / `NotificationInbox` / `NotificationInboxView` (bounded history, unread count, level filters, mark-all-read, dismiss).

---

## P0 — Declarative Interactive Artifact / Dashboard Composition — **Shipped**

- **Modules:** `gallery/mods/herdr-ui/ui/artifact-model.js`, `gallery/mods/herdr-ui/ui/artifact.js`
- **Tests:** `gallery/mods/herdr-ui/tests/artifact.test.mjs` (18 tests)
- **CLI Tier:** `herdr-ui add <mod> artifact`
- **Specification:** [docs/SCHEMA.md](docs/SCHEMA.md)

Shipped the allowlisted, portable JSON document engine (`ARTIFACT_SCHEMA_VERSION = 1`, zero executable scripts):
- All 13 allowlisted block types (`markdown`, `image`, `metrics`, `table`, `tree_grid`, `chart`, `comparison`, `flow`, `checklist`, `form`, `tabs`, `master_detail`, `dashboard`) wired via `DEFAULT_BLOCK_RENDERERS`, `ArtifactHost`, and `ArtifactView`.
- Pure-JS validator (`validateArtifact` / `validateArtifactDocument` / `parseArtifact`) with prototype-pollution / script / path-traversal guards, structured JSON pointer errors, and safe unknown-block fallback cards (`renderUnknownBlockFallback`).
- Cycle-safe cross-block selection/filter bus, responsive 340–900+ px layout resolution, async `DataStateView` integration, and Widget API `dispatchAction` with `if_revision` + 16-receipt cache.

---

## P1 — High-Priority Advanced Widgets — **Shipped**

Every widget ships with a pure-JS `*-model.js` (100% unit-testable in Node), a native GPUI controller & `View` wrapper, a showcase demo in `gallery/mods/herdr-ui/main.js`, and a CLI registry tier in `bin/herdr-ui.mjs`:

| Widget | Status | Modules | Tests | CLI Tier |
| --- | --- | --- | --- | --- |
| **`TreeGrid`** | **Shipped** | `gallery/mods/herdr-ui/ui/tree-grid-model.js`, `tree-grid.js` | `tests/widgets-a.test.mjs` | `tree-grid` |
| **`Gantt / Execution Timeline`** | **Shipped** | `gallery/mods/herdr-ui/ui/timeline-gantt-model.js`, `timeline-gantt.js` | `tests/widgets-a.test.mjs` | `gantt` (`timeline-gantt`) |
| **`StructuredForm`** | **Shipped** | `gallery/mods/herdr-ui/ui/structured-form-model.js`, `structured-form.js` | `tests/widgets-a.test.mjs` | `structured-form` |
| **`MasterDetail` Inspector** | **Shipped** | `gallery/mods/herdr-ui/ui/master-detail-model.js`, `master-detail.js` | `tests/widgets-b.test.mjs` | `master-detail` |
| **`ComparisonMatrix`** | **Shipped** | `gallery/mods/herdr-ui/ui/comparison-matrix-model.js`, `comparison-matrix.js` | `tests/widgets-b.test.mjs` | `comparison` (`comparison-matrix`) |

---

## P1 — Analytical Visualizations (Single Shared Chart Engine) — **Shipped**

- **Modules:** `gallery/mods/herdr-ui/ui/charts-model.js`, `gallery/mods/herdr-ui/ui/charts.js`
- **Tests:** `gallery/mods/herdr-ui/tests/charts.test.mjs` (18 tests)
- **CLI Tier:** `herdr-ui add <mod> charts`

Shipped one unified chart engine (`ChartController`, `ChartModelController`, `AnalyticalChart`, `renderAnalyticalChart`) sharing linear scale/nice-tick math, value formatting (`number`, `percent`, `duration`, `compact`, `currency`, `bytes`), semantic `theme()` series palettes, legend toggling, hover & keyboard mark inspection, responsive 340–900 px layout, and RFC-4180 CSV/JSON export (`exportChartData`):

| Visualization | Status | Geometry Helper |
| --- | --- | --- |
| **Grouped & stacked bar** (incl. signed stacks & horizontal) | **Shipped** | `computeBarGeometry` |
| **Heatmap** (record & 2D matrix) | **Shipped** | `computeHeatmapGeometry` |
| **Scatter / bubble plot** (with OLS trend & R²) | **Shipped** | `computeScatterGeometry` |
| **Histogram** (Freedman-Diaconis / Sturges / custom bins) | **Shipped** | `computeHistogramBins` |
| **Waterfall chart** (deltas, subtotals, cumulative bridges) | **Shipped** | `computeWaterfallGeometry` |
| **Treemap** (squarified & slice-and-dice hierarchical/flat) | **Shipped** | `computeTreemapGeometry` |
| **Full-size box plot** (Tukey IQR whiskers & outliers) | **Shipped** | `computeBoxPlotStats`, `computeBoxPlotGeometry` |
| **Multi-series line & area** | **Shipped** | `computeLineAreaGeometry` |

---

## P2 — Flow / Graph Widget Upgrades — **Shipped**

- **Modules:** `gallery/mods/herdr-ui/ui/flow-model.js`, `gallery/mods/herdr-ui/ui/flow.js`
- **Tests:** `gallery/mods/herdr-ui/tests/flow.test.mjs` (18 tests)
- **CLI Tier:** `herdr-ui add <mod> flow`

Shipped `FlowController` (pure model) and `FlowGraphController` / `FlowGraph` (native GPUI), strictly decoupling visualization from execution:
- Automatic Sugiyama-style hierarchical & layered layout (`computeAutoLayout`, `LR`/`TB`, cycle-safe barycenter ordering).
- Collapsible groups & nested subgraphs (`toggleGroup`, `expandGroup`, `collapseGroup`, `computeVisibleGraph` with summarized proxy edges).
- Read-only graph mode (`readOnly: true` / `mode: "readonly"`) ideal for embedded Interactive Artifacts.
- Multi-node selection (`selectNode`, `selectNodes`, `selectInRect`, Shift+marquee drag) and clamped node resizing (`resizeNode`).
- Search & focus-on-node (`searchNodes`, `focusNode`, auto-expanding collapsed ancestor groups).
- Portable JSON graph import/export (`exportGraphJson`, `importGraphJson`, `validateGraphJson`).
- Upstream/downstream dependency & critical-path highlighting (`computeDependencies`, `computeCriticalPath`).

---

## Delivery Summary

| Phase | Deliverable | Status |
| --- | --- | --- |
| **Phase 1** | Standalone `herdr-ui` repo, zero-dep CLI (`list`/`init`/`add`/`diff`/`update`/`skill`), companion `herdr-ui-toast`, core/forms/composites/sparklines, agent skill, agent-first GitHub Pages pipeline, architecture & schema specs | **Shipped** |
| **Phase 2A (P0)** | `ui/artifact-model.js` + `ui/artifact.js` declarative Interactive Artifacts (13 allowlisted block types, safe fallbacks, link bus, Widget API) | **Shipped** |
| **Phase 2B (Infra)** | `ui/data-model.js` + `ui/data.js` (`DataSourceController`, `LinkBus`, `WidgetApiController`, `ViewStateStore`, `NotificationInbox`, `DataStateView`) + `DataTable` column filters, grouping, aggregates & CSV/JSON export | **Shipped** |
| **Phase 2C (P1 Widgets)** | `TreeGrid`, `TimelineGantt`, `StructuredForm`, `MasterDetail`, `ComparisonMatrix` | **Shipped** |
| **Phase 2D (P1 Charts)** | Unified `ui/charts-model.js` + `ui/charts.js` analytical chart engine (9 chart types + CSV/JSON export) | **Shipped** |
| **Phase 2E (P2 Graph)** | `ui/flow-model.js` + `ui/flow.js` with auto-layout, collapsible subgraphs, read-only mode, search/focus, multi-select/resize & critical-path highlighting | **Shipped** |

---

## Next

- [x] **Live Herdr Desktop showcase capture & one-command gallery install:** Captured all 6 native GPUI showcase tabs into [docs/assets/showcase.gif](docs/assets/showcase.gif) + crisp per-tab PNGs (`docs/assets/showcase.png`, `docs/assets/tab-*.png`), paired with `node bin/herdr-ui.mjs install` / `open` / `update` / `remove`.
- [ ] **Public release & GitHub Pages activation:** Flip `seidlr/herdr-ui` from private to public and enable GitHub Pages (GitHub Actions source) so `.github/workflows/pages.yml` deploys `index.html`, `llms.txt`, `llms-full.txt`, `catalog.json`, `SKILL.md`, live showcase assets, and raw Markdown endpoints.
- [ ] **npm publish (`herdr-ui`):** Publish `herdr-ui` so `npx herdr-ui install|open|init|add|skill` runs globally with zero cloning.
- [ ] **Right-panel host integrations:** Wire `ArtifactHost`, `TreeGrid`, `TimelineGantt`, `ComparisonMatrix`, and live-first `DataSourceController` into dashboard, review, workspace, and telemetry right-panel mods.

---

## Related Documentation

- [README.md](README.md) — Quickstart, CLI reference, Agent Skill install, and full 293-export catalog
- [gallery/RECIPE.md](gallery/RECIPE.md) — Copy-paste recipes for every component tier (Tiers 1–12)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Sandbox rules, `theme()` contract, responsive 340–900 px rules, `scopeUI`, data/link/Widget API infrastructure
- [docs/SCHEMA.md](docs/SCHEMA.md) — Declarative Interactive Artifact / Dashboard JSON specification (`schema_version: 1`)
