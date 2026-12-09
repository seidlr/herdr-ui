# Herdr UI Roadmap

This roadmap captures the prioritized component, visualization, and infrastructure evolution for `herdr-ui`, grounded in the Small Council architecture review of Herdr Desktop's native GPUI widget library and right-panel workflows.

> **Guiding Thesis:** Do not pile up disconnected generic controls. Turn native GPUI widgets into portable, reusable, **data-connected** components designed for narrow right-side panels (340–900 logical px), native keyboard navigation, light/dark themes, inspectable UI state, and agent read/write interoperability.

---

## Cross-Cutting Component Infrastructure

These requirements apply to every new widget and guide incremental upgrades to existing components in `mods/herdr-ui/ui/`.

### 1. Responsive 340–900 Logical px Layouts
- Design every component for Herdr's right-panel width envelope: **340 px minimum**, **420 px default**, and **900 px+ expanded**.
- Measure containers in logical pixels (`width / settings().zoom` inside `on_size_change`) rather than physical pixels.
- Narrow widths (`340–480 px`): single-column stacking, drill-in detail inspection, wrapped filter bars, clamped hover tooltips, and horizontal scrollbars on wide tables.
- Wide widths (`640–900 px+`): automatic side-by-side split views, multi-column KPI grids, and expanded chart/table chrome.

### 2. Native Keyboard Navigation & Light/Dark `theme()` Fidelity
- Full keyboard accessibility on every interactive widget: `FocusHandle` tracking, roving `tab_index`, arrow/Home/End/Enter/Space/Escape handling, and accessible labels/roles.
- Zero hardcoded colors — every surface, border, text tone, chart series, and status cue resolves through `theme()` tokens and adapts automatically to light and dark themes.
- Pair color semantics with secondary cues (icons, labels, patterns) so status and chart series remain distinguishable without relying on color alone.
- Zero JS timers (`setTimeout`/`setInterval`); use native GPUI `.spin()`, `.loop()`, `.transition()`, and `cx.sleep()` inside `cx.spawn()`.

### 3. Consistent Async & Data States (Live-First Default)
- First-class visual and model states across data-driven widgets (`DataTable`, `TimeSeriesChart`, `Plot`, `Sparkline`, `TreeGrid`, `TimelineGantt`, `Artifact`):
  - `loading` — initial fetch in progress (`Skeleton` / `Spinner`).
  - `warming-up` — live collector active with insufficient observations yet (honest progress copy instead of fabricated trends).
  - `empty` — valid empty dataset or filter mismatch (`EmptyState` with recovery action).
  - `error` — recoverable failure banner (`Alert` with retry callback).
  - `stale` — last-known data shown alongside source, live/snapshot badge, and last-updated timestamp.
- **Live-first default:** monitoring and operational widgets must default to live data sources (showing `warming-up` until real samples arrive). Illustrative/sample datasets are strictly opt-in for explicit showcases and demos.

### 4. Reusable Data-Source Adapters & Cross-Widget Linking Bus
- Define a lightweight, pure-JS data-source adapter interface (`read`, `subscribe`, `refresh`, optional `mutate`) so widgets decouple rendering from storage (local files, Herdr shared state, live samplers, or persisted project records).
- Introduce a shared **Selection & Filter Bus** (`ui/link-bus.js`) so interacting with one widget (selecting a table row, inspecting/pinning a chart point, clicking a diagram node, or toggling a filter chip) can filter, highlight, or open detail inspection in linked widgets without tight coupling.

### 5. `DataTable` Upgrades
Extend `DataTableController` (`ui/composites.js` + `ui/model.js`) while preserving backward compatibility:
- Per-column filtering (text, enum, numeric range) alongside global search and status filter pills.
- Row grouping with collapsible group headers and column aggregates (`count`, `sum`, `avg`, `min`, `max`).
- Built-in CSV and JSON export of selected or filtered rows (paired with chart data export helpers).

### 6. Agent Widget API & State Exposure Compatibility
- Extend Herdr's existing native Widget API protocol (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#6-agent-widget-api-protocol)) rather than inventing a second protocol:
  - Stable component and record IDs.
  - Live `get` reads returning `{ target, revision, state }`.
  - Optimistic concurrency (`if_revision`), `CONFLICT`, `BUSY`, and `CONTEXT_CHANGED` error codes.
  - Synchronous action acknowledgements backed by the 16-receipt idempotency cache.
- Maintain opt-in `scopeUI` / `exposeUI` snapshots under `workbench.ui.<scope>` so native pointer/keyboard interactions remain continuously inspectable without an active API call.

### 7. Persistent View State & Notification Inbox
- Per-artifact / per-view persistence helper storing user view preferences (active tab, column widths, sort order, hidden series, collapsed groups) separately from underlying document data.
- Optional persistent notification history and attention inbox layered on top of `ToastCenter` (`ui/toasts.js`) so dismissed warnings, errors, and blocked-agent alerts remain reviewable.

---

## P0 — Declarative Interactive Artifact / Dashboard Composition

**Target modules:** `ui/artifact-model.js` (pure JS validator & link-bus resolver), `ui/artifact.js` (GPUI renderer & controller), CLI registry component `artifact`.
**Specification:** [docs/SCHEMA.md](docs/SCHEMA.md)

Deliver an **allowlisted, portable JSON document format** (zero executable scripts) that lets an agent or mod render rich, reopenable interactive reports and dashboards composed directly from native `herdr-ui` widgets.

- **Allowlisted block types:**
  - `markdown` and `image`
  - `metrics` (responsive KPI `StatCard` grids)
  - `table` (`DataTable`) and `tree_grid` (`TreeGrid`)
  - `chart` (`TimeSeries`, unified analytical `Plot`, or `Sparkline`)
  - `comparison` (`ComparisonMatrix`)
  - `flow` (read-only or interactive diagram)
  - `checklist` (interactive or read-only task list)
  - `form` (`StructuredForm`)
  - `tabs`, `master_detail`, and named responsive `dashboard` layouts
- **Pure-JS validator (`artifact-model.js`):**
  - Validates envelope, block schemas, dataset references, link targets, reserved keys, nesting depth, and size bounds.
  - Produces structured, path-addressed validation errors and warnings.
  - Provides safe themed fallbacks for unknown future block types when rendering in non-strict mode.
- **Cross-block linking & Widget API:**
  - Declarative `links` connecting row selection, chart inspection, and node selection across blocks.
  - Document- and block-level Widget API targets with `if_revision` conflict detection and `workbench.ui.*` state snapshots.
- **Verification:** 100% Node unit-test coverage of `artifact-model.js` plus native `herdr-app check` verification.

---

## P1 — High-Priority Advanced Widgets

Each widget will ship with a pure-JS `*-model.js` (100% unit-testable under `node --test`), a native GPUI controller & `View` wrapper, a showcase section in `mods/herdr-ui/main.js`, and a CLI registry entry in `bin/herdr-ui.mjs`.

| Widget | Target Files | Capabilities | Primary Herdr Use Cases |
| --- | --- | --- | --- |
| **`TreeGrid`** | `ui/tree-grid-model.js`, `ui/tree-grid.js` | Hierarchical expandable/collapsible rows, multiple aligned columns, indentation guides, sort & filter preserving ancestors, keyboard Left/Right expand/collapse & Up/Down navigation | Agent/sub-agent execution trees, test suites, repository trees, nested task hierarchies |
| **`Gantt / Execution Timeline`** | `ui/timeline-gantt-model.js`, `ui/timeline-gantt.js` | Horizontal time intervals, parallel tracks/lanes, milestone markers, semantic status coloring, zoom/pan, hover & keyboard inspection | Agent runs, council rounds, CI/CD pipeline stages, project schedules |
| **`StructuredForm`** | `ui/structured-form-model.js`, `ui/structured-form.js` | Schema-driven typed fields built on `ui/forms.js`, sync & async validation, conditional sections (`visible_when`), dirty/draft/review/approved lifecycle, structured JSON submission | Agent clarifications, configuration editors, human-in-the-loop review & approval gates |
| **`MasterDetail` Inspector** | `ui/master-detail-model.js`, `ui/master-detail.js` | Reusable split/stacked binding between a selectable list/table/tree and a typed detail inspector; automatically switches between side-by-side (`>640 px`) and stacked/drill-in (`340–640 px`) | Pipelines, agent runs, interactive reports, test failures |
| **`ComparisonMatrix`** | `ui/comparison-matrix-model.js`, `ui/comparison-matrix.js` | Side-by-side alternatives vs. criteria grid with numeric scores, badges/checkmarks, automatic disagreement highlighting, expandable evidence cells, and recommended-option callout | Small Council findings, model benchmarks, architecture trade-off reviews |

---

## P1 — Analytical Visualizations (Single Shared Chart Engine)

> **Architectural Rule:** Do **not** build separate chart engines per visualization type. Extend our shared chart geometry/model engine — porting and unifying the gallery's proven `plot-model.js` / `plot.js` foundation (`bar`, `stacked`, `horizontal`, `combo`, `donut`, `scatter`, `heatmap`, `radar`) with `ui/model.js` and `ui/sparkline-model.js`.

All analytical visualizations will share one axis/tick calculator, value formatter (`number`, `percent`, `duration`, custom units), theme palette (`ansi4`, `ansi6`, `ansi2`, `ansi3`, `ansi5`, `ansi1`), hover & keyboard inspection (`←`/`→`/`↑`/`↓`/`Home`/`End`/`Enter`/`Esc`), legend toggling, reference lines/bands, CSV/JSON data export, async state framing, and Agent Widget API conventions.

| Visualization | Engine Status | Primary Herdr Use Cases |
| --- | --- | --- |
| **Grouped & stacked bar chart** (incl. signed stacks & horizontal ranking) | Port & unify from gallery `plot-model.js` / `plot.js` | Agent/model comparisons, pipeline results, signed capacity deltas |
| **Heatmap** | Port & unify from gallery `plot-model.js` / `plot.js` | Test failure matrices, activity density, latency/performance hotspots |
| **Scatter / bubble plot** | Port & unify from gallery `plot-model.js` / `plot.js` | Cost vs. quality, latency vs. throughput, duration vs. memory |
| **Histogram** | Extend shared engine (binning model + bar geometry) | Response-time distributions, agent step durations |
| **Waterfall chart** | Extend shared engine (cumulative bridge geometry) | Token/cost breakdowns, latency stage contributions |
| **Treemap** | Extend shared engine (squarified layout geometry) | Repository size, code distribution, disk utilization |
| **Full-size box plot** | Promote `sparkline-model.js` quantile/IQR math to full-axis `PlotController` | Benchmark distributions, p25/median/p75 & outlier comparisons |

Existing gallery patterns (`combo` bar+line, `donut`, `radar`) will also be preserved in the unified `ui/plot-model.js` + `ui/plot.js` module.

---

## P2 — Flow / Graph Widget Upgrades

**Target modules:** `ui/flow-model.js`, `ui/flow.js`, CLI registry component `flow`.

Port and enhance the gallery's interactive flow editor (`flow-model.js` / `flow.js`) into `herdr-ui`, keeping graph **visualization strictly decoupled from workflow execution**:

- **Automatic hierarchical & layered layout:** Sugiyama-style layered and tree auto-layout algorithms in pure JS (`flow-model.js`) so agent-generated graphs render cleanly without hand-authored coordinates.
- **Collapsible groups & nested subgraphs:** group nodes into collapsible containers with summarized edges when collapsed.
- **Read-only graph mode:** hide edit chrome (add/delete/connect/label inputs) while retaining pan, zoom, fit, search, hover, and node selection — ideal for embedded Interactive Artifacts.
- **Multi-node selection & node resizing:** marquee/shift selection, batch movement, and per-node width/height beyond the gallery's fixed `180×86` size.
- **Search & focus-on-node:** keyboard search bar that pans/zooms the viewport to matching nodes.
- **Portable JSON graph import/export:** versioned schema validation aligned with `docs/SCHEMA.md` `flow` blocks.
- **Dependency & critical-path highlighting:** highlight upstream/downstream dependencies and longest/critical execution paths on selection.

---

## Recommended Delivery Sequence

Aligned with the Small Council implementation sequence:

| Phase | Milestone | Primary Value |
| --- | --- | --- |
| **Phase 1 (Complete)** | Standalone `herdr-ui` repo, CLI (`list`/`init`/`add`/`diff`/`update`), companion `herdr-ui-toast`, core/forms/composites/sparklines, architecture & schema specs | Portable, zero-dependency native GPUI library ready for any mod |
| **Phase 2A (P0)** | `ui/artifact-model.js` + `ui/artifact.js` + cross-widget `link-bus.js` + async state primitives | Agents produce reopenable interactive reports & dashboards beside the conversation |
| **Phase 2B (Infra)** | Live-first monitoring defaults, `DataTable` column filters / grouping / CSV-JSON export, persistent view state | Upgrades every existing table, chart, and Mission Control view |
| **Phase 2C (P1 Widgets)** | `TreeGrid`, `Gantt / Execution Timeline`, `StructuredForm`, `MasterDetail`, `ComparisonMatrix` | Unlocks agent hierarchy inspection, council comparisons, and human approval flows |
| **Phase 2D (P1 Charts)** | Unified `ui/plot-model.js` + `ui/plot.js` covering bar, stacked, heatmap, scatter, histogram, waterfall, treemap, full-size box plot | Full analytical visualization suite on a single chart engine |
| **Phase 2E (P2 Graph)** | `ui/flow-model.js` + `ui/flow.js` with auto-layout, read-only mode, collapsible subgraphs, search, and critical-path highlighting | Architecture diagrams, task dependencies, and agent workflow graphs |

---

## Related Documentation

- [README.md](README.md) — Quickstart, CLI reference, and current component catalog
- [RECIPE.md](RECIPE.md) — Copy-paste recipes for every component tier
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Sandbox rules, `theme()` contract, responsive 340–900 px rules, `scopeUI`, and Widget API protocol
- [docs/SCHEMA.md](docs/SCHEMA.md) — Phase 2 P0 Declarative Interactive Artifact / Dashboard JSON specification
