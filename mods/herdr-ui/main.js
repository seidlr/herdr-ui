import { View, div } from "gpui-kit";
import { InputState, TextareaState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, theme } from "herdr";
import {
  UIHost,
  scopeUI,
  text,
  Icon,
  Button,
  IconButton,
  Badge,
  Tag,
  Card,
  Section,
  Divider,
  Alert,
  EmptyState,
  Spinner,
  Skeleton,
  ProgressBar,
  StatCard,
  KeyValue,
  CodeBlock,
  CopyButton,
  Kbd,
  Breadcrumb,
  Steps,
  FormField,
  StyledInput,
  StyledTextarea,
  StyledCheckbox,
  StyledSwitch,
  StyledRadioGroup,
  SegmentedControl,
  SelectController,
  ComboboxController,
  DropdownMenuController,
  FilterBarController,
  openConfirmDialog,
  openDrawer,
  validateField,
  TabStripController,
  DataTableController,
  TimeSeriesController,
  CommandPaletteController,
  SparklineController,
  ToastCenter,
  createWorkbenchToastTransport,
} from "./ui/index.js";

const DEFAULT_TAGS = [
  { id: "gpui", label: "Native GPUI", variant: "info" },
  { id: "zero-dep", label: "Zero deps", variant: "success" },
  { id: "themeable", label: "Light & Dark", variant: "neutral" },
  { id: "multi-instance", label: "Scoped IDs", variant: "working" },
];

function makeServicesRows() {
  return [
    {
      id: "svc-gateway",
      name: "Edge Gateway",
      region: "eu-central-1",
      status: "healthy",
      duration: 18,
      latency: [14, 16, 15, 19, 17, 21, 18, 16, 18],
      details: {
        summary: "Handles public TLS termination and rate limiting.",
        version: "v2.14.3",
        replicas: "6 / 6 ready",
      },
    },
    {
      id: "svc-indexer",
      name: "Search Indexer",
      region: "us-east-1",
      status: "degraded",
      duration: 142,
      latency: [45, 52, 78, 96, 120, 134, 148, 142, 138],
      details: {
        summary: "Elevated tail latency during segment compaction.",
        version: "v1.9.0",
        replicas: "3 / 4 ready",
      },
    },
    {
      id: "svc-billing",
      name: "Billing Worker",
      region: "eu-central-1",
      status: "healthy",
      duration: 34,
      latency: [28, 31, 29, 35, 33, 30, 34, 32, 34],
      details: {
        summary: "Processes usage metering and invoice webhooks.",
        version: "v3.2.1",
        replicas: "4 / 4 ready",
      },
    },
    {
      id: "svc-exporter",
      name: "Audit Exporter",
      region: "ap-south-1",
      status: "offline",
      duration: null,
      latency: [22, 24, 21, null, null, null, null, null, null],
      details: {
        summary: "Paused for scheduled storage bucket migration.",
        version: "v1.4.8",
        replicas: "0 / 2 ready",
      },
    },
    {
      id: "svc-auth",
      name: "Session Auth",
      region: "us-west-2",
      status: "healthy",
      duration: 12,
      latency: [11, 13, 12, 11, 14, 12, 11, 12, 12],
      details: {
        summary: "Issues short-lived signed session tokens.",
        version: "v4.0.2",
        replicas: "8 / 8 ready",
      },
    },
  ];
}

function makeDeploymentsRows() {
  return [
    {
      id: "dep-410",
      release: "rel-2026.12.09",
      env: "production",
      status: "deployed",
      duration: 86,
      author: "Elena",
      details: {
        summary: "Zero-downtime rolling deploy across 3 availability zones.",
        commit: "8f3c91a",
        trigger: "Tag push",
      },
    },
    {
      id: "dep-409",
      release: "rel-2026.12.08",
      env: "staging",
      status: "running",
      duration: 41,
      author: "Marcus",
      details: {
        summary: "Canary rollout at 50% traffic with synthetic probes.",
        commit: "3d7b22e",
        trigger: "Merge request",
      },
    },
    {
      id: "dep-408",
      release: "rel-2026.12.07",
      env: "production",
      status: "rolled_back",
      duration: 195,
      author: "Priya",
      details: {
        summary: "Automatic rollback triggered after error budget alert.",
        commit: "c19a04b",
        trigger: "Scheduled",
      },
    },
    {
      id: "dep-407",
      release: "rel-2026.12.06",
      env: "preview",
      status: "deployed",
      duration: 53,
      author: "Sam",
      details: {
        summary: "Ephemeral PR preview environment ready for review.",
        commit: "9e02f14",
        trigger: "Pull request",
      },
    },
  ];
}

function makeLatencySeries() {
  const start = Date.UTC(2026, 11, 9, 14, 0);
  return Array.from({ length: 61 }, (_, i) => ({
    time: start + i * 60000,
    p50: Math.round((24 + 8 * Math.sin(i / 5) + 3 * Math.cos(i / 2.3)) * 10) / 10,
    p99: Math.round((88 + 26 * Math.sin(i / 7 + 0.9) + 12 * Math.cos(i / 3.1)) * 10) / 10,
  }));
}

function makeThroughputSeries() {
  const start = Date.UTC(2026, 11, 9, 14, 0);
  return Array.from({ length: 61 }, (_, i) => ({
    time: start + i * 60000,
    ingress: Math.round(420 + 140 * Math.sin(i / 6) + 45 * Math.cos(i / 2.7)),
    egress: Math.round(290 + 95 * Math.sin(i / 6 + 0.6) + 30 * Math.cos(i / 3.4)),
  }));
}

export default class HerdrUIShowcase extends View {
  init(props, cx) {
    this.ui = new UIHost();
    this.pageScroll = this.ui.track(ScrollHandle.new());

    // Primitive demo state
    this.loadingDemo = false;
    this.selectedDemo = true;
    this.clickCount = 0;
    this.tags = DEFAULT_TAGS.map((item) => ({ ...item }));
    this.dismissedAlerts = new Set();
    this.progress = 64;
    this.stepIndex = 1;
    this.activeCrumb = "Components";
    this.lastEvent = "Ready — interact with any component or open the Command Palette.";

    // Form demo state
    this.nameInput = this.ui.track(
      InputState.new({ placeholder: "e.g. workspace-metrics", value: "herdr-metrics" })
    );
    this.notesInput = this.ui.track(
      TextareaState.new({
        placeholder: "Describe what your mod displays…",
        value: "Tracks live builds, latencies, and operator health in a native GPUI panel.",
        rows: 3,
      })
    );
    this.nameInput.on("change", (_e, cx) => cx.notify());
    this.notesInput.on("change", (_e, cx) => cx.notify());

    this.autoRefresh = true;
    this.exposeStateToggle = true;
    this.themeDensity = "comfortable";
    this.viewMode = "grid";

    // Toast center
    this.toasts = new ToastCenter("herdr-ui-showcase", createWorkbenchToastTransport());
    this.toastCount = 0;

    // Tab strip
    const initialTab = ["primitives", "forms", "data", "quickstart"].includes(props?.tab)
      ? props.tab
      : "primitives";
    this.tabs = this.ui.use(
      new TabStripController(),
      {
        id: "showcase-tabs",
        value: initialTab,
        variant: "pill",
        accessibilityLabel: "Herdr UI showcase sections",
        items: [
          { id: "primitives", label: "Primitives", icon: "layers" },
          { id: "forms", label: "Forms & Overlays", icon: "edit" },
          { id: "data", label: "Data & Charts", icon: "activity" },
          { id: "quickstart", label: "Quick Start", icon: "check" },
        ],
        onChange: (nextTab, cx) => {
          this.pageScroll.scroll_to_item(0);
          this.lastEvent = `Switched to tab: ${nextTab}`;
          cx.notify();
        },
      },
      cx
    );

    // Form controllers
    this.selectCtrl = this.ui.use(
      new SelectController(),
      {
        id: "showcase-select",
        label: "Target environment",
        placeholder: "Pick an environment…",
        value: "staging",
        options: [
          { value: "local", label: "Local Sandbox", description: "Fast hot reload", icon: "settings" },
          { value: "staging", label: "Staging Cluster", description: "Canary telemetry", icon: "activity" },
          { value: "production", label: "Production", description: "Read-only mirror", icon: "alert" },
          { divider: true },
          { value: "archived", label: "Legacy (disabled)", disabled: true },
        ],
        onChange: (val, cx) => {
          this.lastEvent = `Select changed to "${val}"`;
          cx.notify();
        },
      },
      cx
    );

    this.comboboxCtrl = this.ui.use(
      new ComboboxController(),
      {
        id: "showcase-combobox",
        label: "Registry component",
        placeholder: "Search components…",
        searchPlaceholder: "Filter by name or description…",
        value: "table",
        options: [
          { value: "core", label: "core", description: "Buttons, Badges, Cards, Alerts, KPIs", icon: "layers" },
          { value: "forms", label: "forms", description: "Inputs, Pickers, FilterBar, Dialogs", icon: "edit" },
          { value: "table", label: "table", description: "Multi-instance DataTableController", icon: "filter" },
          { value: "chart", label: "chart", description: "TimeSeriesController with zoom", icon: "activity" },
          { value: "sparkline", label: "sparkline", description: "10 inline micro-chart types", icon: "inspect" },
          { value: "tabs", label: "tabs", description: "Keyboard-accessible TabStrip", icon: "layers" },
          { value: "toasts", label: "toasts", description: "Scoped ToastCenter transport", icon: "message" },
          { value: "command-palette", label: "command-palette", description: "Searchable command menu", icon: "search" },
        ],
        onChange: (val, cx) => {
          this.lastEvent = `Combobox picked "${val}"`;
          cx.notify();
        },
      },
      cx
    );

    this.dropdownCtrl = this.ui.use(
      new DropdownMenuController(),
      {
        id: "showcase-dropdown",
        label: "Actions",
        icon: "more",
        variant: "outline",
        items: [
          { id: "refresh", label: "Refresh metrics", icon: "activity", shortcut: "⌘R" },
          { id: "inspect", label: "Copy CLI command", icon: "layers", shortcut: "⌘C" },
          { id: "settings", label: "Panel preferences", icon: "settings" },
          { divider: true },
          { id: "disabled-item", label: "Export CSV (unavailable)", disabled: true },
          { id: "reset", label: "Reset demo state", icon: "undo", destructive: true },
        ],
        onSelect: (key, cx) => {
          if (key === "reset") {
            this.resetDemo(cx);
            return;
          }
          if (key === "inspect") {
            cx.write_to_clipboard("node ~/.config/herdr-app/mods/herdr-ui/bin/herdr-ui.mjs init my-mod");
          }
          this.lastEvent = `Dropdown action: ${key}`;
          cx.notify();
        },
      },
      cx
    );

    this.filterBarCtrl = this.ui.use(
      new FilterBarController(),
      {
        id: "showcase-filter-bar",
        placeholder: "Filter registry items…",
        activeFilter: "all",
        filters: [
          { value: "all", label: "All", count: 8 },
          { value: "primitives", label: "Primitives", count: 3 },
          { value: "data", label: "Data", count: 3 },
          { value: "overlays", label: "Overlays", count: 2 },
        ],
        sortOptions: [
          { value: "popular", label: "Sort: Popular" },
          { value: "name", label: "Sort: A–Z" },
          { value: "deps", label: "Sort: Fewest deps" },
        ],
        sortValue: "popular",
        onChange: (next, cx) => {
          this.lastEvent = `FilterBar → query="${next.query}", filter=${next.filter}, sort=${next.sort}`;
          cx.notify();
        },
      },
      cx
    );

    // Command palette (accessible in header & Forms tab)
    this.paletteCtrl = this.ui.use(
      new CommandPaletteController(),
      {
        id: "showcase-palette",
        triggerLabel: "Command Palette",
        placeholder: "Jump to tab or run demo action…",
        commands: [
          { id: "tab-primitives", label: "Go to Primitives", group: "Navigation", icon: "layers", shortcut: "1" },
          { id: "tab-forms", label: "Go to Forms & Overlays", group: "Navigation", icon: "edit", shortcut: "2" },
          { id: "tab-data", label: "Go to Data & Charts", group: "Navigation", icon: "activity", shortcut: "3" },
          { id: "tab-quickstart", label: "Go to Quick Start", group: "Navigation", icon: "check", shortcut: "4" },
          { id: "toggle-loading", label: "Toggle Button Loading Demo", group: "Actions", icon: "clock" },
          { id: "fire-toast", label: "Send Sample Success Toast", group: "Actions", icon: "message" },
          { id: "open-drawer", label: "Open Inspector Drawer", group: "Overlays", icon: "inspect" },
          { id: "open-confirm", label: "Open Confirmation Dialog", group: "Overlays", icon: "alert" },
          { id: "reset-all", label: "Reset Showcase State", group: "Actions", icon: "undo" },
        ],
        onRun: (cmd, cx) => this.runPaletteCommand(cmd.id, cx),
      },
      cx
    );

    // Sparkline controllers (KPI card + Data & Charts gallery strip)
    this.kpiSpark = this.ui.use(
      new SparklineController(),
      {
        id: "kpi-latency-spark",
        type: "area",
        values: [32, 29, 34, 27, 25, 28, 22, 21, 19],
        color: "ansi2",
        height: 36,
        suffix: " ms",
      },
      cx
    );

    this.demoSparks = [
      {
        title: "Line (min/max)",
        ctrl: this.ui.use(
          new SparklineController(),
          {
            id: "spark-line",
            type: "line",
            values: [12, 18, 15, 24, 19, 28, 22, 26],
            showMinMax: true,
            normalRange: [14, 24],
            color: "ansi4",
            height: 38,
          },
          cx
        ),
      },
      {
        title: "Columns ±",
        ctrl: this.ui.use(
          new SparklineController(),
          {
            id: "spark-column",
            type: "column",
            values: [6, 10, -4, 12, -7, 15, 8, -2],
            color: "ansi6",
            height: 38,
          },
          cx
        ),
      },
      {
        title: "Win / Loss",
        ctrl: this.ui.use(
          new SparklineController(),
          {
            id: "spark-winloss",
            type: "winLoss",
            values: [1, 1, -1, 1, 0, 1, -1, 1, 1],
            valueFormat: "outcome",
            height: 38,
          },
          cx
        ),
      },
      {
        title: "Bullet Target",
        ctrl: this.ui.use(
          new SparklineController(),
          {
            id: "spark-bullet",
            type: "bullet",
            values: { value: 78, target: 85, ranges: [50, 80, 100] },
            valueFormat: "percent",
            color: "ansi2",
            height: 38,
          },
          cx
        ),
      },
    ];

    // TWO coexisting DataTableController instances (proving zero ID/scope collisions)
    this.servicesTable = this.ui.use(
      new DataTableController(),
      {
        id: "services-table",
        title: "Services Health (Table Instance #1)",
        subtitle: "Custom status filters + inline sparkline column + expandable rows",
        placeholder: "Search services or regions…",
        rows: makeServicesRows(),
        searchKeys: ["region"],
        statusFilters: [
          { value: "all", label: "All" },
          { value: "healthy", label: "Healthy" },
          { value: "degraded", label: "Degraded" },
          { value: "offline", label: "Offline" },
        ],
        pageSize: 4,
        columns: [
          { key: "name", label: "Service", width: 150, min: 110 },
          { key: "region", label: "Region", width: 110, min: 90 },
          {
            key: "latency",
            label: "Latency trend",
            type: "sparkline",
            width: 120,
            min: 95,
            sparkline: { type: "line", sortBy: "last", showMinMax: true, suffix: " ms", color: "ansi4" },
          },
          { key: "status", label: "Status", type: "status", width: 100, min: 85 },
          { key: "duration", label: "P95", type: "duration", width: 80, min: 70 },
        ],
        onRowClick: (row, cx) => {
          this.lastEvent = `Table #1 clicked service: ${row.name}`;
          cx.notify();
        },
      },
      cx
    );

    this.deploymentsTable = this.ui.use(
      new DataTableController(),
      {
        id: "deployments-table",
        title: "Recent Deployments (Table Instance #2)",
        subtitle: "Independent search, sorting, selection & filter state on the same view",
        placeholder: "Search releases, envs, authors…",
        rows: makeDeploymentsRows(),
        searchKeys: ["author", "env"],
        statusFilters: [
          { value: "all", label: "All" },
          { value: "deployed", label: "Deployed" },
          { value: "running", label: "Running" },
          { value: "rolled_back", label: "Rolled back" },
        ],
        pageSize: 4,
        columns: [
          { key: "release", label: "Release", width: 145, min: 110 },
          { key: "env", label: "Environment", width: 105, min: 85 },
          {
            key: "status",
            label: "State",
            type: "status",
            width: 115,
            min: 90,
            statusLabels: { deployed: "Deployed", running: "Running", rolled_back: "Rolled back" },
          },
          { key: "duration", label: "Rollout", type: "duration", width: 85, min: 70 },
          { key: "author", label: "Author", width: 95, min: 75 },
        ],
        onRowClick: (row, cx) => {
          this.lastEvent = `Table #2 clicked release: ${row.release}`;
          cx.notify();
        },
      },
      cx
    );

    // TWO coexisting TimeSeriesController instances (proving zero ID/scope collisions)
    this.latencyChart = this.ui.use(
      new TimeSeriesController(),
      {
        id: "api-latency-chart",
        title: "API Latency (Chart Instance #1)",
        subtitle: "Auto-computed domain · hover, drag-to-zoom, or use ←/→ keys",
        data: makeLatencySeries(),
        series: [
          { id: "p50", name: "p50", color: "ansi4" },
          { id: "p99", name: "p99", color: "ansi5" },
        ],
        domain: null,
        unit: " ms",
        ranges: [15, 30, 60],
        defaultRange: 30,
        defaultMode: "area",
      },
      cx
    );

    this.throughputChart = this.ui.use(
      new TimeSeriesController(),
      {
        id: "throughput-chart",
        title: "Request Throughput (Chart Instance #2)",
        subtitle: "Independent range, legend toggles, brush zoom & hover state",
        data: makeThroughputSeries(),
        series: [
          { id: "ingress", name: "Ingress", color: "ansi2" },
          { id: "egress", name: "Egress", color: "ansi6" },
        ],
        domain: null,
        unit: " req/s",
        ranges: [15, 30, 60],
        defaultRange: 60,
        defaultMode: "line",
      },
      cx
    );
  }

  update(props) {
    if (props?.tab && ["primitives", "forms", "data", "quickstart"].includes(props.tab)) {
      this.tabs.setValue(props.tab);
    }
  }

  resetDemo(cx) {
    this.loadingDemo = false;
    this.selectedDemo = true;
    this.clickCount = 0;
    this.tags = DEFAULT_TAGS.map((item) => ({ ...item }));
    this.dismissedAlerts.clear();
    this.progress = 64;
    this.stepIndex = 1;
    this.activeCrumb = "Components";
    this.autoRefresh = true;
    this.exposeStateToggle = true;
    this.themeDensity = "comfortable";
    this.viewMode = "grid";
    this.nameInput.set_value("herdr-metrics");
    this.filterBarCtrl.clear(cx);
    this.servicesTable.update({ action: "reset" });
    this.deploymentsTable.update({ action: "reset" });
    this.latencyChart.update({ action: "reset" });
    this.throughputChart.update({ action: "reset" });
    this.lastEvent = "Showcase state reset to defaults.";
    cx?.notify();
  }

  sendToast(level, cx) {
    if (checking()) return;
    this.toastCount += 1;
    const copy = {
      info: { title: "Registry synced", description: "8 components checked against local manifest." },
      success: { title: "Component installed", description: "Added table, chart, forms & toasts to ui/." },
      warning: { title: "Local edit detected", description: "ui/core.js has local changes; preserved on update." },
      error: { title: "Check failed", description: "Sample error toast demonstrating semantic styling." },
    }[level] ?? { title: "Notification", description: "Sample toast." };
    this.toasts.show({ ...copy, level, key: `${level}-${this.toastCount}` });
    this.lastEvent = `Triggered ${level} toast (#${this.toastCount})`;
    cx?.notify();
  }

  launchConfirm(variant, cx) {
    const isDanger = variant === "danger";
    openConfirmDialog({
      title: isDanger ? "Overwrite modified UI files?" : "Apply registry update?",
      description: isDanger
        ? "Passing --force replaces locally customized files in mods/my-mod/ui/."
        : "Clean outdated files will be refreshed while keeping your local edits intact.",
      confirmLabel: isDanger ? "Overwrite files" : "Update now",
      cancelLabel: "Cancel",
      variant,
      onConfirm: (nextCx) => {
        this.lastEvent = `Confirmed ${variant} dialog.`;
        this.sendToast(isDanger ? "warning" : "success", nextCx);
        nextCx?.notify();
      },
      onCancel: (nextCx) => {
        this.lastEvent = `Cancelled ${variant} dialog.`;
        nextCx?.notify();
      },
    });
    cx?.notify();
  }

  launchDrawer(cx) {
    openDrawer({
      title: "Component Inspector Drawer",
      description: "Native edge sheet via window.open_sheet_at(\"right\", …)",
      side: "right",
      renderContent: (closeDrawer) =>
        v_flex()
          .gap(12)
          .child(
            Alert("drawer-info-alert", {
              variant: "info",
              title: "Self-contained mod UI",
              description: "All controls inside this drawer share the active Herdr theme tokens.",
            })
          )
          .child(
            KeyValue([
              { label: "Active tab", value: this.tabs.value },
              { label: "Environment", value: this.selectCtrl.value ?? "—" },
              { label: "Selected component", value: this.comboboxCtrl.value ?? "—" },
              { label: "Density", value: this.themeDensity },
            ])
          )
          .child(
            CodeBlock("drawer-cli-snippet", {
              language: "bash",
              code: "herdr-ui add my-mod forms table chart",
            })
          )
          .child(
            h_flex()
              .justify_end()
              .gap(8)
              .child(
                Button("drawer-done-btn", {
                  label: "Close drawer",
                  variant: "primary",
                  onClick: (_e, nextCx) => closeDrawer(nextCx),
                })
              )
          ),
      onClose: (nextCx) => {
        this.lastEvent = "Closed inspector drawer.";
        nextCx?.notify();
      },
    });
    cx?.notify();
  }

  runPaletteCommand(cmdId, cx) {
    if (cmdId.startsWith("tab-")) {
      this.tabs.setValue(cmdId.slice(4), cx);
      this.pageScroll.scroll_to_item(0);
    } else if (cmdId === "toggle-loading") {
      this.loadingDemo = !this.loadingDemo;
    } else if (cmdId === "fire-toast") {
      this.sendToast("success", cx);
    } else if (cmdId === "open-drawer") {
      this.launchDrawer(cx);
    } else if (cmdId === "open-confirm") {
      this.launchConfirm("primary", cx);
    } else if (cmdId === "reset-all") {
      this.resetDemo(cx);
      return;
    }
    this.lastEvent = `Palette ran: ${cmdId}`;
    cx?.notify();
  }

  exposeShowcaseState() {
    scopeUI(
      "showcase",
      {
        mounted: true,
        activeTab: this.tabs.value,
        clickCount: this.clickCount,
        loadingDemo: this.loadingDemo,
        progress: this.progress,
        stepIndex: this.stepIndex,
        tagCount: this.tags.length,
        form: {
          name: this.nameInput.value(),
          autoRefresh: this.autoRefresh,
          exposeState: this.exposeStateToggle,
          density: this.themeDensity,
          viewMode: this.viewMode,
          select: this.selectCtrl.value,
          combobox: this.comboboxCtrl.value,
          filterBar: this.filterBarCtrl.state(),
        },
        tables: {
          services: { id: this.servicesTable.id, status: this.servicesTable.status, selected: this.servicesTable.selected.size },
          deployments: { id: this.deploymentsTable.id, status: this.deploymentsTable.status, selected: this.deploymentsTable.selected.size },
        },
        charts: {
          latency: { id: this.latencyChart.id, minutes: this.latencyChart.minutes, mode: this.latencyChart.mode },
          throughput: { id: this.throughputChart.id, minutes: this.throughputChart.minutes, mode: this.throughputChart.mode },
        },
        lastEvent: this.lastEvent,
      },
      { expose: true, scope: "herdr_ui" }
    );
  }

  renderPrimitivesTab(cx, t) {
    const remainingAlerts = [
      { id: "info", variant: "info", title: "Theme-aware surfaces", description: "Every primitive reads semantic theme() tokens for light and dark layouts." },
      { id: "success", variant: "success", title: "Zero JS timers", description: "Spinner, Skeleton, and CopyButton rely on native GPUI .spin(), .loop(), and cx.sleep()." },
      { id: "warning", variant: "warning", title: "Local ownership", description: "herdr-ui update skips locally modified files unless --force is passed." },
      { id: "error", variant: "error", title: "Validation example", description: "Semantic danger styling with optional action and dismiss hook." },
    ].filter((item) => !this.dismissedAlerts.has(item.id));

    return v_flex()
      .w_full()
      .gap(14)
      .child(
        Card("prim-buttons-card", {
          title: "Buttons & Icon Buttons",
          subtitle: "Variants, sizes, icons, native .spin() loading, selected & disabled states",
          extra: Badge(`Clicks: ${this.clickCount}`, { variant: "info" }),
        })
          .child(
            h_flex()
              .flex_wrap()
              .items_center()
              .gap(8)
              .child(Button("btn-primary", { label: "Primary", variant: "primary", icon: "plus", onClick: (_e, cx) => { this.clickCount++; this.lastEvent = "Clicked Primary button"; cx.notify(); } }))
              .child(Button("btn-secondary", { label: "Secondary", variant: "secondary", onClick: (_e, cx) => { this.clickCount++; this.lastEvent = "Clicked Secondary button"; cx.notify(); } }))
              .child(Button("btn-outline", { label: "Outline", variant: "outline", iconRight: "chevron-right", onClick: (_e, cx) => { this.clickCount++; this.lastEvent = "Clicked Outline button"; cx.notify(); } }))
              .child(Button("btn-ghost", { label: "Ghost", variant: "ghost", selected: this.selectedDemo, onClick: (_e, cx) => { this.selectedDemo = !this.selectedDemo; this.lastEvent = `Toggled Ghost selected=${this.selectedDemo}`; cx.notify(); } }))
              .child(Button("btn-danger", { label: "Danger", variant: "danger", icon: "alert", onClick: (_e, cx) => { this.clickCount++; this.lastEvent = "Clicked Danger button"; cx.notify(); } }))
              .child(Button("btn-disabled", { label: "Disabled", variant: "secondary", disabled: true }))
          )
          .child(
            h_flex()
              .flex_wrap()
              .items_center()
              .gap(8)
              .child(Button("btn-sm", { label: "Small", variant: "outline", size: "sm", onClick: (_e, cx) => { this.lastEvent = "Size sm"; cx.notify(); } }))
              .child(Button("btn-md", { label: "Medium", variant: "outline", size: "md", onClick: (_e, cx) => { this.lastEvent = "Size md"; cx.notify(); } }))
              .child(Button("btn-lg", { label: "Large", variant: "outline", size: "lg", onClick: (_e, cx) => { this.lastEvent = "Size lg"; cx.notify(); } }))
              .child(Button("btn-loading-demo", { label: this.loadingDemo ? "Deploying…" : "Loading preview", variant: "primary", loading: this.loadingDemo }))
              .child(
                Button("btn-toggle-loading", {
                  label: this.loadingDemo ? "Stop loading" : "Toggle loading",
                  variant: "ghost",
                  size: "sm",
                  onClick: (_e, cx) => {
                    this.loadingDemo = !this.loadingDemo;
                    this.lastEvent = `Loading state: ${this.loadingDemo}`;
                    cx.notify();
                  },
                })
              )
          )
          .child(Divider({ label: "IconButton" }))
          .child(
            h_flex()
              .items_center()
              .gap(6)
              .child(IconButton("ib-plus", { icon: "plus", label: "Add item", variant: "primary", onClick: (_e, cx) => { this.clickCount++; cx.notify(); } }))
              .child(IconButton("ib-edit", { icon: "edit", label: "Edit item", variant: "secondary", onClick: (_e, cx) => { this.lastEvent = "IconButton: edit"; cx.notify(); } }))
              .child(IconButton("ib-search", { icon: "search", label: "Search", variant: "outline", onClick: (_e, cx) => { this.paletteCtrl.open(cx); } }))
              .child(IconButton("ib-settings", { icon: "settings", label: "Settings", variant: "ghost", selected: true, onClick: (_e, cx) => { this.lastEvent = "IconButton: settings"; cx.notify(); } }))
              .child(IconButton("ib-close", { icon: "close", label: "Close", variant: "danger", size: "sm", onClick: (_e, cx) => { this.lastEvent = "IconButton: close"; cx.notify(); } }))
          )
      )
      .child(
        Card("prim-badges-card", {
          title: "Badges, Status Pills & Removable Tags",
          subtitle: "Semantic tones, dot/spinner indicators, and interactive removable chips",
          extra:
            this.tags.length < DEFAULT_TAGS.length
              ? Button("restore-tags", {
                  label: "Restore tags",
                  variant: "ghost",
                  size: "sm",
                  icon: "undo",
                  onClick: (_e, cx) => {
                    this.tags = DEFAULT_TAGS.map((item) => ({ ...item }));
                    cx.notify();
                  },
                })
              : null,
        })
          .child(
            h_flex()
              .flex_wrap()
              .gap(6)
              .child(Badge("Neutral", { variant: "neutral" }))
              .child(Badge("Info", { variant: "info", dot: true }))
              .child(Badge("Success", { variant: "success", dot: true }))
              .child(Badge("Warning", { variant: "warning", dot: true }))
              .child(Badge("Error", { variant: "error", dot: true }))
              .child(Badge("Working", { variant: "working", spinning: true }))
              .child(Badge("Blocked", { variant: "blocked", dot: true }))
              .child(Badge("Done", { variant: "done", dot: true }))
          )
          .child(Divider({ label: "Removable Tag chips" }))
          .child(
            h_flex()
              .flex_wrap()
              .gap(6)
              .children(
                this.tags.map((tag) =>
                  Tag(tag.label, {
                    id: `tag-${tag.id}`,
                    variant: tag.variant,
                    onRemove: (_e, cx) => {
                      this.tags = this.tags.filter((item) => item.id !== tag.id);
                      this.lastEvent = `Removed tag: ${tag.label}`;
                      cx.notify();
                    },
                  })
                )
              )
              .when(this.tags.length === 0, (row) => row.child(text("All tags removed — click Restore tags above.", t.dim, 11.5)))
          )
      )
      .child(
        Section("prim-kpi-section", {
          title: "KPI StatCards & KeyValue Metadata",
          subtitle: "Composable dashboards with inline sparklines and compact metadata rows",
        })
          .child(
            h_flex()
              .w_full()
              .gap(10)
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(
                    StatCard("stat-components", {
                      title: "Registry Modules",
                      value: "8",
                      comparison: "+100% native",
                      tone: "info",
                      badge: "Zero deps",
                      description: "Modular copy-sync packages",
                    })
                  )
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(
                    StatCard("stat-latency", {
                      title: "Median Frame Time",
                      value: "1.9 ms",
                      comparison: "-14% vs prev",
                      tone: "success",
                      badge: "GPU",
                      chart: this.kpiSpark.render(cx),
                    })
                  )
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(
                    StatCard("stat-icons", {
                      title: "Bundled SVG Icons",
                      value: "27",
                      tone: "working",
                      stats: [
                        { label: "Core", value: "21" },
                        { label: "Extra", value: "6" },
                      ],
                    })
                  )
              )
          )
          .child(
            KeyValue(
              [
                { label: "Icon prefix", value: "mods/herdr-ui/ui/icons", mono: true },
                { label: "Lifecycle helper", value: "UIHost (track / use / dispose)", mono: true },
                { label: "State scope", value: Badge("workbench.ui.herdr_ui", { variant: "success", dot: true }) },
              ],
              { compact: true }
            )
          )
      )
      .child(
        Card("prim-feedback-card", {
          title: "Progress, Loading Indicators & Alerts",
          subtitle: "ProgressBar, Spinner, Skeleton shimmer, dismissible Alerts & EmptyState",
          extra: h_flex()
            .gap(6)
            .child(Button("prog-dec", { label: "-10%", variant: "outline", size: "sm", onClick: (_e, cx) => { this.progress = Math.max(0, this.progress - 10); cx.notify(); } }))
            .child(Button("prog-inc", { label: "+10%", variant: "outline", size: "sm", onClick: (_e, cx) => { this.progress = Math.min(100, this.progress + 10); cx.notify(); } })),
        })
          .child(ProgressBar("demo-progress", { value: this.progress, max: 100, label: "Registry verification", showPercent: true, variant: this.progress >= 100 ? "success" : "primary" }))
          .child(
            h_flex()
              .w_full()
              .gap(12)
              .items_center()
              .child(
                h_flex()
                  .items_center()
                  .gap(8)
                  .child(Spinner({ size: 16 }))
                  .child(text("Native GPU Spinner", t.muted, 11.5))
              )
              .child(Divider({ vertical: true }))
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(6)
                  .child(Skeleton({ height: 12, width: 180 }))
                  .child(Skeleton({ height: 10 }))
              )
          )
          .child(
            v_flex()
              .gap(8)
              .children(
                remainingAlerts.map((item) =>
                  Alert(`alert-${item.id}`, {
                    variant: item.variant,
                    title: item.title,
                    description: item.description,
                    action:
                      item.id === "error"
                        ? Button("alert-retry-btn", {
                            label: "Retry check",
                            size: "sm",
                            variant: "outline",
                            onClick: (_e, cx) => {
                              this.lastEvent = "Clicked Alert inline action";
                              cx.notify();
                            },
                          })
                        : null,
                    onDismiss: (_e, cx) => {
                      this.dismissedAlerts.add(item.id);
                      this.lastEvent = `Dismissed ${item.variant} alert`;
                      cx.notify();
                    },
                  })
                )
              )
              .when(remainingAlerts.length === 0, (box) =>
                box.child(
                  EmptyState("alerts-empty", {
                    icon: "check",
                    title: "All alerts dismissed",
                    description: "This EmptyState appears once every sample alert above is dismissed.",
                    action: Button("restore-alerts-btn", {
                      label: "Restore alerts",
                      variant: "primary",
                      size: "sm",
                      onClick: (_e, cx) => {
                        this.dismissedAlerts.clear();
                        cx.notify();
                      },
                    }),
                    secondaryAction: Button("empty-secondary-btn", {
                      label: "Open docs tab",
                      variant: "ghost",
                      size: "sm",
                      onClick: (_e, cx) => this.tabs.setValue("quickstart", cx),
                    }),
                  })
                )
              )
          )
          .when(remainingAlerts.length > 0, (card) =>
            card.child(
              EmptyState("sample-empty-state", {
                icon: "layers",
                title: "EmptyState preview",
                description: "Standardized centered placeholder with icon, copy, and primary + secondary actions.",
                action: Button("empty-cta", {
                  label: "Create item",
                  variant: "primary",
                  size: "sm",
                  icon: "plus",
                  onClick: (_e, cx) => {
                    this.lastEvent = "EmptyState primary CTA clicked";
                    cx.notify();
                  },
                }),
                secondaryAction: Button("empty-learn", {
                  label: "Quick Start",
                  variant: "outline",
                  size: "sm",
                  onClick: (_e, cx) => this.tabs.setValue("quickstart", cx),
                }),
              })
            )
          )
      )
      .child(
        Card("prim-dev-card", {
          title: "Navigation & Developer Display",
          subtitle: "Breadcrumb, Steps, Kbd shortcuts, CopyButton & CodeBlock",
          extra: h_flex()
            .gap(6)
            .child(Button("step-prev", { label: "Prev", size: "sm", variant: "outline", disabled: this.stepIndex <= 0, onClick: (_e, cx) => { this.stepIndex = Math.max(0, this.stepIndex - 1); cx.notify(); } }))
            .child(Button("step-next", { label: "Next", size: "sm", variant: "primary", disabled: this.stepIndex >= 2, onClick: (_e, cx) => { this.stepIndex = Math.min(2, this.stepIndex + 1); cx.notify(); } })),
        })
          .child(
            h_flex()
              .w_full()
              .items_center()
              .justify_between()
              .flex_wrap()
              .gap(8)
              .child(
                Breadcrumb("demo-breadcrumb", [
                  { label: "Herdr", icon: "layers", onClick: (_e, cx) => { this.activeCrumb = "Herdr"; this.lastEvent = "Breadcrumb: Herdr"; cx.notify(); } },
                  { label: "Mods", onClick: (_e, cx) => { this.activeCrumb = "Mods"; this.lastEvent = "Breadcrumb: Mods"; cx.notify(); } },
                  { label: this.activeCrumb },
                ])
              )
              .child(
                h_flex()
                  .items_center()
                  .gap(8)
                  .child(text("Shortcuts:", t.dim, 11))
                  .child(Kbd(["⌘", "K"]))
                  .child(Kbd(["⇧", "⌘", "P"]))
                  .child(CopyButton("demo-copy-btn", { text: "import { Button, Card } from \"./ui/index.js\";", label: "Copy import" }))
              )
          )
          .child(
            Steps(
              "demo-steps",
              [
                { title: "Initialize", description: "herdr-ui init my-mod" },
                { title: "Add widgets", description: "forms, table, chart" },
                { title: "Verify", description: "herdr-app check" },
              ],
              { current: this.stepIndex }
            )
          )
          .child(
            CodeBlock("prim-code-block", {
              language: "javascript",
              code: 'import { UIHost, Card, Button, Badge } from "./ui/index.js";\n\nconst card = Card("status", { title: "Cluster", extra: Badge("Live", { variant: "success", dot: true }) })\n  .child(Button("deploy", { label: "Deploy", variant: "primary" }));',
            })
          )
      );
  }

  renderFormsTab(cx, t) {
    const nameError = validateField(this.nameInput.value(), {
      required: true,
      minLength: 3,
      pattern: /^[a-z0-9-]+$/,
      message: "Use lowercase letters, numbers, and hyphens (min 3 chars).",
    });

    return v_flex()
      .w_full()
      .gap(14)
      .child(
        Card("forms-inputs-card", {
          title: "Form Fields & Text Controls",
          subtitle: "FormField wrapper with required indicator, live validation error, StyledInput & StyledTextarea",
        })
          .child(
            FormField({
              label: "Mod identifier",
              required: true,
              helper: "Used to stamp mods/<mod-name>/ui/icons in ui/config.js",
              error: nameError ?? "",
              child: StyledInput(this.nameInput, { error: Boolean(nameError), size: "md" }),
            })
          )
          .child(
            FormField({
              label: "Description",
              helper: `${this.notesInput.value().length} characters`,
              child: StyledTextarea(this.notesInput, { height: 80 }),
            })
          )
      )
      .child(
        Card("forms-toggles-card", {
          title: "Selection & Toggle Controls",
          subtitle: "StyledCheckbox, StyledSwitch, StyledRadioGroup & SegmentedControl",
        })
          .child(
            h_flex()
              .w_full()
              .gap(16)
              .items_start()
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(8)
                  .child(
                    StyledCheckbox("demo-checkbox", {
                      checked: this.autoRefresh,
                      label: "Auto-refresh telemetry",
                      description: "Keep live charts synchronized with backend updates.",
                      onChange: (next, cx) => {
                        this.autoRefresh = next;
                        this.lastEvent = `Checkbox autoRefresh=${next}`;
                        cx.notify();
                      },
                    })
                  )
                  .child(
                    StyledSwitch("demo-switch", {
                      checked: this.exposeStateToggle,
                      label: "Expose UI state",
                      description: "Publish JSON snapshots under workbench.ui.*",
                      onChange: (next, cx) => {
                        this.exposeStateToggle = next;
                        this.lastEvent = `Switch exposeState=${next}`;
                        cx.notify();
                      },
                    })
                  )
              )
              .child(
                v_flex()
                  .flex_1()
                  .min_w(0)
                  .gap(10)
                  .child(
                    FormField({
                      label: "Layout density",
                      child: StyledRadioGroup("demo-radio", {
                        value: this.themeDensity,
                        axis: "horizontal",
                        options: [
                          { value: "compact", label: "Compact" },
                          { value: "comfortable", label: "Comfortable" },
                          { value: "spacious", label: "Spacious" },
                        ],
                        onChange: (val, cx) => {
                          this.themeDensity = val;
                          this.lastEvent = `Radio density=${val}`;
                          cx.notify();
                        },
                      }),
                    })
                  )
                  .child(
                    FormField({
                      label: "View layout",
                      child: SegmentedControl("demo-segmented", {
                        value: this.viewMode,
                        options: [
                          { value: "list", label: "List", icon: "layers" },
                          { value: "grid", label: "Grid", icon: "inspect" },
                          { value: "split", label: "Split", icon: "activity" },
                        ],
                        onChange: (val, cx) => {
                          this.viewMode = val;
                          this.lastEvent = `SegmentedControl=${val}`;
                          cx.notify();
                        },
                      }),
                    })
                  )
              )
          )
      )
      .child(
        Card("forms-pickers-card", {
          title: "Pickers, Action Menu & FilterBar",
          subtitle: "SelectController, ComboboxController, DropdownMenuController & FilterBarController (menus built lazily when open)",
        })
          .child(
            h_flex()
              .w_full()
              .gap(12)
              .items_end()
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(FormField({ label: "SelectController", child: this.selectCtrl.render(cx) }))
              )
              .child(
                div()
                  .flex_1()
                  .min_w(0)
                  .child(FormField({ label: "ComboboxController (searchable)", child: this.comboboxCtrl.render(cx) }))
              )
              .child(div().flex_none().child(this.dropdownCtrl.render(cx)))
          )
          .child(Divider({ label: "FilterBarController" }))
          .child(this.filterBarCtrl.render(cx))
      )
      .child(
        Card("forms-overlays-card", {
          title: "Dialogs, Drawers & Command Palette",
          subtitle: "Native overlays via openConfirmDialog, openDrawer & CommandPaletteController",
        })
          .child(
            h_flex()
              .flex_wrap()
              .items_center()
              .gap(8)
              .child(
                Button("open-confirm-primary", {
                  label: "Confirm Dialog",
                  variant: "primary",
                  icon: "check",
                  onClick: (_e, cx) => this.launchConfirm("primary", cx),
                })
              )
              .child(
                Button("open-confirm-danger", {
                  label: "Danger Confirm",
                  variant: "danger",
                  icon: "alert",
                  onClick: (_e, cx) => this.launchConfirm("danger", cx),
                })
              )
              .child(
                Button("open-drawer-btn", {
                  label: "Open Right Drawer",
                  variant: "secondary",
                  icon: "inspect",
                  onClick: (_e, cx) => this.launchDrawer(cx),
                })
              )
              .child(
                Button("open-palette-inline-btn", {
                  label: "Open Command Palette",
                  variant: "outline",
                  icon: "search",
                  onClick: (_e, cx) => this.paletteCtrl.open(cx),
                })
              )
          )
          .child(text("Tip: Both openConfirmDialog and openDrawer support Escape dismissal and live theme switching.", t.dim, 11))
      );
  }

  renderDataTab(cx, t) {
    return v_flex()
      .w_full()
      .gap(14)
      .child(
        Card("data-toasts-card", {
          title: "Scoped ToastCenter",
          subtitle: "Fire semantic notifications via createWorkbenchToastTransport() (safe during herdr-app check)",
          extra: Badge(`Sent: ${this.toastCount}`, { variant: "neutral" }),
        }).child(
          h_flex()
            .flex_wrap()
            .gap(8)
            .child(Button("toast-info", { label: "Info toast", variant: "secondary", size: "sm", onClick: (_e, cx) => this.sendToast("info", cx) }))
            .child(Button("toast-success", { label: "Success toast", variant: "primary", size: "sm", onClick: (_e, cx) => this.sendToast("success", cx) }))
            .child(Button("toast-warning", { label: "Warning toast", variant: "outline", size: "sm", onClick: (_e, cx) => this.sendToast("warning", cx) }))
            .child(Button("toast-error", { label: "Error toast", variant: "danger", size: "sm", onClick: (_e, cx) => this.sendToast("error", cx) }))
            .child(
              Button("toast-clear", {
                label: "Clear",
                variant: "ghost",
                size: "sm",
                icon: "close",
                onClick: (_e, cx) => {
                  if (!checking()) this.toasts.clear();
                  this.lastEvent = "Cleared active toasts";
                  cx.notify();
                },
              })
            )
        )
      )
      .child(
        Card("data-sparks-card", {
          title: "SparklineController Micro-Charts",
          subtitle: "Hover or focus any sparkline and press ← / → to inspect individual data points",
        }).child(
          h_flex()
            .w_full()
            .gap(10)
            .children(
              this.demoSparks.map((item, idx) =>
                v_flex()
                  .id(`spark-tile-${idx}`)
                  .flex_1()
                  .min_w(0)
                  .p(10)
                  .gap(6)
                  .rounded(8)
                  .bg(t.surface)
                  .border_1()
                  .border_color(t.border)
                  .child(text(item.title, t.muted, 11).font_medium())
                  .child(item.ctrl.render(cx))
              )
            )
        )
      )
      .child(
        Section("data-tables-section", {
          title: "Coexisting DataTableController Instances",
          subtitle: "Two independent tables rendered simultaneously — zero GPUI element ID or scope collisions",
          extra: Badge("2 instances", { variant: "success", dot: true }),
        })
          .child(this.servicesTable.render(cx))
          .child(this.deploymentsTable.render(cx))
      )
      .child(
        Section("data-charts-section", {
          title: "Coexisting TimeSeriesController Instances",
          subtitle: "Two independent time-series charts with auto-domains, range buttons, and drag-to-zoom",
          extra: Badge("2 instances", { variant: "info", dot: true }),
        })
          .child(this.latencyChart.render(cx))
          .child(this.throughputChart.render(cx))
      );
  }

  renderQuickStartTab() {
    const cli = "npx herdr-ui";
    return v_flex()
      .w_full()
      .gap(14)
      .child(
        Card("qs-steps-card", {
          title: "Adopt Herdr UI in 3 Steps",
          subtitle: "Shadcn-style copy/sync registry — zero cross-mod ../ imports and automatic mod.clone support",
        })
          .child(
            Steps(
              "qs-steps",
              [
                { title: "Init", description: "Stamp ui/config.js + core" },
                { title: "Add", description: "Pull forms, tables, charts" },
                { title: "Check", description: "Run herdr-app check" },
              ],
              { current: 2 }
            )
          )
          .child(
            CodeBlock("qs-init-code", {
              language: "bash",
              code: `# 1. Inspect available components\n${cli} list\n\n# 2. Initialize ui/ inside your mod (stamps iconPrefix automatically)\n${cli} init my-mod\n\n# 3. Add components (dependency closure + icons + barrel index.js updated)\n${cli} add my-mod forms table chart tabs toasts`,
            })
          )
      )
      .child(
        Card("qs-usage-card", {
          title: "Minimal Consumer Mod Example",
          subtitle: "Import everything from ./ui/index.js and release handles in one line via UIHost",
        }).child(
          CodeBlock("qs-main-code", {
            language: "javascript",
            code: [
              'import { View } from "gpui-kit";',
              'import { v_flex } from "gpui-base";',
              'import { UIHost, Card, Button, Badge, DataTableController } from "./ui/index.js";',
              "",
              "export default class MyMod extends View {",
              "  init(_props, cx) {",
              "    this.ui = new UIHost();",
              "    this.table = this.ui.use(new DataTableController(), { id: \"jobs\", rows, columns }, cx);",
              "  }",
              "  render(cx) {",
              '    return v_flex().size_full().p(14).gap(12).child(',
              '      Card("jobs", { title: "Jobs", extra: Badge("Live", { variant: "success", dot: true }) })',
              "        .child(this.table.render(cx))",
              '        .child(Button("run", { label: "Run", variant: "primary" }))',
              "    );",
              "  }",
              "  close() { this.ui.dispose(); }",
              "}",
            ].join("\n"),
          })
        )
      )
      .child(
        Card("qs-sync-card", {
          title: "Diff, Update & Validate",
          subtitle: "Keep upstream bugfixes flowing while preserving your local component edits",
        }).child(
          CodeBlock("qs-sync-code", {
            language: "bash",
            code: `# Check clean / modified / outdated status\n${cli} diff my-mod\n\n# Update clean outdated files (preserves local edits)\n${cli} update my-mod\n\n# Validate your mod with Herdr\nherdr-app check ~/.config/herdr-app/mods/my-mod`,
          })
        )
      );
  }

  render(cx) {
    const t = theme();
    this.exposeShowcaseState();

    const activeTab = this.tabs.value;
    let body;
    if (activeTab === "forms") body = this.renderFormsTab(cx, t);
    else if (activeTab === "data") body = this.renderDataTab(cx, t);
    else if (activeTab === "quickstart") body = this.renderQuickStartTab();
    else body = this.renderPrimitivesTab(cx, t);

    return v_flex()
      .id("herdr-ui-showcase")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(12)
      .child(
        h_flex()
          .id("showcase-header")
          .flex_none()
          .px(16)
          .py(12)
          .gap(10)
          .items_center()
          .justify_between()
          .border_b(1)
          .border_color(t.border)
          .bg(t.surface)
          .child(
            h_flex()
              .items_center()
              .gap(8)
              .min_w(0)
              .child(Icon("layers", 18, t.accent))
              .child(
                v_flex()
                  .min_w(0)
                  .gap(1)
                  .child(
                    h_flex()
                      .items_center()
                      .gap(7)
                      .child(text("Herdr UI", t.foreground, 15).font_semibold())
                      .child(Badge("Component Library", { variant: "info" }))
                  )
                  .child(text("DaisyUI/shadcn-style native GPUI primitives, forms & multi-instance widgets", t.muted, 11).truncate())
              )
          )
          .child(
            h_flex()
              .flex_none()
              .items_center()
              .gap(8)
              .child(this.paletteCtrl.render(cx))
              .child(
                IconButton("showcase-reset-btn", {
                  icon: "undo",
                  label: "Reset demo state",
                  variant: "ghost",
                  size: "md",
                  onClick: (_e, cx) => this.resetDemo(cx),
                })
              )
          )
      )
      .child(
        div()
          .id("showcase-tab-bar")
          .flex_none()
          .px(16)
          .py(10)
          .border_b(1)
          .border_color(t.border)
          .child(this.tabs.render(cx))
      )
      .child(
        v_flex()
          .id("showcase-scroll-body")
          .track_scroll(this.pageScroll)
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .px(16)
          .py(14)
          .child(body)
      )
      .child(
        h_flex()
          .id("showcase-footer")
          .flex_none()
          .min_h(30)
          .px(16)
          .py(6)
          .gap(8)
          .items_center()
          .justify_between()
          .border_t(1)
          .border_color(t.border)
          .bg(t.surface)
          .child(text(this.lastEvent, t.muted, 11).truncate())
          .child(text("workbench.ui.herdr_ui", t.dim, 10.5).font_family("Menlo").flex_none())
      );
  }

  close() {
    scopeUI("showcase", { mounted: false }, { expose: true, scope: "herdr_ui" });
    if (!checking()) {
      try {
        this.toasts?.clear();
      } catch {
        // Ignore teardown toast errors.
      }
    }
    this.ui?.dispose();
  }
}
