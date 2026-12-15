# Herdr UI

A standalone native GPUI component gallery and zero-dependency component registry for [Herdr](https://herdr.dev) Desktop — opening on the right side of your workspace with six interactive sections, live search, copyable snippets, and 293 named exports styled with semantic `theme()` tokens.

![Herdr UI](preview.png)

## What you see

Top to bottom inside a 520 px right panel (resizable from 340 px to 1200 px, separated from your workspace by a 1 px `border` divider):

- **Launcher navigation strip** (36 px high, `surface` fill, 8 px horizontal padding, shown when a layout has no existing right-panel tab bar): 28 px high rounded buttons (`Herdr UI`, optional `Back to panel`, and right-aligned `Hide`) in `foreground` text with `hover` background and `accent` focus ring.
- **Header bar** (`surface` fill, 16×12 px padding, 1 px bottom `border`, stacking vertically below 780 logical px): left side shows an 18 px `layers` icon in `accent`, `Herdr UI` in 15 px semibold `foreground`, a neutral `Sample data` badge, and an 11 px `muted` subtitle (`Explore native components. Copy an example into your own mod.`) on wide views; right side shows the `Commands` palette trigger, `Expand gallery` (or `Back to panel` inside the expanded 1100×800 dialog), and a reset icon button (`undo`).
- **Search and section bar** (16×10 px padding, 1 px bottom `border`, `background` fill): a 32 px high search input (`surface` fill, `input` border, 6 px radius) above either a pill tab strip (at 780 logical px and wider) or a compact category picker (below 780 logical px) spanning all six sections:
  1. **Buttons & Layout** — button variants (`primary`, `secondary`, `outline`, `ghost`, `danger`), icon buttons, badges/tags, KPI stat cards with an inline area sparkline, alerts, key/value details, skeletons, spinner, progress bar, breadcrumbs, steps, code block with copy button, and empty state.
  2. **Forms & Overlays** — validated text input and 80 px textarea, checkboxes, switches, radio group, segmented control, select, searchable combobox, dropdown menu, filter bar, confirmation dialog, and right-edge inspector drawer.
  3. **Tables & Charts** — async data-state switcher, notification inbox, four 38 px inline sparklines (line, column, win/loss, bullet), two independent multi-instance data tables (Services Health with inline latency sparklines, and Recent Deployments), two independent time-series charts (API Latency and Request Throughput), and a unified 9-type analytical chart switcher (`bar`, `heatmap`, `scatter`, `histogram`, `waterfall`, `treemap`, `boxplot`, `line`, `area`).
  4. **Advanced Widgets** — hierarchical TreeGrid (280 px max height), parallel TimelineGantt with milestones (280 px max height), schema-driven StructuredForm with diff summary, responsive MasterDetail inspector (300 px height), and weighted ComparisonMatrix with disagreement highlights.
  5. **Flows & Artifacts** — interactive FlowGraph DAG canvas (340 px height) with editable/read-only toggle, and declarative ArtifactHost rendering allowlisted JSON blocks plus an unknown-block fallback card.
  6. **Quick Start** — 3-step adoption stepper, CLI setup snippets, minimal consumer mod example, and diff/update/check commands.
- **Scrollable showcase body** (16×14 px padding, vertical scrollbar): when search is empty, displays an example toolbar (`Example component` picker, `Copy example`, `Copy add command`, and `Show code` / `Hide code` toggle expanding bash + JavaScript code blocks) above the active section's live cards; when a search query is entered, replaces the body with matching component buttons and a match count.
- **Footer status bar** (30 px min height, 16×6 px padding, 1 px top `border`, `surface` fill): left-aligned 11 px `muted` last-event readout and, on wide views, a right-aligned 10.5 px monospace `dim` state scope label.
- **Companion toast overlay (`herdr-ui-toast`)**: 70 px min height rounded (9 px) `popover` card with 14×12 px padding, 1 px semantic border (`ansi4` info, `ansi2` success, `ansi3` warning, `ansi1` error), 30×30 px `raised` icon badge with an 18 px status SVG, semibold level label, 13 px title, 12 px `muted` body, and a 24×24 px close button.

## How it behaves

- **Opening & navigation:** Running **Herdr UI: Open Gallery** from Herdr's command palette (indexed under `components library forms tables charts examples`) opens the launcher overlay, switches to the gallery layout, selects the gallery block, and shows the right panel. The launcher strip's **Herdr UI**, **Back to panel**, and **Hide** buttons switch or hide the panel without leaving your workspace.
- **Clicks, keys & hovers:**
  - Selecting a tab or category switches sections, scrolls to top, and remembers the last section in `localStorage`.
  - Typing in the search field filters all 41 gallery examples by name, id, tier, exported symbol, or intent keywords; clicking a result jumps to its section, opens its code preview, and clears search.
  - Clicking **Commands** opens the searchable in-gallery command palette (jump to sections `1`–`6`, toggle the loading button demo, trigger a sample success toast, open the inspector drawer or confirmation dialog, or reset demo state).
  - Clicking **Expand gallery** opens the current tab, example, and search state in an 1100×800 modal dialog; **Back to panel** closes it. Clicking the reset icon restores all demo controls, tables, and charts to defaults.
  - Interactive widgets respond to pointer hover (`hover` fill), focus rings (`accent` border), keyboard navigation (arrow keys, Home/End, Enter/Space, Escape on menus, dialogs, drawers, and toasts), table sort/filter/pagination/row expand, chart hover/arrow-key inspection and drag-to-zoom brushing, and flow node selection/pan/zoom.
  - Toast overlays dismiss on clicking the close button or pressing `Escape`; action toasts execute their configured command and close.
- **Responsive & theme fidelity:** Logical panel width drives responsive adaptation from 340 px to 900+ px — switching between compact header + category picker below 780 logical px and wide header + pill tabs at 780 logical px and above, while MasterDetail switches between stacked drill-in and side-by-side split at 640 logical px. Reading `theme()` on every render updates light and dark modes immediately.
- **Opt-in state exposure:** Controllers support opt-in JSON state snapshots for external inspection (marking `mounted: false` on close) while staying side-effect free during headless checks.

## Built from

- **Mods (zero runtime npm dependencies, zero HTML/CSS/webviews):**
  - `mods/herdr-ui/` — Gallery view (`main.js`), 41-example catalog (`gallery-catalog.js`), manifest (`mod.json`: `place: "none"`, `panel: { id: "herdr-ui", title: "Herdr UI", icon: "mods/herdr-ui/ui/icons/layers.svg", width: 100 }`, `overlay: { width: 760, height: 640 }`), and the component library in `mods/herdr-ui/ui/` (**293 named exports** across `index.js`, `config.js`, `lifecycle.js`, `ui-state-model.js`, `core.js`, `data-model.js`, `data.js`, `forms-model.js`, `forms.js`, `sparkline-model.js`, `sparkline.js`, `model.js`, `composites.js`, `toasts.js`, `tree-grid-model.js`, `tree-grid.js`, `timeline-gantt-model.js`, `timeline-gantt.js`, `structured-form-model.js`, `structured-form.js`, `master-detail-model.js`, `master-detail.js`, `comparison-matrix-model.js`, `comparison-matrix.js`, `charts-model.js`, `charts.js`, `flow-model.js`, `flow.js`, `artifact-model.js`, and `artifact.js`).
  - `herdr-ui-toast` — Companion notification renderer, its own listing in the sibling `toast/` folder (`toast/mods/herdr-ui-toast/`: `main.js`, `mod.json`: `{ "place": "none" }`, and 5 status SVGs: `info.svg`, `success.svg`, `warning.svg`, `error.svg`, `close.svg`). The gallery works without it; only persistent toasts need it.
  - `mods/herdr-ui-launcher/` — Command palette launcher and 36 px panel navigation strip (`main.js`, `config.js`, `mod.json`: `place: "none"`, `overlay: { width: 360, height: 90 }`, `palette` entry `"Herdr UI: Open Gallery"` calling `mod.open` with `{ name: "herdr-ui-launcher" }`).
- **Props:**
  - `herdr-ui`: `{ tab, compact, expanded, exampleId, showExample, search, overlay }`.
  - `herdr-ui-toast`: `{ level, title, body, icon, action: { name, args }, fitHeight, overlay }`.
  - `herdr-ui-launcher`: `{ navigation, overlay }`.
- **Host imports & commands:**
  - `gpui-kit` (`View`, `div`, `svg`, `image`, `PathBuilder`, `canvas`), `gpui-base` (`Button`, `Input`, `InputState`, `TextareaState`, `ScrollHandle`, `Popover`, `h_flex`, `v_flex`), and `herdr` (`checking`, `closeOverlay`, `layout`, `nextCommand`, `notify`, `openOverlay`, `props`, `run`, `settings`, `shared`, `theme`).
  - Gallery `nextCommand()` protocol: `section:<id>`, `gallery-ready:<request-id>`, `find:<query>`, `example:<id>`, `expand`.
  - Launcher `run()` commands: `layout.switch`, `layout.select`, `layout.show`, `layout.hide`.
  - Published state scopes via `scopeUI`: `workbench.ui.herdr_ui` and `workbench.ui.gallery.<modName>`.
- **Art & CLI:** 27 Lucide-style SVG icons in `mods/herdr-ui/ui/icons/` + 5 toast SVGs in `toast/mods/herdr-ui-toast/`. Zero-dependency Node 22+ ESM CLI in `bin/herdr-ui.mjs` and `bin/gallery.mjs` (`install`, `open`, `update`, `remove`, `list`, `init`, `add`, `diff`, `skill`).

## Watch out

- **No cross-mod `../` imports:** Herdr sandboxes each mod to its own directory. Copy required modules and icons into a consumer mod with `node bin/herdr-ui.mjs init <mod>` and `add <mod> <tiers...>` so `ui/config.js` stamps `iconPrefix: "mods/<mod>/ui/icons"` and every import stays local (`./ui/index.js`).
- **Zero JS timers & `checking()` guards:** `setTimeout` and `setInterval` do not exist in Herdr mods. Use `cx.spawn(async cx => { await cx.sleep(ms); ... })` or GPUI `.spin()` / `.transition()` animations, and guard `cx.spawn`, `localStorage`, `notify()`, `openOverlay()`, and `scopeUI()` with `if (checking()) return;`.
- **Zoom-safe `on_size_change`:** Always divide reported physical `width` by `settings().zoom ?? 1` before evaluating layout breakpoints and debounce small jitter (`> 0.5 px`).
- **Lazy tab initialization for QuickJS check budgets:** `mods/herdr-ui/main.js` initializes each tab's controllers lazily in `ensureTabInit(tabId, cx)` on first visit so `herdr-app check` stays well within QuickJS execution and memory budgets across all six sections.
- **GPUI accessibility role names:** Use `.role("list_box_option")` (not `"option"`) for selectable items in `SelectController`, `ComboboxController`, `CommandPaletteController`, and `MasterDetailController`.
- **Explicit controller `id` prefixing & `UIHost` teardown:** Always pass distinct `id` options when mounting multiple instances of stateful controllers, construct popover option lists lazily only while open, and dispose all handles/controllers in one line via `this.ui.dispose()` in `close()`.
- **Illustrative data & companion toast mod:** Gallery data is illustrative sample data; persistent (`timeout: null`) overlays via `createToastTransport()` expect `herdr-ui-toast` (from the `toast/` folder, or a custom `config.mod`) to be installed.

## Done when

- `npm test` (from the repository root) passes every pure-JS unit and CLI test under Node 22+ (`node --test`).
- `herdr-app check ./mods/herdr-ui` and `herdr-app check ./mods/herdr-ui-launcher` (in this folder) and `herdr-app check ./toast/mods/herdr-ui-toast` (from the repository root) all exit `0`.
- `node bin/herdr-ui.mjs install` validates all six gallery sections plus both companion mods, installs them into `~/.config/herdr-app/mods/`, opens the gallery in Herdr Desktop, and receives a live `gallery-ready` render acknowledgement (`Ready to explore`).
- Running **Herdr UI: Open Gallery** from Herdr's command palette reveals the gallery, switching all six sections and opening **Expand gallery** renders cleanly in light and dark themes across 340–900+ logical px, and triggering a sample toast shows it through the layout's toast renderer (`herdr-ui-toast` when installed) with Escape and close-button dismissal.

---

## Component Copy-Paste Recipes

Drop native GPUI components into any [Herdr](https://herdr.dev) mod using the `herdr-ui` registry CLI — pure `gpui-kit` + `gpui-base` + `herdr`, zero HTML/CSS/webviews, zero runtime npm dependencies, zero cross-mod `../` imports, and `theme()` semantic tokens throughout.

---

## Quick Setup (Any Mod)

Run the CLI via `npx herdr-ui` or directly from a clone via `node bin/herdr-ui.mjs`. By default it targets `$HERDR_APP_HOME` or `~/.config/herdr-app` (override with `--home <dir>`).

```bash
# 1. Inspect available registry tiers
node bin/herdr-ui.mjs list

# 2. Initialize ui/ inside your mod (stamps iconPrefix: "mods/<mod>/ui/icons")
node bin/herdr-ui.mjs init my-mod

# 3. Add only the component tiers your mod uses (or `all`)
node bin/herdr-ui.mjs add my-mod data forms sparkline table chart tabs command-palette tree-grid gantt structured-form master-detail comparison charts flow artifact toasts

# 4. Validate your mod with Herdr
herdr-app check ~/.config/herdr-app/mods/my-mod
```

Every command writes self-contained files into `~/.config/herdr-app/mods/<mod-name>/ui/` and regenerates `ui/index.js` so your mod imports exclusively from `"./ui/index.js"`.

---

## Tier 1: Core Primitives & Lifecycle (`core`)

Installed automatically by `init`. Covers `UIHost`, `scopeUI`, `configureUI`, `Button`, `IconButton`, `Badge` / `Tag` / `StatusPill`, `Card`, `Section`, `Divider`, `Alert`, `EmptyState`, `Spinner`, `Skeleton`, `ProgressBar`, `StatCard`, `KeyValue`, `CodeBlock`, `CopyButton`, `Kbd`, `Breadcrumb`, and `Steps`.

```bash
node bin/herdr-ui.mjs init my-mod
```

```js
import { View } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import {
  UIHost,
  scopeUI,
  Card,
  Button,
  Badge,
  Alert,
  StatCard,
  ProgressBar,
  KeyValue,
  CodeBlock,
  Steps,
} from "./ui/index.js";

export default class StatusMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.progress = 72;
    this.step = 1;
    // Opt-in state inspection under workbench.ui.<modName>.status (safe no-op during herdr-app check)
    scopeUI("status", { progress: this.progress, step: this.step }, { expose: true });
  }

  render(_cx) {
    return v_flex()
      .size_full()
      .p(16)
      .gap(12)
      .child(
        Card("overview", {
          title: "Service Health",
          subtitle: "Semantic GPUI theme() tokens across light and dark modes",
          extra: Badge("Healthy", { variant: "success", dot: true }),
        })
          .child(
            h_flex()
              .gap(10)
              .child(StatCard("p95", { title: "p95 Latency", value: "38ms", comparison: "-11%", tone: "success" }))
              .child(StatCard("err", { title: "Error Rate", value: "0.02%", tone: "neutral" }))
          )
          .child(ProgressBar("rollout", { value: this.progress, max: 100, label: "Canary rollout", showPercent: true }))
          .child(
            KeyValue([
              { label: "Region", value: "eu-central-1", mono: true },
              { label: "Status", value: Badge("Active", { variant: "info" }) },
            ])
          )
          .child(
            Steps(
              "deploy-steps",
              [{ title: "Build" }, { title: "Canary" }, { title: "Promote" }],
              { current: this.step }
            )
          )
          .child(
            Alert("canary-note", {
              variant: "info",
              title: "Canary observing traffic",
              description: "Promote once p95 stays under 50ms for 10 minutes.",
              action: Button("promote-btn", {
                label: "Promote",
                variant: "primary",
                size: "sm",
                onClick: (_e, cx) => {
                  this.step = 2;
                  this.progress = 100;
                  cx.notify();
                },
              }),
            })
          )
          .child(CodeBlock("cli-snippet", { language: "bash", code: "herdr-app check ~/.config/herdr-app/mods/my-mod" }))
      );
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 2: Forms, Menus & Overlays (`forms`)

Includes `FormField`, `StyledInput`, `StyledTextarea`, `StyledCheckbox`, `StyledSwitch`, `StyledRadioGroup`, `SegmentedControl`, `SelectController`, `ComboboxController`, `DropdownMenuController`, `FilterBarController`, `openConfirmDialog`, and `openDrawer`.

```bash
node bin/herdr-ui.mjs add my-mod forms
```

```js
import { View } from "gpui-kit";
import { InputState, h_flex, v_flex } from "gpui-base";
import {
  UIHost,
  Card,
  Button,
  FormField,
  StyledInput,
  StyledSwitch,
  SegmentedControl,
  SelectController,
  FilterBarController,
  openConfirmDialog,
  openDrawer,
  text,
} from "./ui/index.js";

export default class SettingsMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.autoDeploy = true;
    this.density = "comfortable";
    this.nameInput = this.ui.track(InputState.new({ placeholder: "service-name", value: "api-gateway" }));

    this.env = this.ui.use(
      new SelectController(),
      {
        id: "deploy-env",
        value: "staging",
        options: [
          { value: "dev", label: "Development" },
          { value: "staging", label: "Staging" },
          { value: "prod", label: "Production" },
        ],
        onChange: () => cx.notify(),
      },
      cx
    );

    this.filterBar = this.ui.use(
      new FilterBarController(),
      {
        id: "rules-filter",
        placeholder: "Search rules…",
        filters: [
          { value: "all", label: "All" },
          { value: "enabled", label: "Enabled" },
          { value: "draft", label: "Draft" },
        ],
        onChange: () => cx.notify(),
      },
      cx
    );
  }

  render(cx) {
    return v_flex()
      .size_full()
      .p(16)
      .gap(12)
      .child(this.filterBar.render(cx))
      .child(
        Card("form-card", { title: "Deployment Settings" })
          .child(
            FormField({
              label: "Service Name",
              required: true,
              helper: "Lowercase letters, numbers, and hyphens.",
              child: StyledInput(this.nameInput),
            })
          )
          .child(FormField({ label: "Target Environment", child: this.env.render(cx) }))
          .child(
            SegmentedControl("density-seg", {
              value: this.density,
              options: [
                { value: "compact", label: "Compact" },
                { value: "comfortable", label: "Comfortable" },
              ],
              onChange: (val, nextCx) => {
                this.density = val;
                nextCx.notify();
              },
            })
          )
          .child(
            StyledSwitch("auto-deploy", {
              checked: this.autoDeploy,
              label: "Auto-deploy on green checks",
              onChange: (checked, nextCx) => {
                this.autoDeploy = checked;
                nextCx.notify();
              },
            })
          )
          .child(
            h_flex()
              .gap(8)
              .child(
                Button("open-drawer", {
                  label: "Inspect",
                  variant: "outline",
                  onClick: () =>
                    openDrawer({
                      title: "Service Summary",
                      side: "right",
                      width: 360,
                      renderContent: () => text(`Target: ${this.env.value}`),
                    }),
                })
              )
              .child(
                Button("confirm-deploy", {
                  label: "Deploy",
                  variant: "primary",
                  onClick: () =>
                    openConfirmDialog({
                      title: "Confirm deployment",
                      description: `Deploy ${this.nameInput.value()} to ${this.env.value}?`,
                      confirmLabel: "Deploy now",
                      variant: "primary",
                      onConfirm: () => {},
                    }),
                })
              )
          )
      );
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 3: Sparklines & Micro-Charts (`sparkline`)

Supports 10 native GPUI chart types: `line`, `area`, `column`, `bar`, `winLoss`, `stackedColumn`, `bullet`, `pie`, `donut`, and `boxPlot`.

```bash
node bin/herdr-ui.mjs add my-mod sparkline
```

```js
import { View } from "gpui-kit";
import { h_flex } from "gpui-base";
import { UIHost, StatCard, SparklineController } from "./ui/index.js";

export default class MetricsMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.latencySpark = this.ui.use(
      new SparklineController(),
      {
        id: "latency-spark",
        type: "area",
        values: [42, 39, 44, 51, 47, 38, 35, 36],
        width: 120,
        height: 32,
        color: "ansi4",
      },
      cx
    );
  }

  render(cx) {
    return h_flex().p(16).child(
      StatCard("latency-card", {
        title: "API Latency",
        value: "36ms",
        tone: "success",
        chart: this.latencySpark.render(cx),
      })
    );
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 4: Multi-Instance Data Table (`table`)

Every `DataTableController` prefixes all GPUI element IDs with its unique `id`, so multiple tables coexist safely in one view with independent search, status filters, sorting, pagination, expandable rows, and inline sparklines.

```bash
node bin/herdr-ui.mjs add my-mod table
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, DataTableController } from "./ui/index.js";

export default class JobsMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.jobs = this.ui.use(
      new DataTableController(),
      {
        id: "jobs-table",
        title: "Recent Jobs",
        rows: [
          { id: "j1", name: "Build", status: "success", duration: 42, trend: [35, 40, 42] },
          { id: "j2", name: "Tests", status: "working", duration: 18, trend: [22, 19, 18] },
          { id: "j3", name: "Lint", status: "failed", duration: 9, trend: [8, 9, 9] },
        ],
        columns: [
          { key: "name", label: "Job", width: 160 },
          { key: "trend", label: "Trend", type: "sparkline", width: 96, sparkline: { type: "line", sortBy: "last" } },
          { key: "status", label: "Status", type: "status", width: 100 },
          { key: "duration", label: "Duration", type: "duration", width: 90 },
        ],
        statusFilters: [
          { value: "all", label: "All" },
          { value: "success", label: "Success" },
          { value: "working", label: "Working" },
          { value: "failed", label: "Failed" },
        ],
      },
      cx
    );
  }

  render(cx) {
    return v_flex().size_full().p(16).child(this.jobs.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 5: Multi-Instance Time-Series Chart (`chart`)

Supports auto-computed Y domains (`domain: null`), range presets, hover/keyboard inspection, and drag-to-zoom.

```bash
node bin/herdr-ui.mjs add my-mod chart
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, TimeSeriesController } from "./ui/index.js";

export default class TelemetryMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    const now = Date.now();
    const data = Array.from({ length: 24 }, (_, i) => ({
      time: now - (23 - i) * 60_000,
      p95: 80 + Math.round(Math.sin(i / 3) * 20),
    }));

    this.chart = this.ui.use(
      new TimeSeriesController(),
      {
        id: "p95-chart",
        title: "API Latency (p95)",
        data,
        series: [{ id: "p95", name: "p95", color: "ansi4" }],
        domain: null,
        unit: "ms",
        ranges: [5, 15, 30],
        defaultRange: 15,
      },
      cx
    );
  }

  render(cx) {
    return v_flex().size_full().p(16).child(this.chart.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 6: Tabs & Command Palette (`tabs`, `command-palette`)

```bash
node bin/herdr-ui.mjs add my-mod tabs command-palette
```

```js
import { View } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { UIHost, TabStripController, CommandPaletteController, Button, text } from "./ui/index.js";

export default class WorkspaceMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.tabs = this.ui.use(
      new TabStripController(),
      {
        id: "main-tabs",
        value: "overview",
        items: [
          { id: "overview", label: "Overview", icon: "layers" },
          { id: "activity", label: "Activity", icon: "activity" },
        ],
        onChange: () => cx.notify(),
      },
      cx
    );

    this.palette = this.ui.use(
      new CommandPaletteController(),
      {
        id: "quick-actions",
        commands: [
          { id: "go-overview", label: "Go to Overview", group: "Navigate", icon: "layers" },
          { id: "go-activity", label: "Go to Activity", group: "Navigate", icon: "activity" },
        ],
        onRun: (cmd, nextCx) => {
          this.tabs.setValue(cmd.id === "go-activity" ? "activity" : "overview");
          nextCx.notify();
        },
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
        h_flex()
          .justify_between()
          .items_center()
          .child(this.tabs.render(cx))
          .child(Button("open-cmd", { label: "Commands", variant: "outline", size: "sm", onClick: (_e, nextCx) => this.palette.open(nextCx) }))
      )
      .child(text(`Active tab: ${this.tabs.value}`))
      .child(this.palette.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 7: Scoped Toasts & `herdr-ui-toast` (`toasts`)

Timed toasts route through Herdr's native `notify()`. Persistent toasts (`timeout: null`) open the companion `herdr-ui-toast` overlay mod (`toast/mods/herdr-ui-toast/` in the repository). Both guard `checking()` so `herdr-app check` never spawns notifications or overlays.

Install the companion toast renderer into your Herdr mods directory:

```bash
cp -R toast/mods/herdr-ui-toast ~/.config/herdr-app/mods/herdr-ui-toast
node bin/herdr-ui.mjs add my-mod toasts
```

```js
import { View } from "gpui-kit";
import { h_flex } from "gpui-base";
import { UIHost, Button, ToastCenter, createToastTransport } from "./ui/index.js";

export default class NotifyMod extends View {
  init(_props, _cx) {
    this.ui = new UIHost();
    // Defaults to mod: "herdr-ui-toast" for persistent toasts (override via { mod: "..." })
    this.toasts = this.ui.track(new ToastCenter("my-mod", createToastTransport()));
  }

  render(_cx) {
    return h_flex()
      .p(16)
      .gap(8)
      .child(
        Button("toast-ok", {
          label: "Timed Success",
          variant: "primary",
          onClick: () => this.toasts.show({ title: "Saved", description: "Config written.", level: "success" }),
        })
      )
      .child(
        Button("toast-persist", {
          label: "Persistent Progress",
          variant: "outline",
          onClick: () =>
            this.toasts.show({
              key: "sync",
              title: "Syncing workspace…",
              description: "Click dismiss or replace when complete.",
              level: "info",
              timeout: null,
            }),
        })
      );
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 8: Async Data States, Link Bus, Widget API & Notification Inbox (`data`)

Live-first async state wrappers (`DataStateView`, `FreshnessBadge`, `AsyncStateContainer`), persistent notification history (`NotificationInbox`, `NotificationInboxController`), cross-widget linking (`LinkBus`), persistent view state (`ViewStateStore`), and Agent Widget API (`WidgetApiController`).

```bash
node bin/herdr-ui.mjs add my-mod data
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import {
  UIHost,
  DataStateView,
  NotificationInbox,
  NotificationInboxController,
  Alert,
} from "./ui/index.js";

export default class LiveFeedMod extends View {
  init(_props, _cx) {
    this.ui = new UIHost();
    this.status = "ready";
    this.inbox = new NotificationInboxController({ maxItems: 25 });
    this.inbox.push({ title: "Stream connected", body: "Live updates active.", level: "success" });
  }

  render(_cx) {
    return v_flex()
      .size_full()
      .p(16)
      .gap(12)
      .child(
        DataStateView("feed-state", {
          status: this.status,
          source: "live",
          updatedAt: Date.now() - 5_000,
          onRetry: (_e, nextCx) => {
            this.status = "ready";
            nextCx?.notify();
          },
          content: () => Alert("live-ok", { variant: "success", title: "Live data loaded" }),
        })
      )
      .child(NotificationInbox("feed-inbox", { controller: this.inbox }));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 9: Advanced P1 Widgets (`tree-grid`, `gantt`, `structured-form`, `master-detail`, `comparison`)

All five P1 widgets support 340–900 logical px responsive layouts, native keyboard navigation, semantic `theme()` tokens, multi-instance `${id}-` scoping, and opt-in `scopeUI` inspection.

```bash
node bin/herdr-ui.mjs add my-mod tree-grid gantt structured-form master-detail comparison
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import {
  UIHost,
  TreeGridController,
  TimelineGanttController,
  StructuredFormController,
  MasterDetailController,
  ComparisonMatrixController,
} from "./ui/index.js";

export default class OperationsMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();

    this.tree = this.ui.use(
      new TreeGridController(),
      {
        id: "ops-tree",
        title: "Execution Tree",
        columns: [
          { key: "name", label: "Task", width: 180 },
          { key: "status", label: "Status", type: "status", width: 96 },
          { key: "duration", label: "Elapsed", type: "duration", width: 84 },
        ],
        nodes: [
          {
            id: "root",
            cells: { name: "Release Pipeline", status: "running", duration: 92 },
            expanded: true,
            children: [
              { id: "build", cells: { name: "Build", status: "done", duration: 34 } },
              { id: "deploy", cells: { name: "Canary", status: "working", duration: 58 } },
            ],
          },
        ],
      },
      cx
    );

    this.gantt = this.ui.use(
      new TimelineGanttController(),
      {
        id: "ops-gantt",
        title: "Execution Timeline",
        tracks: [{ id: "ci", label: "CI" }, { id: "cd", label: "CD" }],
        items: [
          { id: "compile", laneId: "ci", label: "Compile", status: "done", start: 0, end: 25_000 },
          { id: "canary", laneId: "cd", label: "Canary", status: "running", start: 25_000, end: 70_000 },
        ],
        milestones: [{ id: "freeze", laneId: "ci", label: "Freeze", status: "done", at: 25_000 }],
      },
      cx
    );

    this.form = this.ui.use(
      new StructuredFormController(),
      {
        id: "ops-form",
        schema: {
          id: "deploy-policy",
          title: "Deploy Policy",
          sections: [
            {
              id: "main",
              title: "Target",
              fields: [
                { id: "service", type: "text", label: "Service", defaultValue: "gateway", rules: { required: true } },
                { id: "replicas", type: "number", label: "Replicas", defaultValue: 3, rules: { min: 1, max: 20 } },
              ],
            },
          ],
        },
        showDiffSummary: true,
      },
      cx
    );

    this.inspector = this.ui.use(
      new MasterDetailController(),
      {
        id: "ops-inspector",
        title: "Services",
        records: [{ id: "gw", title: "Edge Gateway", subtitle: "eu-central-1", status: "healthy", latency: 18 }],
        detailFields: [
          { key: "status", label: "Health", type: "badge" },
          { key: "latency", label: "p95", type: "metric", unit: " ms" },
        ],
      },
      cx
    );

    this.matrix = this.ui.use(
      new ComparisonMatrixController(),
      {
        id: "ops-matrix",
        title: "Runtime Comparison",
        options: [{ id: "gpui", label: "Native GPUI" }, { id: "web", label: "Webview" }],
        criteria: [{ id: "perf", label: "Latency", weight: 3, maxScore: 100 }],
        cells: [
          { option_id: "gpui", criterion_id: "perf", type: "score", value: 96, max: 100 },
          { option_id: "web", criterion_id: "perf", type: "score", value: 58, max: 100 },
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
      .child(this.tree.render(cx))
      .child(this.gantt.render(cx))
      .child(this.form.render(cx))
      .child(this.inspector.render(cx))
      .child(this.matrix.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 10: Unified Analytical Chart Engine (`charts`)

One shared scale/axis/formatting/export engine powering 9 analytical chart types: `bar` (grouped, stacked, horizontal), `heatmap`, `scatter` (with bubbles & OLS trendline), `histogram`, `waterfall`, `treemap`, `boxplot`, `line`, and `area`. Includes RFC-4180 CSV & JSON export.

```bash
node bin/herdr-ui.mjs add my-mod charts
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, ChartController } from "./ui/index.js";

export default class AnalyticsMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.chart = this.ui.use(
      new ChartController(),
      {
        id: "region-requests",
        type: "bar",
        title: "Regional Requests",
        data: [
          { label: "eu-central", reads: 420, writes: 140 },
          { label: "us-east", reads: 580, writes: 210 },
        ],
        series: [
          { id: "reads", name: "Reads", color: "ansi4" },
          { id: "writes", name: "Writes", color: "ansi2" },
        ],
        unit: " req/s",
      },
      cx
    );
  }

  render(cx) {
    return v_flex().size_full().p(16).child(this.chart.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 11: Flow / Graph Canvas (`flow`)

Native GPUI DAG & workflow canvas with Sugiyama auto-layout (`LR` / `TB`), collapsible nested groups, read-only mode, multi-select, search/focus, critical-path highlighting, and portable JSON import/export.

```bash
node bin/herdr-ui.mjs add my-mod flow
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, FlowGraphController, sampleFlow } from "./ui/index.js";

export default class PipelineGraphMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.flow = this.ui.use(
      new FlowGraphController(),
      {
        id: "dag-canvas",
        graph: sampleFlow(),
        readOnly: false,
        height: 420,
      },
      cx
    );
  }

  render(cx) {
    return v_flex().size_full().p(16).child(this.flow.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Tier 12: Declarative Interactive Artifacts (`artifact`)

Allowlisted JSON dashboard & report composition (`schema_version: 1`, zero arbitrary scripts) supporting all 13 block types (`markdown`, `image`, `metrics`, `table`, `tree_grid`, `chart`, `comparison`, `flow`, `checklist`, `form`, `tabs`, `master_detail`, `dashboard`), safe unknown-block fallback cards, cross-block linked selection, and Widget API revision/ack actions.

```bash
# Automatically pulls all required sibling tiers & icons
node bin/herdr-ui.mjs add my-mod artifact
```

```js
import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { UIHost, ArtifactHost } from "./ui/index.js";

export default class ReportMod extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.artifact = this.ui.use(
      new ArtifactHost(),
      {
        id: "release-report",
        allowUnknownBlocks: true,
        document: {
          schema_version: 1,
          id: "release-brief",
          kind: "dashboard",
          title: "Release Brief",
          blocks: [
            {
              id: "kpis",
              type: "metrics",
              items: [
                { id: "pass", title: "Checks", value: "100%", tone: "success" },
                { id: "p95", title: "p95", value: "24ms", tone: "info" },
              ],
            },
            {
              id: "notes",
              type: "markdown",
              content: "All **GPUI** gates passed with zero `../` imports.",
            },
          ],
        },
      },
      cx
    );
  }

  render(cx) {
    return v_flex().size_full().p(16).child(this.artifact.render(cx));
  }

  close() {
    this.ui.dispose();
  }
}
```

---

## Maintaining & Syncing Upstream Updates

You own every file copied into `~/.config/herdr-app/mods/<your-mod>/ui/` and can customize them freely.

```bash
# Inspect clean / modified / outdated / missing files against the registry
node bin/herdr-ui.mjs diff my-mod

# Pull upstream updates for clean files while preserving your local edits
node bin/herdr-ui.mjs update my-mod

# Overwrite local edits too
node bin/herdr-ui.mjs update my-mod --force
```
