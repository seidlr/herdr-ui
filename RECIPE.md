# Herdr UI Copy-Paste Recipes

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

Timed toasts route through Herdr's native `notify()`. Persistent toasts (`timeout: null`) open the companion `herdr-ui-toast` overlay mod (`mods/herdr-ui-toast/`). Both guard `checking()` so `herdr-app check` never spawns notifications or overlays.

Install the companion toast renderer into your Herdr mods directory:

```bash
cp -R mods/herdr-ui-toast ~/.config/herdr-app/mods/herdr-ui-toast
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
