import { View, div } from "gpui-kit";
import { Input, InputState, TextareaState, ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, closeOverlay, nextCommand, openOverlay, props as modProps, settings, shared, theme } from "herdr";
import { GALLERY_SECTIONS, GALLERY_EXAMPLES, searchExamples } from "./gallery-catalog.js";
import {
  UIHost,
  uiConfig,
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
  createToastTransport,
  DataStateView,
  FreshnessBadge,
  NotificationInbox,
  NotificationInboxController,
  TreeGridController,
  TimelineGanttController,
  StructuredFormController,
  MasterDetailController,
  ComparisonMatrixController,
  ChartController,
  FlowGraphController,
  sampleFlow,
  ArtifactHost,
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

function makeShowcaseTreeNodes() {
  return [
    {
      id: "release-train",
      cells: { name: "Release Train v2.0", status: "running", duration: 185, owner: "platform" },
      expanded: true,
      children: [
        {
          id: "build-stage",
          cells: { name: "Build & Package", status: "done", duration: 64, owner: "ci-bot" },
          expanded: true,
          children: [
            { id: "ui-bundle", cells: { name: "GPUI Registry Check", status: "done", duration: 22, owner: "packager" } },
            { id: "unit-suite", cells: { name: "Pure Model Tests", status: "done", duration: 42, owner: "verifier" } },
          ],
        },
        {
          id: "rollout-stage",
          cells: { name: "Canary Rollout", status: "working", duration: 121, owner: "sre" },
          children: [
            { id: "eu-canary", cells: { name: "eu-central-1", status: "done", duration: 54, owner: "sre" } },
            { id: "us-canary", cells: { name: "us-east-1", status: "warning", duration: 67, owner: "sre" } },
          ],
        },
      ],
    },
    {
      id: "post-check",
      cells: { name: "SLO Verification Gate", status: "queued", duration: 15, owner: "ops" },
    },
  ];
}

function makeShowcaseGanttData() {
  return {
    tracks: [
      { id: "build", label: "Build" },
      { id: "verify", label: "Verify" },
      { id: "deploy", label: "Deploy" },
    ],
    items: [
      { id: "compile", laneId: "build", label: "Compile", status: "done", start: 0, end: 28_000 },
      { id: "bundle", laneId: "build", label: "Bundle", status: "done", start: 28_000, end: 46_000 },
      { id: "unit", laneId: "verify", label: "Unit Tests", status: "done", start: 24_000, end: 56_000 },
      { id: "smoke", laneId: "verify", label: "CLI Smoke", status: "warning", start: 56_000, end: 82_000 },
      { id: "canary", laneId: "deploy", label: "Canary", status: "running", start: 82_000, end: 112_000 },
    ],
    milestones: [
      { id: "ms-freeze", laneId: "build", label: "Freeze", status: "done", at: 46_000 },
      { id: "ms-ship", label: "Promote", status: "queued", at: 115_000 },
    ],
  };
}

function makeShowcaseStructuredFormSchema() {
  return {
    id: "showcase-deploy-form",
    title: "Release Policy",
    subtitle: "Schema-driven fields with conditional production gate & diff tracking",
    sections: [
      {
        id: "general",
        title: "General",
        fields: [
          {
            id: "service_name",
            type: "text",
            label: "Service Name",
            defaultValue: "edge-gateway",
            rules: { required: true, minLength: 3, pattern: "^[a-z0-9-]+$" },
          },
          {
            id: "env",
            type: "select",
            label: "Environment",
            defaultValue: "staging",
            options: [
              { value: "dev", label: "Development" },
              { value: "staging", label: "Staging" },
              { value: "prod", label: "Production" },
            ],
          },
          {
            id: "replicas",
            type: "number",
            label: "Replicas",
            defaultValue: 4,
            rules: { min: 1, max: 32 },
          },
          {
            id: "canary_enabled",
            type: "boolean",
            label: "Enable Canary Analysis",
            defaultValue: true,
          },
        ],
      },
      {
        id: "prod_gate",
        title: "Production Approval",
        visible_when: { field: "env", op: "eq", value: "prod" },
        fields: [
          {
            id: "change_ticket",
            type: "text",
            label: "Change Ticket",
            placeholder: "CHG-2048",
            rules: { required: true, pattern: "^CHG-[0-9]+$" },
          },
        ],
      },
    ],
  };
}

function makeShowcaseMasterDetailData() {
  return {
    records: [
      {
        id: "svc-gateway",
        title: "Edge Gateway",
        subtitle: "eu-central-1 · v2.14.3",
        status: "healthy",
        latency_ms: 18,
        latency_delta: "-12%",
        config: { tls: "1.3", poolSize: 64, rateLimit: "5k/s" },
        snippet: 'export const gateway = { tls: "1.3", timeoutMs: 2500 };',
        checks: [
          { label: "TLS Handshake", badge: "OK", tone: "success" },
          { label: "Health Probe", detail: "/healthz 200", badge: "OK", tone: "success" },
        ],
      },
      {
        id: "svc-indexer",
        title: "Search Indexer",
        subtitle: "us-east-1 · v1.9.0",
        status: "warning",
        latency_ms: 142,
        latency_delta: "+34%",
        config: { shards: 12, compaction: "active", queueDepth: 310 },
        snippet: "export const indexer = { maxBatch: 500, flushMs: 1200 };",
        checks: [
          { label: "Segment Merge", detail: "High IO wait", badge: "WARN", tone: "warning" },
          { label: "Replica Sync", badge: "OK", tone: "success" },
        ],
      },
      {
        id: "svc-auth",
        title: "Session Auth",
        subtitle: "us-west-2 · v4.0.2",
        status: "healthy",
        latency_ms: 12,
        latency_delta: "-4%",
        config: { issuer: "herdr-idp", tokenTtl: "15m", rotation: "enabled" },
        snippet: 'export const auth = { alg: "EdDSA", ttlSeconds: 900 };',
        checks: [{ label: "JWKS Keyring", badge: "OK", tone: "success" }],
      },
    ],
    detailFields: [
      { key: "status", label: "Health", type: "badge" },
      { key: "latency_ms", label: "p95 Latency", type: "metric", unit: " ms", comparison_key: "latency_delta", tone: "info" },
      { key: "config", label: "Runtime Config", type: "kv" },
      { key: "snippet", label: "Configuration", type: "code", language: "javascript" },
      { key: "checks", label: "Checks", type: "list" },
    ],
  };
}

function makeShowcaseComparisonData() {
  return {
    options: [
      { id: "native", label: "Native GPUI", subtitle: "Direct gpui-kit" },
      { id: "webview", label: "Webview Bridge", subtitle: "Embedded HTML" },
      { id: "tui", label: "Terminal TUI", subtitle: "ANSI grid" },
    ],
    criteria: [
      { id: "perf", label: "Frame Latency", weight: 3, maxScore: 100 },
      { id: "sandbox", label: "Sandbox Isolation", weight: 2, maxScore: 100 },
      { id: "theme", label: "Theme Parity", weight: 2, maxScore: 100 },
      { id: "deps", label: "Zero Runtime Deps", weight: 1, maxScore: 100 },
    ],
    cells: [
      { option_id: "native", criterion_id: "perf", type: "score", value: 96, max: 100, evidence: "Sub-millisecond native GPUI layout" },
      { option_id: "webview", criterion_id: "perf", type: "score", value: 58, max: 100, evidence: "IPC serialization + DOM reflow overhead" },
      { option_id: "tui", criterion_id: "perf", type: "score", value: 88, max: 100, evidence: "Fast cell diffing, limited graphics" },
      { option_id: "native", criterion_id: "sandbox", type: "score", value: 94, max: 100, evidence: "Strict per-mod import sandbox" },
      { option_id: "webview", criterion_id: "sandbox", type: "score", value: 70, max: 100, evidence: "Browser origin surface" },
      { option_id: "tui", criterion_id: "sandbox", type: "score", value: 80, max: 100, evidence: "Terminal escape constraints" },
      { option_id: "native", criterion_id: "theme", type: "score", value: 98, max: 100, evidence: "Direct Herdr theme() tokens" },
      { option_id: "webview", criterion_id: "theme", type: "score", value: 64, max: 100, evidence: "Manual CSS token mirroring" },
      { option_id: "tui", criterion_id: "theme", type: "score", value: 74, max: 100, evidence: "16 ANSI slots only" },
      { option_id: "native", criterion_id: "deps", type: "score", value: 100, max: 100, evidence: "Pure ESM modules" },
      { option_id: "webview", criterion_id: "deps", type: "score", value: 40, max: 100, evidence: "Bundler + runtime stack" },
      { option_id: "tui", criterion_id: "deps", type: "score", value: 85, max: 100, evidence: "Minimal terminal helpers" },
    ],
    recommendedId: "native",
    recommendedRationale: "Native GPUI leads on latency, theme parity, and zero runtime dependencies.",
  };
}

function makeAnalyticalChartConfig(chartType) {
  if (chartType === "heatmap") {
    return {
      id: "showcase-analytical-chart",
      type: "heatmap",
      title: "AnalyticalChart — Latency Heatmap",
      subtitle: "Single shared chart engine (bar · heatmap · scatter · waterfall · treemap · boxplot)",
      data: [
        { x: "00:00", y: "eu-west", value: 18 },
        { x: "06:00", y: "eu-west", value: 24 },
        { x: "12:00", y: "eu-west", value: 42 },
        { x: "18:00", y: "eu-west", value: 36 },
        { x: "00:00", y: "us-east", value: 22 },
        { x: "06:00", y: "us-east", value: 31 },
        { x: "12:00", y: "us-east", value: 68 },
        { x: "18:00", y: "us-east", value: 54 },
      ],
      valueFormat: "number",
      unit: " ms",
    };
  }
  if (chartType === "scatter") {
    return {
      id: "showcase-analytical-chart",
      type: "scatter",
      title: "AnalyticalChart — Throughput vs Latency Scatter",
      subtitle: "Bubble sizing + OLS trendline on the shared chart engine",
      data: [
        { x: 120, y: 18, r: 6, label: "Auth", group: "core" },
        { x: 260, y: 24, r: 9, label: "Gateway", group: "core" },
        { x: 420, y: 39, r: 11, label: "Billing", group: "core" },
        { x: 580, y: 74, r: 14, label: "Indexer", group: "search" },
        { x: 690, y: 92, r: 12, label: "Analytics", group: "search" },
      ],
      showTrendline: true,
    };
  }
  if (chartType === "waterfall") {
    return {
      id: "showcase-analytical-chart",
      type: "waterfall",
      title: "AnalyticalChart — p95 Budget Waterfall",
      subtitle: "Cumulative latency delta breakdown with running totals",
      data: [
        { label: "Baseline", value: 42, role: "total" },
        { label: "TLS 1.3", value: -8 },
        { label: "Cache Hit", value: -14 },
        { label: "Geo Hop", value: 11 },
        { label: "Final p95", value: 31, role: "total" },
      ],
      unit: " ms",
    };
  }
  if (chartType === "treemap") {
    return {
      id: "showcase-analytical-chart",
      type: "treemap",
      title: "AnalyticalChart — Compute Cost Treemap",
      subtitle: "Squarified proportional tiles using semantic theme() tokens",
      data: [
        { id: "compute", label: "API Nodes", value: 48 },
        { id: "search", label: "Search Index", value: 26 },
        { id: "storage", label: "Object Store", value: 14 },
        { id: "network", label: "Egress", value: 12 },
      ],
      valueFormat: "percent",
    };
  }
  if (chartType === "boxplot") {
    return {
      id: "showcase-analytical-chart",
      type: "boxplot",
      title: "AnalyticalChart — Regional Latency Box Plot",
      subtitle: "Tukey IQR whiskers, medians & outlier detection",
      data: [
        { label: "eu-central", values: [12, 15, 17, 18, 20, 22, 24, 41] },
        { label: "us-east", values: [20, 26, 30, 34, 38, 44, 52, 78] },
        { label: "ap-south", values: [18, 21, 25, 29, 31, 35, 39] },
      ],
      unit: " ms",
    };
  }
  return {
    id: "showcase-analytical-chart",
    type: "bar",
    title: "AnalyticalChart — Regional Requests (Grouped Bar)",
    subtitle: "Switch chart types above to explore all unified analytical visualizations",
    data: [
      { label: "eu-central", reads: 420, writes: 140 },
      { label: "us-east", reads: 580, writes: 210 },
      { label: "us-west", reads: 310, writes: 115 },
      { label: "ap-south", reads: 240, writes: 85 },
    ],
    series: [
      { id: "reads", name: "Reads", color: "ansi4" },
      { id: "writes", name: "Writes", color: "ansi2" },
    ],
    unit: " req/s",
  };
}

function makeShowcaseArtifactDocument() {
  return {
    schema_version: 1,
    id: "showcase-release-brief",
    kind: "dashboard",
    title: "Release Readiness Artifact",
    subtitle: "Allowlisted declarative JSON composition — zero arbitrary scripts",
    blocks: [
      {
        id: "kpis",
        type: "metrics",
        title: "Key Signals",
        items: [
          { id: "pass-rate", title: "Test Pass Rate", value: "100%", tone: "success", comparison: "+2.4%" },
          { id: "p95", title: "p95 Latency", value: "24ms", tone: "info", comparison: "-11%" },
          { id: "open-risks", title: "Open Risks", value: "1", tone: "warning" },
        ],
      },
      {
        id: "summary",
        type: "markdown",
        title: "Executive Summary",
        content:
          "All **Phase 2** native GPUI modules passed static checks and unit tests. Click any service row below to test declarative **cross-block selection**.",
      },
      {
        id: "checklist",
        type: "checklist",
        title: "Launch Checklist",
        items: [
          { id: "c1", label: "Zero cross-mod ../ imports verified", checked: true },
          { id: "c2", label: "Light & dark theme() tokens audited", checked: true },
          { id: "c3", label: "Sign off canary traffic promotion", checked: false },
        ],
      },
      {
        id: "future-block",
        type: "custom_unregistered_block",
        title: "Future Block Preview",
        payload: { note: "Safely downgraded to an inspectable fallback card" },
      },
    ],
  };
}

export default class HerdrUIShowcase extends View {
  init(props, cx) {
    props = { ...(modProps() ?? {}), ...(props ?? {}) };
    this.compact = Boolean(props?.compact);
    this.width = this.compact ? 520 : 900;
    this.expanded = Boolean(props?.expanded);
    this.ui = new UIHost();
    this.pageScroll = this.ui.track(ScrollHandle.new());
    this.searchInput = this.ui.track(InputState.new({ placeholder: "Search components: table, button, chart…", value: props?.search ?? "" }));
    this.searchInput.on("change", (_event, cx) => cx.notify());
    this.showExample = Boolean(props?.showExample);
    this.exampleId = props?.exampleId ?? null;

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

    // Form demo scalar state (controllers initialized lazily on first visit to Forms tab)
    this.autoRefresh = true;
    this.exposeStateToggle = true;
    this.themeDensity = "comfortable";
    this.viewMode = "grid";

    // Toast center
    this.toasts = new ToastCenter("herdr-ui-showcase", createToastTransport());
    this.toastCount = 0;

    // Async state, inbox, chart & flow scalar state (controllers initialized lazily per tab)
    this.asyncDemoStatus = "ready";
    this.inboxLevel = "all";
    this.inboxUnreadOnly = false;
    this.analyticalChartType = "bar";
    this.flowReadOnly = false;
    this.initializedTabs = new Set();

    // Tab strip
    const validTabs = ["primitives", "forms", "data", "widgets", "flow", "quickstart"];
    const savedTab = !checking() ? localStorage.getItem("gallery.section") : null;
    const requestedTab = props?.tab ?? savedTab;
    const initialTab = validTabs.includes(requestedTab) ? requestedTab : "primitives";
    this.tabs = this.ui.use(
      new TabStripController(),
      {
        id: "showcase-tabs",
        value: initialTab,
        variant: "pill",
        accessibilityLabel: "Herdr UI showcase sections",
        items: GALLERY_SECTIONS,
        onChange: (nextTab, cx) => {
          this.ensureTabInit(nextTab, cx);
          this.pageScroll.scroll_to_item(0);
          this.lastEvent = `Switched to tab: ${nextTab}`;
          this.rememberSection();
          cx.notify();
        },
      },
      cx
    );

    this.sectionSelect = this.ui.use(
      new SelectController(),
      {
        id: "showcase-section",
        label: "Component category",
        value: initialTab,
        options: this.tabs.items.map(item => ({ value: item.id, label: item.label, icon: item.icon })),
        onChange: (value, cx) => {
          this.ensureTabInit(value, cx);
          this.tabs.setValue(value, cx);
          this.pageScroll.scroll_to_item(0);
          this.lastEvent = `Switched to tab: ${value}`;
          this.rememberSection();
          cx.notify();
        },
      },
      cx
    );
    this.exampleSelect = this.ui.use(new SelectController(), {
      id: "showcase-example", label: "Example component", options: [],
      onChange: (value, cx) => { this.exampleId = value; cx.notify(); },
    }, cx);
    if (!checking()) cx.spawn(async cx => {
      for (;;) {
        const command = await nextCommand();
        if (command.startsWith("section:")) {
          this.update({ tab: command.slice(8) });
          this.pageScroll.scroll_to_item(0);
          cx.notify();
        }
        if (command.startsWith("gallery-ready:")) { this.readyRequest = command.slice(14); cx.notify(); }
        if (command.startsWith("find:")) { this.searchInput.set_value(command.slice(5)); cx.notify(); }
        if (command.startsWith("example:")) {
          const example = GALLERY_EXAMPLES.find(example => example.id === command.slice(8));
          if (example) this.pickExample(example, cx);
        }
        if (command === "expand") this.expandGallery();
      }
    });

    // Command palette (accessible in header & Forms tab)
    this.paletteCtrl = this.ui.use(
      new CommandPaletteController(),
      {
        id: "showcase-palette",
        triggerLabel: "Commands",
        placeholder: "Jump to tab or run demo action…",
        commands: [
          { id: "tab-primitives", label: "Go to Primitives", group: "Navigation", icon: "layers", shortcut: "1" },
          { id: "tab-forms", label: "Go to Forms & Overlays", group: "Navigation", icon: "edit", shortcut: "2" },
          { id: "tab-data", label: "Go to Data & Charts", group: "Navigation", icon: "activity", shortcut: "3" },
          { id: "tab-widgets", label: "Go to Advanced Widgets", group: "Navigation", icon: "inspect", shortcut: "4" },
          { id: "tab-flow", label: "Go to Flow & Artifacts", group: "Navigation", icon: "branch", shortcut: "5" },
          { id: "tab-quickstart", label: "Go to Quick Start", group: "Navigation", icon: "check", shortcut: "6" },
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

    // Lazily initialize only the active tab's controllers to stay well within QuickJS check budgets
    this.ensureTabInit(initialTab, cx);
  }

  ensureTabInit(tabId, cx) {
    if (this.initializedTabs.has(tabId)) return;
    this.initializedTabs.add(tabId);

    if (tabId === "primitives") {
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
      return;
    }

    if (tabId === "forms") {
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
      this.nameInput.on("change", (_e, nextCx) => nextCx.notify());
      this.notesInput.on("change", (_e, nextCx) => nextCx.notify());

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
          onChange: (val, nextCx) => {
            this.lastEvent = `Select changed to "${val}"`;
            nextCx.notify();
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
          onChange: (val, nextCx) => {
            this.lastEvent = `Combobox picked "${val}"`;
            nextCx.notify();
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
          onSelect: (key, nextCx) => {
            if (key === "reset") {
              this.resetDemo(nextCx);
              return;
            }
            if (key === "inspect") {
              nextCx.write_to_clipboard("npx herdr-ui init my-mod");
            }
            this.lastEvent = `Dropdown action: ${key}`;
            nextCx.notify();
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
          onChange: (next, nextCx) => {
            this.lastEvent = `FilterBar → query="${next.query}", filter=${next.filter}, sort=${next.sort}`;
            nextCx.notify();
          },
        },
        cx
      );
      return;
    }

    if (tabId === "data") {
      this.inboxCtrl = new NotificationInboxController({ maxItems: 20 });
      this.inboxCtrl.push({
        id: "n-1",
        title: "Registry sync complete",
        body: "All Phase 2 components indexed with zero ../ imports.",
        level: "success",
        source: "herdr-ui",
      });
      this.inboxCtrl.push({
        id: "n-2",
        title: "Canary p95 elevated in us-east-1",
        body: "Search Indexer segment compaction increased tail latency to 142ms.",
        level: "warning",
        source: "telemetry",
      });
      this.inboxCtrl.push({
        id: "n-3",
        title: "Schema validator ready",
        body: "Allowlisted 13 artifact block types active.",
        level: "info",
        source: "artifact",
      });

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
          pageSize: 5,
          aggregates: { duration: "avg" },
          exportable: true,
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
          onRowClick: (row, nextCx) => {
            this.lastEvent = `Table #1 clicked service: ${row.name}`;
            nextCx.notify();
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
          pageSize: 5,
          aggregates: { duration: "avg" },
          exportable: true,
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
          onRowClick: (row, nextCx) => {
            this.lastEvent = `Table #2 clicked release: ${row.release}`;
            nextCx.notify();
          },
        },
        cx
      );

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

      this.analyticalChart = this.ui.use(
        new ChartController(),
        makeAnalyticalChartConfig(this.analyticalChartType),
        cx
      );
      return;
    }

    if (tabId === "widgets") {
      this.treeGridCtrl = this.ui.use(
        new TreeGridController(),
        {
          id: "showcase-tree-grid",
          title: "TreeGridController — Hierarchical Execution Tree",
          subtitle: "Expand/collapse branches, search, sort & keyboard navigation",
          columns: [
            { key: "name", label: "Task / Node", width: 200 },
            { key: "status", label: "Status", type: "status", width: 96 },
            { key: "duration", label: "Elapsed", type: "duration", width: 84 },
            { key: "owner", label: "Owner", width: 96 },
          ],
          nodes: makeShowcaseTreeNodes(),
          maxHeight: 280,
          onSelect: (node, nextCx) => {
            this.lastEvent = `TreeGrid selected: ${node?.cells?.name ?? node?.id}`;
            nextCx?.notify();
          },
        },
        cx
      );

      const ganttData = makeShowcaseGanttData();
      this.ganttCtrl = this.ui.use(
        new TimelineGanttController(),
        {
          id: "showcase-gantt",
          title: "TimelineGanttController — Parallel Execution Timeline",
          subtitle: "Zoom/pan time window, status filter pills, milestones & bar inspector",
          tracks: ganttData.tracks,
          items: ganttData.items,
          milestones: ganttData.milestones,
          maxHeight: 280,
          onSelect: (item, nextCx) => {
            this.lastEvent = `Timeline selected: ${item?.label ?? item?.id}`;
            nextCx?.notify();
          },
        },
        cx
      );

      this.structuredFormCtrl = this.ui.use(
        new StructuredFormController(),
        {
          id: "showcase-structured-form",
          schema: makeShowcaseStructuredFormSchema(),
          showDiffSummary: true,
          onSubmit: (values, nextCx) => {
            this.lastEvent = `StructuredForm submitted for ${values.service_name} (${values.env})`;
            nextCx?.notify();
          },
        },
        cx
      );

      const mdData = makeShowcaseMasterDetailData();
      this.masterDetailCtrl = this.ui.use(
        new MasterDetailController(),
        {
          id: "showcase-master-detail",
          title: "MasterDetailController — Service Inspector",
          subtitle: "Split pane above 640px, stacked list/detail on narrow right panels",
          records: mdData.records,
          detailFields: mdData.detailFields,
          selectedId: "svc-gateway",
          height: 300,
        },
        cx
      );

      const cmpData = makeShowcaseComparisonData();
      this.comparisonCtrl = this.ui.use(
        new ComparisonMatrixController(),
        {
          id: "showcase-comparison",
          title: "ComparisonMatrixController — Rendering Architecture Matrix",
          subtitle: "Weighted option scores, disagreement detection & expandable evidence",
          ...cmpData,
        },
        cx
      );
      return;
    }

    if (tabId === "flow") {
      this.flowCtrl = this.ui.use(
        new FlowGraphController(),
        {
          id: "showcase-flow",
          graph: sampleFlow(),
          height: 340,
          readOnly: this.flowReadOnly,
          onSelect: (sel, nextCx) => {
            if (sel?.nodeId) {
              this.lastEvent = `Flow selected node: ${sel.nodeId}`;
              nextCx?.notify();
            }
          },
        },
        cx
      );

      this.artifactHost = this.ui.use(
        new ArtifactHost(),
        {
          id: "showcase-artifact",
          document: makeShowcaseArtifactDocument(),
          strict: false,
          allowUnknownBlocks: true,
          width: 680,
        },
        cx
      );
    }
  }

  update(props) {
    if (props?.compact !== undefined) this.compact = Boolean(props.compact);
    if (props?.tab && ["primitives", "forms", "data", "widgets", "flow", "quickstart"].includes(props.tab)) {
      this.tabs.setValue(props.tab);
      this.rememberSection();
    }
  }

  rememberSection() {
    if (!checking()) localStorage.setItem("gallery.section", this.tabs.value);
  }

  pickExample(example, cx) {
    this.exampleId = example.id;
    this.update({ tab: example.section });
    this.searchInput.set_value("");
    this.showExample = true;
    this.pageScroll.scroll_to_item(0);
    cx.notify();
  }

  expandGallery() {
    openOverlay({ mod: uiConfig().modName, kind: "dialog", width: 1100, height: 800,
      props: { tab: this.tabs.value, compact: false, expanded: true, exampleId: this.exampleId,
        showExample: this.showExample, search: this.searchInput.value() } });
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
    this.nameInput?.set_value("herdr-metrics");
    this.filterBarCtrl?.clear(cx);
    this.servicesTable?.update({ action: "reset" });
    this.deploymentsTable?.update({ action: "reset" });
    this.latencyChart?.update({ action: "reset" });
    this.throughputChart?.update({ action: "reset" });
    this.lastEvent = "Showcase state reset to defaults.";
    cx?.notify();
  }

  sendToast(level, cx) {
    if (checking()) return;
    this.toastCount += 1;
    const copy = {
      info: { title: "Registry synced", description: "17 components checked against local manifest." },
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
              { label: "Environment", value: this.selectCtrl?.value ?? "staging" },
              { label: "Selected component", value: this.comboboxCtrl?.value ?? "table" },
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
        compact: this.compact,
        categoryOpen: this.sectionSelect.open,
        activeTab: this.tabs.value,
        clickCount: this.clickCount,
        loadingDemo: this.loadingDemo,
        progress: this.progress,
        stepIndex: this.stepIndex,
        tagCount: this.tags.length,
        form: {
          name: this.nameInput?.value() ?? "herdr-metrics",
          autoRefresh: this.autoRefresh,
          exposeState: this.exposeStateToggle,
          density: this.themeDensity,
          viewMode: this.viewMode,
          select: this.selectCtrl?.value ?? "staging",
          combobox: this.comboboxCtrl?.value ?? "table",
          filterBar: this.filterBarCtrl?.state() ?? null,
        },
        tables: {
          services: this.servicesTable
            ? { id: this.servicesTable.id, status: this.servicesTable.status, selected: this.servicesTable.selected.size }
            : null,
          deployments: this.deploymentsTable
            ? { id: this.deploymentsTable.id, status: this.deploymentsTable.status, selected: this.deploymentsTable.selected.size }
            : null,
        },
        charts: {
          latency: this.latencyChart
            ? { id: this.latencyChart.id, minutes: this.latencyChart.minutes, mode: this.latencyChart.mode }
            : null,
          throughput: this.throughputChart
            ? { id: this.throughputChart.id, minutes: this.throughputChart.minutes, mode: this.throughputChart.mode }
            : null,
        },
        lastEvent: this.lastEvent,
      },
      { expose: true, scope: "herdr_ui" }
    );
    scopeUI("gallery", { mounted: true, layout: this.layoutName(), request: this.readyRequest ?? null,
      activeTab: this.tabs.value, compact: this.compact, categoryOpen: this.sectionSelect.open,
      appearance: settings().dark ? "dark" : "light",
      search: this.searchInput.value(), example: this.exampleId ?? null },
      { expose: true, scope: `gallery.${uiConfig().modName}` });
  }

  layoutName() {
    // Herdr publishes the active layout through its shared state.
    return shared("layout") ?? null;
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
                      value: "17",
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
    const nameError =
      validateField(this.nameInput.value(), {
        required: true,
        minLength: 3,
        pattern: {
          value: /^[a-z0-9-]+$/,
          message: "Use lowercase letters, numbers, and hyphens (min 3 chars).",
        },
      }).error ?? "";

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
          subtitle: "Fire semantic notifications via createToastTransport() (safe during herdr-app check)",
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
        Card("data-async-card", {
          title: "Async DataStateView & FreshnessBadge",
          subtitle: "Live-first async state wrapper (ready · loading · warming_up · empty · error · stale)",
          extra: FreshnessBadge("showcase-freshness", {
            source: "sample",
            isSample: true,
            updatedAt: Date.now() - 12_000,
          }),
        })
          .child(
            SegmentedControl("async-state-switch", {
              value: this.asyncDemoStatus,
              size: "sm",
              options: [
                { value: "ready", label: "Ready" },
                { value: "loading", label: "Loading" },
                { value: "warming_up", label: "Warming up" },
                { value: "empty", label: "Empty" },
                { value: "error", label: "Error" },
                { value: "stale", label: "Stale" },
              ],
              onChange: (val, nextCx) => {
                this.asyncDemoStatus = val;
                this.lastEvent = `DataStateView status → ${val}`;
                nextCx.notify();
              },
            })
          )
          .child(
            DataStateView("showcase-data-state", {
              status: this.asyncDemoStatus,
              source: "sample",
              isSample: true,
              updatedAt: this.asyncDemoStatus === "stale" ? Date.now() - 180_000 : Date.now() - 8_000,
              staleAfterMs: 60_000,
              sampleCount: 3,
              samplesNeeded: 10,
              error: "Upstream metrics collector returned HTTP 503",
              onRetry: (_e, nextCx) => {
                this.asyncDemoStatus = "ready";
                this.lastEvent = "Retried live data source";
                nextCx?.notify();
              },
              content: () =>
                Alert("live-payload-ok", {
                  variant: "success",
                  title: "Sample feed ready",
                  description: "Illustrative telemetry for exploring this component.",
                }),
            })
          )
      )
      .child(
        Card("data-inbox-card", {
          title: "NotificationInbox (Persistent History)",
          subtitle: "Filterable unread/level inbox backed by NotificationInboxController",
          extra: Button("inbox-add-btn", {
            label: "Push Notice",
            variant: "outline",
            size: "sm",
            icon: "plus",
            onClick: (_e, nextCx) => {
              this.inboxCtrl.push({
                title: `Sync event #${this.inboxCtrl.items.length + 1}`,
                body: "Captured into persistent NotificationInbox.",
                level: "info",
                source: "showcase",
              });
              this.lastEvent = "Pushed notification to inbox";
              nextCx.notify();
            },
          }),
        }).child(
          NotificationInbox("showcase-inbox", {
            controller: this.inboxCtrl,
            activeLevel: this.inboxLevel,
            unreadOnly: this.inboxUnreadOnly,
            maxHeight: 220,
            onFilterLevel: (lvl, nextCx) => {
              this.inboxLevel = lvl;
              nextCx?.notify();
            },
            onToggleUnread: (flag, nextCx) => {
              this.inboxUnreadOnly = flag;
              nextCx?.notify();
            },
            onMarkRead: (id, nextCx) => {
              this.inboxCtrl.markRead(id);
              nextCx?.notify();
            },
            onMarkAllRead: (_e, nextCx) => {
              this.inboxCtrl.markAllRead();
              nextCx?.notify();
            },
            onDismiss: (id, nextCx) => {
              this.inboxCtrl.dismiss(id);
              nextCx?.notify();
            },
          })
        )
      )
      .child(
        Card("data-analytical-card", {
          title: "Unified AnalyticalChart Engine",
          subtitle: "Bar, heatmap, scatter, waterfall, treemap & box plot on one shared scale/axis engine",
          extra: Badge(this.analyticalChartType, { variant: "info" }),
        })
          .child(
            SegmentedControl("analytical-type-switch", {
              value: this.analyticalChartType,
              size: "sm",
              options: [
                { value: "bar", label: "Bar" },
                { value: "heatmap", label: "Heatmap" },
                { value: "scatter", label: "Scatter" },
                { value: "waterfall", label: "Waterfall" },
                { value: "treemap", label: "Treemap" },
                { value: "boxplot", label: "Box Plot" },
              ],
              onChange: (nextType, nextCx) => {
                this.analyticalChartType = nextType;
                this.analyticalChart.init(makeAnalyticalChartConfig(nextType), nextCx);
                this.lastEvent = `AnalyticalChart switched to ${nextType}`;
                nextCx.notify();
              },
            })
          )
          .child(this.analyticalChart.render(cx))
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

  renderWidgetsTab(cx, _t) {
    return v_flex()
      .w_full()
      .gap(14)
      .child(this.treeGridCtrl.render(cx))
      .child(this.ganttCtrl.render(cx))
      .child(this.structuredFormCtrl.render(cx))
      .child(this.masterDetailCtrl.render(cx))
      .child(this.comparisonCtrl.render(cx));
  }

  renderFlowAndArtifactsTab(cx, _t) {
    return v_flex()
      .w_full()
      .gap(14)
      .child(
        Card("flow-showcase-card", {
          title: "FlowGraphController — DAG / Workflow Canvas",
          subtitle: "Auto-layout (LR/TB), collapsible groups, search/focus, critical path & read-only mode",
          extra: Button("flow-ro-toggle", {
            label: this.flowReadOnly ? "Mode: Read-only" : "Mode: Editable",
            variant: this.flowReadOnly ? "outline" : "secondary",
            size: "sm",
            onClick: (_e, nextCx) => {
              this.flowReadOnly = !this.flowReadOnly;
              this.flowCtrl.update({ readOnly: this.flowReadOnly });
              this.lastEvent = `FlowGraph readOnly → ${this.flowReadOnly}`;
              nextCx.notify();
            },
          }),
        }).child(this.flowCtrl.render(cx))
      )
      .child(
        Card("artifact-showcase-card", {
          title: "ArtifactHost — Declarative Interactive Artifact",
          subtitle: "Allowlisted JSON blocks (metrics, markdown, checklist) + safe unknown-block fallback",
          extra: Badge("schema v1", { variant: "success", dot: true }),
        }).child(this.artifactHost.render(cx))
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
              code: `# 1. Inspect all Phase 1 + Phase 2 registry tiers\n${cli} list\n\n# 2. Initialize ui/ inside your mod (stamps iconPrefix automatically)\n${cli} init my-mod\n\n# 3. Add any tiers (or 'all' for every component + icon)\n${cli} add my-mod data forms table charts tree-grid gantt flow artifact toasts\n\n# 4. Install the Agent Skill for coding agents\n${cli} skill install`,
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
    this.sectionSelect.setValue(this.tabs.value);

    const activeTab = this.tabs.value;
    this.ensureTabInit(activeTab, cx);
    let body;
    if (activeTab === "forms") body = this.renderFormsTab(cx, t);
    else if (activeTab === "data") body = this.renderDataTab(cx, t);
    else if (activeTab === "widgets") body = this.renderWidgetsTab(cx, t);
    else if (activeTab === "flow") body = this.renderFlowAndArtifactsTab(cx, t);
    else if (activeTab === "quickstart") body = this.renderQuickStartTab();
    else body = this.renderPrimitivesTab(cx, t);

    const examples = GALLERY_EXAMPLES.filter(example => example.section === activeTab);
    const selectedExample = examples.find(example => example.id === this.exampleId) ?? examples[0];
    this.exampleId = selectedExample.id;
    this.exampleSelect.setOptions(examples.map(example => ({ value: example.id, label: example.label })));
    this.exampleSelect.setValue(selectedExample.id);
    const query = this.searchInput.value();
    const results = searchExamples(query);
    const root = v_flex()
      .id("herdr-ui-showcase")
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .bg(t.background)
      .text_color(t.foreground)
      .text_size(12)
      .on_size_change(({ width }, cx) => {
        const logical = width / (settings().zoom ?? 1);
        const compact = logical < 780;
        this.width = logical;
        if (compact !== this.compact) { this.compact = compact; cx.notify(); }
      })
      .child(
        h_flex()
          .id("showcase-header")
          .flex_none()
          .px(16)
          .py(12)
          .gap(10)
          .items_center()
          .justify_between()
          .when(this.compact, el => el.flex_col().items_start())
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
                      .child(Badge("Sample data", { variant: "neutral" }))
                  )
                  .when(!this.compact, el => el.child(text("Explore native components. Copy an example into your own mod.", t.muted, 11).truncate()))
              )
          )
          .child(
            h_flex()
              .flex_none()
              .items_center()
              .gap(8)
              .flex_wrap()
              .child(this.paletteCtrl.render(cx))
              .when(!this.expanded, el => el.child(Button("showcase-expand", { label: "Expand gallery", variant: "ghost", size: "sm", onClick: () => this.expandGallery() })))
              .when(this.expanded, el => el.child(Button("showcase-collapse", { label: "Back to panel", variant: "secondary", size: "sm", onClick: () => closeOverlay(modProps()?.overlay) })))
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
          .child(v_flex().gap(8)
            .child(Input.new(this.searchInput).h(32).px(9).rounded(6).bg(t.surface).border_1().border_color(t.input).text_color(t.foreground).text_size(12))
            .child(this.compact ? this.sectionSelect.render(cx) : this.tabs.render(cx)))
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
          .when(Boolean(query.trim()), el => el
            .child(text(`${results.length} matching components`, t.muted, 11))
            .children(results.map(example => Button(`search-example-${example.id}`, { label: example.label, variant: "ghost", onClick: (_event, cx) => this.pickExample(example, cx) })))
            .when(!results.length, el => el.child(text("No matches. Try table, form, chart, or flow.", t.muted, 12))))
          .when(!query.trim(), el => el
            .child(v_flex().gap(8).mb(14)
              .child(h_flex().flex_wrap().gap(8).items_center()
                .child(this.exampleSelect.render(cx))
                .child(CopyButton("copy-gallery-example", { text: selectedExample.code, label: "Copy example" }))
                .child(CopyButton("copy-gallery-command", { text: selectedExample.command, label: "Copy add command" }))
                .child(Button("toggle-gallery-code", { label: this.showExample ? "Hide code" : "Show code", variant: "ghost", size: "sm", onClick: (_event, cx) => { this.showExample = !this.showExample; cx.notify(); } })))
              .when(this.showExample, el => el
                .child(CodeBlock("gallery-add-command", { code: selectedExample.command, language: "bash" }))
                .child(CodeBlock("gallery-example-code", { code: selectedExample.code, language: "javascript" }))))
            .child(body))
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
          .when(!this.compact, el => el.child(text("workbench.ui.herdr_ui", t.dim, 10.5).font_family("Menlo").flex_none()))
      );
    this.exposeShowcaseState();
    return root;
  }

  close() {
    scopeUI("showcase", { mounted: false }, { expose: true, scope: "herdr_ui" });
    scopeUI("gallery", { mounted: false }, { expose: true, scope: `gallery.${uiConfig().modName}` });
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
