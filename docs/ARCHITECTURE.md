# Herdr UI Architecture

This document specifies the runtime constraints, theming contract, responsive layout rules, lifecycle conventions, state-exposure protocol, Agent Widget API integration, and toast transport architecture for `herdr-ui`.

---

## 1. Herdr Mod Sandbox & Distribution Model

Herdr Desktop renders mods directly through native Rust/GPUI bindings exposed to JavaScript (`gpui-kit`, `gpui-base`, and `herdr`). Every design decision in `herdr-ui` respects the Herdr mod sandbox:

1. **Pure native GPUI only:** No HTML, CSS, DOM, React, webviews, or browser polyfills. Components return native GPUI elements (`div()`, `svg()`, `h_flex()`, `v_flex()`, `PathBuilder`, `Input`, `Table`, `Popover`, etc.).
2. **Zero runtime npm dependencies:** Both `mods/herdr-ui/` and `bin/herdr-ui.mjs` use only ES modules and Node built-ins (for CLI/tests) or Herdr runtime modules (`gpui-kit`, `gpui-base`, `herdr`).
3. **Zero JS timers (`setTimeout` / `setInterval`):** Animations use GPUI's native `.spin(ms)`, `.loop(prop, opts)`, and `.transition(prop, ms)`. Timed UI resets (such as `CopyButton` reverting `"Copied"` → `"Copy"`) use `cx.spawn(async cx => { await cx.sleep(ms); ... })`.
4. **No cross-mod `../` ES imports:** Herdr sandboxes every mod inside `~/.config/herdr-app/mods/<mod-name>/` (or `$HERDR_APP_HOME/mods/<mod-name>/`). A mod cannot import `../herdr-ui/ui/core.js`.
5. **CLI copy, stamp, and sync (`bin/herdr-ui.mjs`):**
   - `herdr-ui init <mod>` and `herdr-ui add <mod> <components...>` resolve the component dependency closure, copy the selected `.js` modules and `.svg` icons directly into `mods/<mod>/ui/`, and generate a local `mods/<mod>/ui/index.js` barrel.
   - `config.js` is automatically stamped during copy so `iconPrefix` becomes `"mods/<mod>/ui/icons"` and `modName` becomes `"<mod>"`, keeping icon paths valid even when a mod is cloned.
   - `mods/<mod>/ui/manifest.json` records SHA-256 digests of every installed file. `herdr-ui diff` classifies files as `clean`, `modified`, `outdated`, `modified+outdated`, or `missing`. `herdr-ui update` updates clean outdated files without overwriting local edits unless `--force` is passed.
6. **Pure-JS model separation:** Complex data, validation, geometry, graph layout, and keyboard-navigation logic lives in host-free `*-model.js` modules (`ui-state-model.js`, `data-model.js`, `forms-model.js`, `sparkline-model.js`, `model.js`, `tree-grid-model.js`, `timeline-gantt-model.js`, `structured-form-model.js`, `master-detail-model.js`, `comparison-matrix-model.js`, `charts-model.js`, `flow-model.js`, `artifact-model.js`) so unit tests run directly under `node --test` with zero GPUI mocks.
7. **`checking()` safety:** `herdr-app check` executes mod modules headlessly to verify imports and structure. Every side effect — shared-state publishing (`scopeUI`), background command loops (`cx.spawn`), `localStorage` access, `notify()`, and `openOverlay()` — is guarded with `if (checking()) return;`.

---

## 2. `theme()` Token Contract

Every component calls `theme()` from `"herdr"` inside `render(cx)` so light and dark theme switches take effect immediately without caching stale colors. Hardcoded hex colors are forbidden in library components.

| Category | Tokens | Usage |
| --- | --- | --- |
| **Surfaces** | `background`, `surface`, `raised`, `popover` | Card/table base (`background`), subtle inset/alert/empty panels (`surface`), pills/headers/tracks (`raised`), floating menus/tooltips/dialogs/toasts (`popover`) |
| **Typography** | `foreground`, `muted`, `dim`, `accent_foreground`, `solid_foreground` | Primary copy (`foreground`), secondary descriptions/labels (`muted`), axis ticks/shortcuts/hints (`dim`), text on accent/solid fills |
| **Borders & Controls** | `border`, `input`, `hover`, `selected`, `selection`, `accent`, `solid` | Structural dividers (`border`), form field outlines (`input`), pointer hover (`hover`), active selection (`selected`), chart brush range (`selection`), focus ring & active tab/indicator (`accent`), primary CTA fill (`solid`) |
| **Semantic & Chart Palette** | `ansi1`, `ansi2`, `ansi3`, `ansi4`, `ansi5`, `ansi6`, `working`, `blocked`, `done` | Error/danger/negative (`ansi1`/`blocked`), success/positive (`ansi2`/`done`), warning/target (`ansi3`/`working`), info/primary series (`ansi4`), secondary chart series (`ansi5`, `ansi6`) |

**Accessibility invariant:** Semantic status (alerts, badges, table statuses, toasts, chart series) must pair color with a second cue (icon, text label, dot/ring, or series name).

---

## 3. Responsive Design Rules (340–900 Logical px)

Herdr's Workbench right panel defaults to **420 logical px**, shrinks to **340 logical px**, and expands to **900 logical px** (or full overlay width). Components must never assume a desktop-wide viewport.

### Zoom-Safe Width Measurement
Always convert `on_size_change` dimensions to logical pixels before computing breakpoints or tooltip bounds:

```js
.on_size_change(({ width }, cx) => {
  const logical = width / settings().zoom;
  if (Math.abs((this.width ?? 0) - logical) > 0.5) {
    this.width = logical;
    cx.notify();
  }
})
```

### Breakpoint Guidelines

| Logical Width | Tier | Layout Behavior |
| --- | --- | --- |
| **340–479 px** | Compact (narrow right panel) | Single-column vertical stacks; `MasterDetail` uses stacked/drill-in mode; toolbars and filter chips `.flex_wrap()`; `DataTable` scrolls horizontally inside `overflow_x_scrollbar()`; chart tooltips clamp inside `[8, plotWidth - tooltipWidth - 8]`; square charts (`donut`, `radar`) cap height to `containerWidth - 32`. |
| **480–639 px** | Medium | 2-column KPI/metric grids; inline search + sort bars; compact tab labels with truncation. |
| **640–900 px+** | Wide | Side-by-side `MasterDetail` splits; multi-column dashboard layouts; full legend rows and wider table defaults. |

### Overflow Prevention Checklist
- Apply `.min_w(0)` on every flex child that contains text, inputs, or nested flex containers.
- Pair `.truncate()` with `.tooltip(fullText)` on constrained titles, table cells, and option labels.
- Use `.flex_wrap()` on button rows, filter pills, breadcrumbs, and chart legends.
- Never place fixed-width elements wider than `300 px` inside inline flows without `max_w_full()` or a scroll container.

---

## 4. Lifecycle (`UIHost`) & Multi-Instance Controller `id` Contract

### Single-Line Resource Cleanup (`UIHost`)
Native GPUI handles (`FocusHandle`, `InputState`, `TextareaState`, `ScrollHandle`) and stateful controllers must be released when a `View` closes. `UIHost` (`ui/lifecycle.js`) tracks all retained handles and child controllers and disposes them in reverse (LIFO) order:

```js
init(_props, cx) {
  this.ui = new UIHost();
  this.search = this.ui.track(InputState.new({ placeholder: "Filter..." }));
  this.table = this.ui.use(new DataTableController(), { id: "jobs", rows, columns }, cx);
}

close() {
  this.ui.dispose();
}
```

- `host.use(controller, props, cx)` calls `controller.init?.(props, cx)` and registers `controller` for disposal (`close()` or `release()`).
- `host.dispose()` continues releasing remaining handles even if an individual teardown throws.
- `host.close()` aliases `dispose()`, allowing nested `UIHost` instances.

### Multi-Instance Safe `id` Prefixing
GPUI identifies interactive elements, scroll containers, and popovers by string ID within a window. Every stateful controller (`DataTableController`, `TimeSeriesController`, `SparklineController`, `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`, `TabStripController`, `CommandPaletteController`, `DataSourceController`, `NotificationInboxController`, `TreeGridController`, `TimelineGanttController`, `StructuredFormController`, `MasterDetailController`, `ComparisonMatrixController`, `ChartController`, `FlowGraphController`, `ArtifactController` / `ArtifactHost`) requires or defaults an explicit `id` and prefixes **every** child element ID with `${this.id}-` (for example `${this.id}-row-${row.id}`, `${this.id}-spark-${row.id}-${col.key}`, `${this.id}-popover`).

- Multiple instances of the same controller coexist in one view as long as callers supply distinct `id` strings.
- Popover-backed controllers (`SelectController`, `ComboboxController`, `DropdownMenuController`, `CommandPaletteController`) construct their option lists **only while open**, keeping closed render trees minimal and avoiding hidden duplicate IDs.

---

## 5. Opt-In State Exposure (`scopeUI` / `exposeUI`)

Native UI interactions (clicks, selections, filters, hovered/pinned chart points, open menus) can be exposed continuously to agents via Herdr's atomic `~/.config/herdr-app/shared.json` store without polling or screenshots.

### Opt-In Publishing Contract (`ui/lifecycle.js` & `ui/ui-state-model.js`)
- Publishing is **off by default** (`expose: false`). Pass `{ expose: true }` (and optionally `{ scope: "custom.scope" }`) to any controller or call `scopeUI(scope, state, { expose: true })` directly.
- Default key resolution: `workbench.ui.<modName>.<scope>` (using `uiConfig().modName`, stamped per consumer mod by the CLI), or `workbench.ui.<options.scope>` when overridden.
- `scopeUI` is a no-op during `herdr-app check` (`checking() === true`).
- On `close()`, controllers publish `{ mounted: false }`, which preserves the last-known fields while marking the view unmounted.

### Deterministic Snapshot Envelope
`nextSnapshot()` (`ui/ui-state-model.js`) normalizes all values with `plainState()` (sorted object keys, finite numbers only, `Set` → array, `Map` → object, `Date` → ISO string, functions/native handles dropped) and skips writes when the serialized state is unchanged:

```json
{
  "schema_version": 1,
  "scope": "my-mod.table.jobs",
  "revision": 7,
  "updated_at": 1765296000000,
  "state": {
    "mounted": true,
    "id": "jobs",
    "query": "failed",
    "selected_row_ids": ["job-42"]
  },
  "changes": [
    {
      "revision": 7,
      "at": 1765296000000,
      "changed_paths": ["selected_row_ids"],
      "truncated": false
    }
  ]
}
```

- Retains the latest **24 revisions** in `changes`, recording up to **64 changed dot-paths** per revision (never storing previous input text or secrets).
- Agents inspect state read-only via `herdr-ui-state --list`, `herdr-ui-state --scope <name>`, or `herdr-ui-state --watch` (JSON Lines).
- **Visibility rule:** Snapshots survive restarts as last-known state and retained child views may remain `mounted: true` while hidden. Always inspect parent visibility (`panel_visible`, active section/tab, and window `context`) before assuming a snapshot is currently on screen.
- **Security rule:** Never expose credentials, tokens, or raw secret inputs. Masked password/OTP controls expose only their character length.

---

## 6. Agent Widget API Protocol

While `workbench.ui.*` provides passive, last-known state inspection, the **Native Widget API** (established in Herdr's Workbench gallery `WIDGET_API.md`, `widget-api.js`, and `widget-api-model.js`) provides **live acknowledged reads and validated mutations** over Herdr's existing local app socket — with no HTTP server, no extra permissions, and no shell execution.

`herdr-ui` adopts and extends this protocol directly through `WidgetApiController` / `createWidgetApi` (`ui/data-model.js`) and `ArtifactController.dispatchAction` (`ui/artifact-model.js`) so every widget (`DataTable`, `TreeGrid`, `TimelineGantt`, `StructuredForm`, `MasterDetail`, `ComparisonMatrix`, `AnalyticalChart`, `FlowGraph`, and `ArtifactView`) speaks one consistent contract.

### Transport & Discovery
- **Host identity:** Each live mod host creates a unique `instance` ID (`<owner>-<timestamp>-<rand>`) and publishes its descriptor under `workbench.widget_api.<instance>` in shared state.
- **Live discovery:** Sending `widget-discover:<id>` causes only currently running hosts to register into `workbench.widget_discovery.<id>` (excluding stale saved entries after hot reload).
- **Command dispatch:** Requests arrive via `nextCommand()` inside a `!checking()` `cx.spawn()` loop with prefix `widget-api:<url-encoded-json>` (bounded at `180,000` bytes per request).

### Request & Reply Envelope (`schema_version: 1`)
- **Operations (`op`):**
  - `list` — returns registered widget descriptors (`id`, `type`, `title`, and per-action JSON schemas).
  - `get` — performs a live synchronous `read()` of `target`, bumping `revision` if serialized state changed, and returns `{ target, revision, state, context }`.
  - `call` — validates `args` against the action's allowlisted JSON schema (rejecting unknown fields when `additionalProperties: false` and rejecting `__proto__`/`constructor`/`prototype`), verifies preconditions, executes synchronous `run(args, cx)`, and returns the post-mutation `{ target, revision, state, result? }`.

### Concurrency, Acknowledgements & Failure Codes

| Error Code | Meaning & Caller Behavior |
| --- | --- |
| `REVISION_REQUIRED` | Mutation omitted `if_revision`. Perform a fresh `get` first. |
| `CONFLICT` | `if_revision !== current.revision` (a user or another agent edited the widget between `get` and `call`). Re-read and reassess; never overwrite blindly. |
| `BUSY` | Active pointer drag, pending graph connection, or unsaved inline inspector edit (`w.busy?.() === true`). Wait for the user to finish, then re-read. |
| `CONTEXT_CHANGED` | Request `context.space` does not match the active Herdr space. Re-verify target context. |
| `EXPIRED` | `sent_at` differs from host clock by more than `30,000 ms`. Re-read before retrying. |
| `ID_REUSED` | Request `id` was already used with a different payload fingerprint. Generate a new request ID. |
| `INVALID_ARGUMENT` | Schema validation failed before any state mutation occurred. |
| `NOT_FOUND` | Unknown widget `target` or unknown `action`. |
| `ASYNC_UNSUPPORTED` | Action returned a Promise; actions must acknowledge synchronously (async work belongs in an explicit data-source adapter). |

### Idempotency & Timeouts
- Each host caches the **last 16 request receipts** keyed by request `id` + payload fingerprint. Replaying an identical request `id` returns the cached receipt without executing the mutation twice.
- A client timeout is **unconfirmed delivery** — neither success nor failure. Callers inspect `herdr-widgets receipt <REQUEST_ID>` before deciding whether to issue a new mutation. Never blindly auto-retry mutations.
- **Safety boundary:** Widget mutations only update component state/records. They never launch terminals, execute shell commands, or run workflow nodes.

---

## 7. Async States, Data-Source Adapters & Cross-Widget Linking

Implemented in `mods/herdr-ui/ui/data-model.js` (pure JS) and `mods/herdr-ui/ui/data.js` (native GPUI):

### Async State Envelope (`DATA_STATES`, `DataSourceController`, `DataStateView`)
Any data-backed widget or artifact block uses `createDataEnvelope` / `DataSourceController` (`createDataSource`) and renders consistent states via `DataStateView` (alias `AsyncStateContainer`) and `FreshnessBadge`:

```js
{
  status: "ready", // DATA_STATES: "loading" | "warming-up" | "ready" | "empty" | "stale" | "error"
  source: "live",  // DATA_SOURCES: "live" | "snapshot" | "sample"
  updatedAt: 1765296000000,
  staleAfterMs: 60000,
  message: "",     // optional warming-up / error / stale explanation
  isSample: false  // sample fixtures are strictly opt-in
}
```

- **Live-first rule:** `DataSourceController` defaults to `source: "live"` and `status: "warming-up"` until real observations arrive; sample datasets require explicit `{ isSample: true }`.
- **Zero JS timers:** Refresh is strictly pull-based (`refresh()` invoked by host events or user retry actions) with freshness evaluated via `computeFreshness()` / `formatAge()`.
- **`stale` preservation:** When a refresh fails after prior data loaded, `DataSourceController` retains the last-known dataset and transitions to `stale` alongside source/age metadata rather than blanking the panel.

### Cross-Widget Linking (`LinkBus`), View State (`ViewStateStore`) & `NotificationInbox`
- **Selection & filter bus (`LinkBus` / `createLinkBus(id)`):** Pub/sub coordinator (`publish`, `subscribe`, `select`, `filter`, `focus`, `clear`, `snapshot`) with self-echo and propagation-depth cycle guards. Wired into `DataTableController`, `MasterDetailModel`, and `ArtifactController` so selecting a row, inspecting a chart mark, or clicking a flow node updates linked views deterministically.
- **View state persistence (`ViewStateStore` / `createViewStateStore(id)`):** Serializable per-artifact/per-view preference helper (`get`, `set`, `patch`, `reset`, `serialize`, `hydrate`) keeping UI preferences separate from underlying datasets.
- **Notification inbox (`NotificationInboxController` / `NotificationInbox` / `NotificationInboxView`):** Bounded persistent toast/attention history (`push`, `markRead`, `markUnread`, `markAllRead`, `dismiss`, `clear`, `filter`, `unreadCount`, `countsByLevel`) designed for 340–900 px panels.

---

## 8. Companion Toast Transport (`mods/herdr-ui-toast`)

`ToastCenter` (`ui/toasts.js`) provides scoped notification ownership per mod/controller (`show`, `replace`, `dismiss`, `clear`, `close`) so one component cannot accidentally dismiss or replace another component's notifications.

### Transport Modes
1. **Default GPUI Window transport:** Falls back to `window.push_toast(options)` / `window.remove_toast(id)` when constructed without an explicit transport.
2. **Herdr UI Toast transport (`createToastTransport(config)`, alias `createWorkbenchToastTransport(config)`, or `ToastCenter.workbench(prefix, config)`):**
   - **Auto-expiring toasts (`timeout !== null`):** Routed to `herdr.notify({ title, body, level, timeout, icon?, action? })`.
   - **Persistent toasts (`timeout: null`):** Routed to `herdr.openOverlay({ mod, kind: "window", key: id, width, height, at, props })`, positioned in the bottom-right viewport corner adjusted for `settings().zoom`, and dismissed via `herdr.closeOverlay(id)`.
   - **Companion mod (`mods/herdr-ui-toast/`):** Renders semantic notifications for `info` (`ansi4`), `success` (`ansi2`), `warning` (`ansi3`), and `error` (`ansi1`) with bundled Lucide-style status SVGs (`info.svg`, `success.svg`, `warning.svg`, `error.svg`, `close.svg`), Escape-key dismissal, explicit close button, optional clickable `action` (`herdr.run(action.name, action.args)`), and `alert`/`status` accessibility roles.
   - Defaults to `mod: "herdr-ui-toast"` and accepts `{ mod: "workbench-toast" }` (or any custom toast mod name) via `config.mod`.
   - All transport calls guard `checking()` so `herdr-app check` never triggers notifications or opens overlay windows.

## Gallery installation and visibility

`bin/gallery.mjs` owns gallery installation; component copy/sync remains in
`bin/herdr-ui.mjs`. The installation includes three independent native mods:
`herdr-ui`, `herdr-ui-toast`, and `herdr-ui-launcher`. No Workbench imports are
needed. Name collisions allocate new names and stamp asset/transport references.

Before installation, each of the six gallery sections and both companion mods
is checked in a temporary directory using the installed native runtime. Managed
writes have original bytes, hashes and backups under `.herdr-ui/`. Local edits
block conflicting updates/removal. Uninstall restores pre-existing content and
keeps consumer mods/agent skills separate.

A compatible personal `panel`/`panel-body` composition gets a gallery child.
Shipped layouts are cloned first. Other layouts retain their tree beside a
standalone right panel. The launcher supplies native navigation when Workbench's
panel tabs are absent. Its palette action reveals the same panel. Layout IDs and
config are generated on the destination machine.

The CLI distinguishes copied files from an acknowledged rendered view. It sends
`<gallery-mod>.gallery-ready:<request-id>` after selecting/showing the panel and
waits for `workbench.ui.gallery.<gallery-mod>.state.request` to match. The gallery
publishes this snapshot after constructing its native element tree. A missing
acknowledgement produces an installed-but-not-ready result. Source-only checks
and persisted snapshots alone do not establish visible readiness.
