# Interactive Artifact & Dashboard JSON Schema (`schema_version: 1`)

This specification defines the **allowlisted declarative document schema** implemented in `gallery/mods/herdr-ui/ui/artifact-model.js` (`ARTIFACT_SCHEMA_VERSION = 1`, `ALLOWLISTED_BLOCK_TYPES`, `validateArtifact` / `validateArtifactDocument` / `parseArtifact`, `ArtifactController`) and rendered natively in `mods/herdr-ui/ui/artifact.js` (`ArtifactHost`, `ArtifactView`, `DEFAULT_BLOCK_RENDERERS`, `renderUnknownBlockFallback`).

An Interactive Artifact is a portable, reopenable JSON document that an agent or mod writes to disk (or passes via the Native Widget API) and renders natively in Herdr Desktop using `herdr-ui` GPUI components.

---

## 1. Design Principles & Security Invariants

1. **Zero arbitrary executable code:** Documents contain only declarative JSON data and allowlisted block types. No JavaScript expressions, template evals, raw HTML/CSS, event-handler strings, shell commands, or network fetches are permitted.
2. **Strict schema validation:** Every envelope and block object enforces allowlisted keys (`additionalProperties: false` at schema level) and rejects prototype-pollution keys (`__proto__`, `constructor`, `prototype`).
3. **Portable & reopenable:** Every document carries its own datasets (or explicit read-only source metadata) so reopening an artifact in a later session reproduces the full interactive report without losing data.
4. **Responsive by default:** Layout presets and blocks adapt across Herdr's 340–900 logical px right panel without requiring authors to hardcode pixel coordinates.
5. **Safe forward compatibility:** Unknown block types degrade to a safe, themed fallback card in render mode instead of crashing the panel.
6. **Agent-native interoperability:** Every block has a stable `id`, exposes state under `workbench.ui.*`, participates in declarative cross-block selection/filtering, and integrates with the Widget API's `if_revision` / receipt protocol.

---

## 2. Document Envelope

Top-level JSON object:

| Field | Type | Required | Constraints / Description |
| --- | --- | --- | --- |
| `schema_version` | `integer` | Yes | Must be `1`. |
| `id` | `string` | Yes | Stable artifact ID matching `/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/`. |
| `title` | `string` | Yes | Non-empty document title (max 160 chars). |
| `subtitle` | `string` | No | Optional summary line (max 320 chars). |
| `kind` | `string` | No | `"report"` \| `"dashboard"` \| `"review"` \| `"comparison"` \| `"runbook"` (default `"report"`). |
| `created_at` | `string` \| `number` | No | ISO-8601 timestamp or epoch ms. |
| `updated_at` | `string` \| `number` | No | ISO-8601 timestamp or epoch ms. |
| `author` | `object` | No | `{ name: string, role?: "agent" \| "user" \| "system", model?: string }`. |
| `source` | `object` | No | Provenance & freshness: `{ mode: "live" \| "snapshot" \| "sample", label?: string, updated_at?: string \| number, stale_after_ms?: integer }`. |
| `layout` | `object` | No | Root layout hints: `{ preset?: "stack" \| "dashboard", max_width?: number, gap?: number }` (default `"stack"`, gap `12`). |
| `datasets` | `object` | No | Map of named shared datasets (`Record<string, object[]>`, max 16 datasets) referenced via `dataset: "<name>"` inside `table`, `chart`, or `tree_grid` blocks to avoid duplicating rows. |
| `links` | `array` | No | Cross-block linked selection & filter rules (Section 6). |
| `blocks` | `array` | Yes | Ordered array of 1–128 allowlisted block objects. |
| `metadata` | `object` | No | Plain JSON metadata (e.g., `space`, `repo`, `commit`, `review_id`, `tags`). Must never contain secrets or credentials. |

### Common Block Properties
Every block object shares these base fields:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | Yes | Unique across the entire document (`/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/`). |
| `type` | `string` | Yes | One of the 13 allowlisted block types below. |
| `title` | `string` | No | Optional card/section heading (max 160 chars). |
| `subtitle` | `string` | No | Optional secondary description (max 320 chars). |
| `state` | `object` | No | Optional async state override: `{ status: "loading" \| "warming-up" \| "ready" \| "empty" \| "stale" \| "error", message?: string, source?: "live" \| "snapshot" \| "sample", updated_at?: string \| number }`. |
| `fallback_text` | `string` | No | Plain-text summary shown if a host does not yet support the block type or when exporting plain text. |
| `span` | `integer` | No | Optional grid span (`1` or `2`) when nested inside a `dashboard` block; ignored below `480 px`. |

---

## 3. Allowlisted Block Types

### 3.1 `markdown`
Renders structured narrative content using native GPUI typography, lists, callouts, and `CodeBlock` (no raw HTML passthrough).

```json
{
  "id": "exec-summary",
  "type": "markdown",
  "title": "Executive Summary",
  "content": "P95 latency dropped **23%** after enabling connection pooling.\n\n- Eliminated TLS handshake churn\n- Reduced worker CPU by 14%"
}
```
- `content` (`string`, required, max 32,000 chars): CommonMark subset (headings, paragraphs, bold/italic/code spans, lists, blockquotes, fenced code blocks, horizontal rules).

---

### 3.2 `image`
Displays a local mod or artifact asset via native `gpui-kit` `image()`. Remote URLs are disallowed by default to preserve sandbox/offline guarantees.

```json
{
  "id": "flamegraph-shot",
  "type": "image",
  "src": "artifacts/assets/flamegraph-p95.png",
  "alt": "CPU flamegraph showing reduced TLS overhead",
  "caption": "Captured after pooling rollout (2m sample)",
  "max_height": 280
}
```
- `src` (`string`, required): Relative path (no `..` traversal, no `file://` or `http(s)://` unless host explicitly enables an allowlist).
- `alt` (`string`, required, non-empty): Accessible description.
- `caption` (`string`, optional), `max_height` (`number`, `48..800`, default `320`).

---

### 3.3 `metrics`
Renders a responsive grid of KPI `StatCard` components (1 column at `340–479 px`, 2 columns at `480–759 px`, up to `columns` at `760 px+`).

```json
{
  "id": "kpi-row",
  "type": "metrics",
  "columns": 3,
  "items": [
    {
      "id": "p95-latency",
      "title": "P95 Latency",
      "value": "142 ms",
      "comparison": "-23% vs baseline",
      "tone": "success",
      "badge": "Live",
      "sparkline": { "type": "area", "values": [188, 182, 176, 160, 149, 142], "unit": " ms" },
      "stats": [{ "label": "P50", "value": "48 ms" }, { "label": "P99", "value": "210 ms" }]
    }
  ]
}
```
- `items` (`array`, required, 1–12 items): `{ id, title, value, comparison?, description?, tone?, badge?, sparkline?, stats? }`.
- `tone`: `"neutral"` \| `"info"` \| `"success"` \| `"warning"` \| `"error"` \| `"working"` \| `"blocked"` \| `"done"`.
- `columns` (`integer`, `1..4`, default `2`).

---

### 3.4 `table`
Backed by `DataTableController` (`ui/composites.js`).

```json
{
  "id": "benchmark-table",
  "type": "table",
  "title": "Service Benchmarks",
  "dataset": "services",
  "columns": [
    { "key": "name", "label": "Service", "width": 160 },
    { "key": "status", "label": "Status", "type": "status", "width": 100 },
    { "key": "p95_ms", "label": "P95 (ms)", "type": "number", "width": 90, "aggregate": "avg" },
    { "key": "trend", "label": "Trend", "type": "sparkline", "width": 110, "sparkline": { "type": "line", "sortBy": "mean" } }
  ],
  "status_filters": ["all", "healthy", "degraded"],
  "status_key": "status",
  "page_size": 8,
  "selectable": true,
  "expandable": true,
  "exportable": true,
  "initial_sort": { "key": "p95_ms", "direction": "desc" }
}
```
- Data source: inline `rows` (`array`, max 10,000 objects, each with unique string `id`) **or** `dataset` (`string` referencing `envelope.datasets`).
- `columns` (`array`, required, 1–24): `{ key, label, type?: "text" | "number" | "duration" | "status" | "sparkline", width?, min?, max?, sortable?, filterable?, status_labels?, sparkline?, aggregate?: "count" | "sum" | "avg" | "min" | "max" }`.
- Optional: `search_keys`, `status_filters`, `status_key`, `group_by`, `page_size` (`1..100`), `selectable`, `expandable`, `exportable`, `initial_sort`.

---

### 3.5 `tree_grid`
Backed by `TreeGridController` / `TreeGrid` (`ui/tree-grid.js`, `ui/tree-grid-model.js`) for hierarchical multi-column inspection (agent/sub-agent trees, test suites, file trees, task hierarchies).

```json
{
  "id": "agent-tree",
  "type": "tree_grid",
  "title": "Swarm Execution Tree",
  "columns": [
    { "key": "name", "label": "Agent / Task", "width": 180 },
    { "key": "status", "label": "Status", "type": "status", "width": 95 },
    { "key": "duration", "label": "Elapsed", "type": "duration", "width": 85 }
  ],
  "nodes": [
    {
      "id": "coord",
      "cells": { "name": "coordinator", "status": "running", "duration": 64 },
      "expanded": true,
      "children": [
        { "id": "docs", "cells": { "name": "docs", "status": "done", "duration": 41 } },
        { "id": "verifier", "cells": { "name": "verifier", "status": "working", "duration": 18 } }
      ]
    }
  ],
  "selectable": true
}
```
- `columns` (`array`, required, 1–16): first column displays expand/collapse chevrons and indentation guides.
- `nodes` (`array`, required, max 2,000 total nodes, max tree depth 12): `{ id, cells, expanded?, badge?, details?, children? }`.

---

### 3.6 `chart`
Unified analytical visualization block backed by `TimeSeriesController` (`ui/composites.js`), `SparklineController` (`ui/sparkline.js`), or the unified `ChartController` / `AnalyticalChart` engine (`ui/charts.js`, `ui/charts-model.js`).

```json
{
  "id": "latency-series",
  "type": "chart",
  "title": "API Latency Over Time",
  "kind": "time_series",
  "unit": " ms",
  "default_mode": "area",
  "ranges": [5, 15, 60],
  "default_range": 15,
  "series": [
    { "id": "p50", "name": "P50", "color": "ansi4" },
    { "id": "p95", "name": "P95", "color": "ansi3" }
  ],
  "data": [
    { "time": 1765295100000, "p50": 54, "p95": 184 },
    { "time": 1765295400000, "p50": 48, "p95": 142 }
  ]
}
```
- `kind` (`string`, required):
  - `"time_series"` — epoch-ms ascending `data` (`time` + series keys, max 5,000 samples), optional `ranges`, `default_range`, `default_mode` (`"line"` \| `"area"`).
  - `"sparkline"` — `chart_type` from `SPARKLINE_TYPES` (`line`, `area`, `column`, `bar`, `winLoss`, `stackedColumn`, `bullet`, `pie`, `donut`, `boxPlot`), `values`, `height` (`20..120`).
  - `"plot"` — unified analytical `PlotController` types (`chart_type`: `"bar"` \| `"stacked"` \| `"horizontal"` \| `"combo"` \| `"donut"` \| `"scatter"` \| `"heatmap"` \| `"radar"` \| `"histogram"` \| `"waterfall"` \| `"treemap"` \| `"box_plot"`), `data` or `dataset` (max 400 records), `series` (max 8), `x_key`, `y_key`, `value_key`, `size_key`, `domain`, `x_domain`, `reference_lines` (max 8), `reference_band`, `height` (`160..600`).
- Common formatting fields: `unit` (max 24 chars), `value_format` (`"number"` \| `"percent"` \| `"duration"`), `decimals` (`0..4`), `colors` (theme keys or `#RRGGBB` hex, max 24), `exportable` (`boolean`).

---

### 3.7 `comparison`
Backed by `ComparisonMatrixController` / `ComparisonMatrix` (`ui/comparison-matrix.js`, `ui/comparison-matrix-model.js`) for multi-option reviews, model benchmarks, and architecture trade-offs.

```json
{
  "id": "option-matrix",
  "type": "comparison",
  "title": "Architecture Options",
  "recommended_option_id": "opt-native",
  "highlight_disagreements": true,
  "options": [
    { "id": "opt-native", "label": "Native GPUI Schema", "subtitle": "Zero webview" },
    { "id": "opt-webview", "label": "Embedded Webview", "subtitle": "HTML/JS bundle" }
  ],
  "criteria": [
    { "id": "perf", "label": "Render Latency", "weight": 2 },
    { "id": "sandbox", "label": "Sandbox Safety", "weight": 3 }
  ],
  "cells": [
    { "option_id": "opt-native", "criterion_id": "perf", "value": "Pass", "score": 95, "tone": "success", "evidence": "Direct GPUI path painting; 0ms bridge overhead." },
    { "option_id": "opt-webview", "criterion_id": "perf", "value": "Warn", "score": 60, "tone": "warning", "evidence": "Requires IPC serialization per frame." }
  ]
}
```
- `options` (`array`, 2–8), `criteria` (`array`, 1–32), `cells` (`array` referencing valid `option_id` + `criterion_id` with `value`, optional `score`, `tone`, `badge`, `evidence`, `disagreed`).
- Optional: `recommended_option_id`, `highlight_disagreements` (`boolean`), `summary` (`string`).

---

### 3.8 `flow`
Backed by `FlowGraphController` / `FlowGraph` (`ui/flow.js`) and `FlowController` (`ui/flow-model.js`). Strictly visualization — graph interactions never execute workflows or shell commands.

```json
{
  "id": "arch-flow",
  "type": "flow",
  "title": "Request Pipeline",
  "mode": "readonly",
  "layout": "layered",
  "show_minimap": false,
  "nodes": [
    { "id": "ingress", "label": "Edge Gateway", "type": "source", "status": "done" },
    { "id": "pool", "label": "Conn Pool", "type": "action", "status": "running" },
    { "id": "db", "label": "Primary DB", "type": "output", "status": "done" }
  ],
  "edges": [
    { "id": "e1", "source": "ingress", "target": "pool", "label": "TLS reused" },
    { "id": "e2", "source": "pool", "target": "db", "label": "12 ms" }
  ],
  "highlight_path": ["ingress", "pool", "db"]
}
```
- `mode`: `"readonly"` (default in artifacts) \| `"interactive"`.
- `layout`: `"layered"` \| `"hierarchical"` \| `"manual"` (manual requires finite `x`, `y` on every node).
- `nodes` (max 200): `{ id, label, type: "source" | "action" | "decision" | "output", status?: "idle" | "running" | "done" | "blocked", description?, group_id?, x?, y?, width?, height?, data? }`.
- `edges` (max 400): `{ id, source, target, label? }` (validated via `connectionError()` — no self-loops, no duplicate source→target edges, no connecting into `source` or out of `output`).
- Optional: `groups` (`[{ id, label, collapsed? }]`), `highlight_path` (`string[]`), `height` (`200..640`), `show_minimap` (`boolean`).

---

### 3.9 `checklist`
Interactive or read-only checklist with progress summary.

```json
{
  "id": "rollout-checks",
  "type": "checklist",
  "title": "Pre-Ship Verification",
  "editable": true,
  "items": [
    { "id": "c1", "label": "Run unit test suite", "checked": true, "owner": "verifier", "status": "done" },
    { "id": "c2", "label": "Confirm staging P95 < 150 ms", "checked": false, "owner": "you", "due": "2026-12-10" }
  ]
}
```
- `items` (`array`, 1–100): `{ id, label, description?, checked: boolean, owner?, status?, due?, disabled? }`.
- `editable` (`boolean`, default `true`).

---

### 3.10 `form`
Backed by `StructuredFormController` / `StructuredForm` (`ui/structured-form.js`, `ui/structured-form-model.js`) and `validateField` (`ui/forms-model.js`) for agent questions, configuration, and human approval gates.

```json
{
  "id": "deploy-approval",
  "type": "form",
  "title": "Rollout Approval",
  "mode": "review",
  "submit_label": "Approve rollout",
  "fields": [
    {
      "id": "target_env",
      "type": "select",
      "label": "Target Environment",
      "value": "staging",
      "options": [{ "value": "staging", "label": "Staging" }, { "value": "prod", "label": "Production" }],
      "rules": { "required": true, "oneOf": ["staging", "prod"] }
    },
    {
      "id": "change_ticket",
      "type": "text",
      "label": "Change Ticket",
      "placeholder": "CHG-1234",
      "visible_when": { "field": "target_env", "equals": "prod" },
      "rules": { "required": "Ticket required for production.", "pattern": "^CHG-[0-9]+$" }
    },
    {
      "id": "confirmed",
      "type": "checkbox",
      "label": "I reviewed the benchmark deltas",
      "value": false,
      "rules": { "required": "Confirmation is required." }
    }
  ]
}
```
- Field `type`: `"text"` \| `"textarea"` \| `"number"` \| `"checkbox"` \| `"switch"` \| `"select"` \| `"combobox"` \| `"radio"` \| `"segmented"`.
- Declarative `rules` (no JS functions): `{ required?: boolean | string, minLength?, maxLength?, min?, max?, pattern?: string, oneOf?: array }`.
- Conditional visibility `visible_when` (declarative predicate only): `{ field: string, equals?: any, not_equals?: any, in?: array }`.
- `mode`: `"draft"` \| `"review"` \| `"approved"` \| `"readonly"`.

---

### 3.11 `tabs`
Backed by `TabStripController` (`ui/composites.js`).

```json
{
  "id": "report-tabs",
  "type": "tabs",
  "variant": "underline",
  "default_tab": "overview",
  "tabs": [
    { "id": "overview", "label": "Overview", "icon": "activity", "blocks": [ /* child blocks */ ] },
    { "id": "raw", "label": "Benchmarks", "badge": "12", "blocks": [ /* child blocks */ ] }
  ]
}
```
- `tabs` (`array`, 1–8): `{ id, label, icon?, badge?, disabled?, blocks: Block[] }`.
- `variant`: `"pill"` \| `"underline"` (default `"pill"`).

---

### 3.12 `master_detail`
Backed by `MasterDetailController` / `MasterDetail` (`ui/master-detail.js`, `ui/master-detail-model.js`). Switches automatically between side-by-side (`>640 px`) and stacked/drill-in (`340–640 px`).

```json
{
  "id": "service-inspector",
  "type": "master_detail",
  "split_ratio": 0.55,
  "master_block_id": "benchmark-table",
  "empty_message": "Select a service row to inspect details.",
  "detail": {
    "title_field": "name",
    "subtitle_field": "region",
    "status_field": "status",
    "fields": [
      { "key": "version", "label": "Version", "mono": true },
      { "key": "replicas", "label": "Replicas" },
      { "key": "summary", "label": "Summary" }
    ]
  }
}
```
- Either references an inline `master` block (`table` | `tree_grid` | `checklist`) or binds to `master_block_id`.
- `detail`: declarative field/block projection (`title_field`, `subtitle_field`, `status_field`, `fields`, optional nested `blocks`).

---

### 3.13 `dashboard`
Named responsive container composing child blocks cleanly from 340 px to 900 px+.

```json
{
  "id": "perf-dashboard",
  "type": "dashboard",
  "preset": "kpi_top",
  "gap": 12,
  "blocks": [ /* child blocks with optional span: 1 | 2 */ ]
}
```
- `preset`: `"stack"` \| `"split_2"` \| `"kpi_top"` \| `"sidebar_detail"` \| `"grid"`.
- Below `480 logical px`, all multi-column presets collapse deterministically to a single vertical column in document order.

---

## 4. Pure-JS Validator Contract (`ui/artifact-model.js`)

`ui/artifact-model.js` has **zero GPUI or Herdr host imports** and runs identically in Node tests and inside Herdr mods.

### Public API

```js
/**
 * Validate and normalize an untrusted artifact JSON value.
 * Never throws; returns a deterministic validation result.
 * `validateArtifactDocument` is exported as an alias of `validateArtifact`.
 */
export function validateArtifact(input, options = {})
export const validateArtifactDocument = validateArtifact;
// options: { strict?: boolean (default false), allowUnknownBlocks?: boolean, maxDepth?: number (default 6), maxBlocks?: number (default 128) }
// returns: {
//   ok: boolean,             // true iff errors.length === 0
//   valid: boolean,          // alias of ok
//   artifact: object|null,   // deep-cloned normalized document (null if envelope invalid or ok === false)
//   normalized: object|null, // alias of artifact
//   errors: Array<Issue>,    // fatal schema/referential errors (with JSON pointer paths like #/blocks/0/...)
//   warnings: Array<Issue>,  // non-fatal notices (e.g., unknown block normalized to kind: "unknown_block_fallback")
// }

/** Strict wrapper that throws an ArtifactValidationError if !result.ok. */
export function parseArtifact(input, options = {})
```

### Issue Object Shape

```json
{
  "code": "INVALID_LINK_TARGET",
  "path": "links[0].target_block",
  "message": "Target block \"missing-table\" does not exist in this artifact.",
  "block_id": "latency-series",
  "severity": "error"
}
```

### Standard Validation Error Codes

| Code | Trigger |
| --- | --- |
| `INVALID_ENVELOPE` | Root is not a plain object, missing required envelope fields, or contains unknown top-level keys. |
| `UNSUPPORTED_SCHEMA_VERSION` | `schema_version !== 1`. |
| `RESERVED_KEY` | Any object in the document contains `__proto__`, `constructor`, or `prototype`. |
| `DUPLICATE_BLOCK_ID` | Two blocks anywhere in the tree share the same `id`. |
| `UNKNOWN_BLOCK_TYPE` | Block `type` is not in the 13 allowlisted types (`error` when `strict: true`; `warning` + fallback normalization when `strict: false`). |
| `INVALID_FIELD` | Field type, enum, range, regex pattern, or required constraint failed. |
| `INVALID_DATASET_REF` | `dataset` references a key missing from `envelope.datasets`. |
| `INVALID_LINK_TARGET` | Link references a missing `source_block` or `target_block`, or introduces a link cycle. |
| `NESTING_DEPTH_EXCEEDED` | Container nesting (`tabs`, `dashboard`, `master_detail`) exceeds `maxDepth` (default `6`). |
| `SIZE_LIMIT_EXCEEDED` | Exceeds block count (`128`), table rows (`10,000`), plot records (`400`), time-series samples (`5,000`), or flow node/edge limits. |
| `UNSAFE_ASSET_PATH` | `image.src` contains `..` traversal or a disallowed URL scheme. |

---

## 5. Safe Unknown-Block Fallbacks

When `validateArtifact(doc, { strict: false })` encounters an unrecognized block type (for example, a document produced by a newer agent targeting a future widget):

1. Validation records a `warning` (`code: "UNKNOWN_BLOCK_TYPE"`, `severity: "warning"`) while keeping `ok: true` provided the block has a valid `id` and no reserved keys.
2. `ui/artifact.js` renders a themed fallback `Card` containing:
   - An `Alert` (`variant: "warning"`) stating `Unsupported block type "<type>" (id: <id>)`.
   - The block's `fallback_text` if provided.
   - A collapsible read-only `CodeBlock` displaying the sanitized JSON payload so the user never loses data.
3. Unknown blocks never throw, never block sibling blocks from rendering, and never execute content.

---

## 6. Cross-Block Linked Selection & Filter Bus

Artifacts declare interactive relationships between blocks in the top-level `links` array:

```json
{
  "links": [
    {
      "id": "link-service-chart",
      "source_block": "benchmark-table",
      "event": "select_row",
      "target_block": "latency-series",
      "action": "filter",
      "field_map": { "id": "service_id" }
    },
    {
      "id": "link-node-table",
      "source_block": "arch-flow",
      "event": "select_node",
      "target_block": "benchmark-table",
      "action": "highlight",
      "field_map": { "id": "id" }
    }
  ]
}
```

| Field | Allowed Values |
| --- | --- |
| `event` | `"select_row"` \| `"inspect_point"` \| `"select_node"` \| `"filter_change"` |
| `action` | `"filter"` \| `"highlight"` \| `"inspect"` \| `"select"` |
| `field_map` | Plain `Record<string, string>` mapping source record key → target field/series key |

**Runtime guarantees:**
- **Cycle prevention:** `validateArtifact()` rejects cyclic `links` graphs at load time (`INVALID_LINK_TARGET`), and the runtime bus tracks a monotonic propagation token per event so a programmatic update never re-triggers its origin.
- **Clearability:** Active cross-block filters show a dismissible `Badge` on the affected target block and can be cleared individually or globally (`link.clear`).

---

## 7. Widget API & `workbench.ui.*` Integration

`ArtifactController` (`ui/artifact-model.js`) and `ArtifactHost` / `ArtifactView` (`ui/artifact.js`) integrate cleanly with Herdr's Native Widget API (`docs/ARCHITECTURE.md#6-agent-widget-api-protocol`), `DataStateView` / `FreshnessBadge` (`ui/data.js`), and opt-in `scopeUI`:

### State Exposure (`workbench.ui.<mod>.artifact.<id>`)
```json
{
  "mounted": true,
  "id": "perf-report-2026-12",
  "schema_version": 1,
  "title": "API Pooling Performance Analysis",
  "active_links": [{ "link_id": "link-service-chart", "value": "svc-gateway" }],
  "blocks": {
    "benchmark-table": { "type": "table", "selected_row_ids": ["svc-gateway"], "filtered_count": 4 },
    "latency-series": { "type": "chart", "inspected_index": 12, "active_series": ["p50", "p95"] },
    "rollout-checks": { "type": "checklist", "checked_ids": ["c1"], "total": 2 }
  }
}
```

### Widget API Actions (`ArtifactController.dispatchAction`, `target: "artifact.<id>"`)
All mutations require `if_revision` from a fresh `get`, check `busy()`, verify `context.space`, execute synchronously, and cache up to 16 idempotent receipts:

| Action | Arguments | Behavior |
| --- | --- | --- |
| `document.set` | `{ document }` | Validates full document via `parseArtifact()`, replaces blocks atomically, resets broken links. |
| `block.patch` | `{ block_id, patch }` | Validates and updates a single block's data/state (`rows`, `data`, `state`, `title`) without resetting unrelated blocks' scroll/tab state. |
| `block.select` | `{ block_id, ids }` | Programmatically selects row/node/tab IDs and fires declarative `links`. |
| `link.clear` | `{ link_id? }` | Clears one or all active cross-block filters/selections. |
| `checklist.toggle` | `{ block_id, item_id, checked }` | Toggles an editable checklist item. |
| `form.set` | `{ block_id, values }` | Updates draft field values and runs declarative `validateField` checks. |
| `form.submit` | `{ block_id }` | Validates all visible fields; transitions `review` → `approved` if valid (or returns `INVALID_ARGUMENT` with per-field errors). |
| `view.set` | `{ block_id, view }` | Updates non-destructive view state (active tab, sort, page, hidden series, chart range). |

---

## 8. Concrete JSON Examples

### Example 1: Performance Analysis Report (Metrics + Chart + Table + Flow + Linked Selection)

```json
{
  "schema_version": 1,
  "id": "perf-pooling-analysis",
  "title": "Connection Pooling Performance Analysis",
  "subtitle": "Before/after rollout across eu-central-1 services",
  "kind": "report",
  "updated_at": "2026-12-09T15:00:00Z",
  "author": { "name": "Perf Investigator", "role": "agent" },
  "source": { "mode": "snapshot", "label": "Prometheus 15m window", "updated_at": "2026-12-09T15:00:00Z" },
  "datasets": {
    "services": [
      { "id": "svc-gateway", "name": "Edge Gateway", "status": "healthy", "p95_ms": 42, "delta": "-31%", "trend": [64, 61, 55, 48, 44, 42] },
      { "id": "svc-indexer", "name": "Search Indexer", "status": "degraded", "p95_ms": 142, "delta": "-18%", "trend": [174, 170, 162, 155, 146, 142] },
      { "id": "svc-billing", "name": "Billing Worker", "status": "healthy", "p95_ms": 68, "delta": "-24%", "trend": [90, 88, 82, 74, 70, 68] }
    ]
  },
  "links": [
    {
      "id": "table-highlights-flow",
      "source_block": "svc-table",
      "event": "select_row",
      "target_block": "request-flow",
      "action": "select",
      "field_map": { "id": "id" }
    }
  ],
  "blocks": [
    {
      "id": "summary",
      "type": "markdown",
      "content": "Enabling HTTP/2 keep-alive pooling cut **P95 latency by 23%** across core services. `Search Indexer` remains elevated during segment compaction."
    },
    {
      "id": "headline-kpis",
      "type": "metrics",
      "columns": 2,
      "items": [
        { "id": "kpi-p95", "title": "Fleet P95 Latency", "value": "142 ms", "comparison": "-23%", "tone": "success", "badge": "Improved" },
        { "id": "kpi-err", "title": "Error Rate", "value": "0.08%", "comparison": "-0.04%", "tone": "info", "badge": "Within SLO" }
      ]
    },
    {
      "id": "latency-chart",
      "type": "chart",
      "title": "Latency Breakdown by Service",
      "kind": "plot",
      "chart_type": "horizontal",
      "dataset": "services",
      "x_key": "name",
      "series": [{ "id": "p95_ms", "name": "P95 Latency", "color": "ansi4" }],
      "unit": " ms",
      "reference_lines": [{ "value": 120, "label": "SLO Budget", "color": "ansi3" }],
      "height": 220
    },
    {
      "id": "svc-table",
      "type": "table",
      "title": "Service Breakdown",
      "dataset": "services",
      "columns": [
        { "key": "name", "label": "Service", "width": 150 },
        { "key": "status", "label": "Status", "type": "status", "width": 95 },
        { "key": "p95_ms", "label": "P95 (ms)", "type": "number", "width": 80, "aggregate": "avg" },
        { "key": "trend", "label": "Trend", "type": "sparkline", "width": 100, "sparkline": { "type": "area" } }
      ],
      "status_filters": ["all", "healthy", "degraded"],
      "selectable": true,
      "exportable": true
    },
    {
      "id": "request-flow",
      "type": "flow",
      "title": "Request Path",
      "mode": "readonly",
      "layout": "layered",
      "nodes": [
        { "id": "svc-gateway", "label": "Edge Gateway", "type": "source", "status": "done" },
        { "id": "svc-indexer", "label": "Search Indexer", "type": "action", "status": "blocked" },
        { "id": "svc-billing", "label": "Billing Worker", "type": "output", "status": "done" }
      ],
      "edges": [
        { "id": "e-gw-idx", "source": "svc-gateway", "target": "svc-indexer", "label": "142 ms" },
        { "id": "e-gw-bill", "source": "svc-gateway", "target": "svc-billing", "label": "68 ms" }
      ],
      "highlight_path": ["svc-gateway", "svc-indexer"]
    }
  ]
}
```

### Example 2: Architecture Decision & Human Approval Artifact

```json
{
  "schema_version": 1,
  "id": "chart-engine-review",
  "title": "Architecture Review: Shared Chart Engine",
  "kind": "comparison",
  "updated_at": "2026-12-09T15:10:00Z",
  "source": { "mode": "snapshot", "label": "Architecture Review Round 2" },
  "blocks": [
    {
      "id": "decision-tabs",
      "type": "tabs",
      "variant": "pill",
      "default_tab": "compare",
      "tabs": [
        {
          "id": "compare",
          "label": "Comparison",
          "icon": "layers",
          "blocks": [
            {
              "id": "engine-comparison",
              "type": "comparison",
              "title": "Chart Implementation Strategy",
              "recommended_option_id": "shared-engine",
              "highlight_disagreements": true,
              "options": [
                { "id": "shared-engine", "label": "Extend Shared Plot Engine" },
                { "id": "per-chart", "label": "Separate Widget Per Chart" }
              ],
              "criteria": [
                { "id": "consistency", "label": "Shared Inspection & Theme" },
                { "id": "maintenance", "label": "Maintenance Cost" }
              ],
              "cells": [
                { "option_id": "shared-engine", "criterion_id": "consistency", "value": "High", "score": 96, "tone": "success", "evidence": "Unified axis, tooltip, keyboard nav, and Widget API." },
                { "option_id": "per-chart", "criterion_id": "consistency", "value": "Low", "score": 45, "tone": "error", "evidence": "Duplicated hit-testing and formatting across 7 widgets." },
                { "option_id": "shared-engine", "criterion_id": "maintenance", "value": "Low", "score": 90, "tone": "success" },
                { "option_id": "per-chart", "criterion_id": "maintenance", "value": "High", "score": 40, "tone": "warning" }
              ]
            }
          ]
        },
        {
          "id": "signoff",
          "label": "Approval",
          "icon": "check",
          "blocks": [
            {
              "id": "prereq-checklist",
              "type": "checklist",
              "title": "Readiness Checklist",
              "items": [
                { "id": "chk-tests", "label": "Pure-JS plot-model unit tests pass", "checked": true },
                { "id": "chk-width", "label": "Verified at 340 px right-panel width", "checked": true }
              ]
            },
            {
              "id": "approval-form",
              "type": "form",
              "title": "Sign-Off Decision",
              "mode": "review",
              "submit_label": "Record Decision",
              "fields": [
                {
                  "id": "decision",
                  "type": "segmented",
                  "label": "Decision",
                  "value": "approve",
                  "options": [
                    { "value": "approve", "label": "Approve" },
                    { "value": "revise", "label": "Request changes" }
                  ],
                  "rules": { "required": true }
                },
                {
                  "id": "notes",
                  "type": "textarea",
                  "label": "Reviewer Notes",
                  "placeholder": "Optional rationale or follow-up constraints..."
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```
