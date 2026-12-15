export const GALLERY_SECTIONS = [
  { id: "primitives", label: "Buttons & Layout", icon: "layers" },
  { id: "forms", label: "Forms & Overlays", icon: "edit" },
  { id: "data", label: "Tables & Charts", icon: "activity" },
  { id: "widgets", label: "Advanced Widgets", icon: "inspect" },
  { id: "flow", label: "Flows & Artifacts", icon: "branch" },
  { id: "quickstart", label: "Quick Start", icon: "check" },
];

function primitive(symbol, expression, extra = []) {
  return `import { ${[symbol, ...extra].join(", ")} } from "./ui/index.js";\n\n${expression}`;
}

function controller(symbol, options) {
  return `import { View } from "gpui-kit";
import { UIHost, ${symbol} } from "./ui/index.js";

// Sample data. Replace these values with your own data source.
export default class Example extends View {
  init(_props, cx) {
    this.ui = new UIHost();
    this.widget = this.ui.use(new ${symbol}(), ${JSON.stringify(options, null, 2).replace(/\n/g, "\n    ")}, cx);
  }
  render(cx) { return this.widget.render(cx); }
  close() { this.ui.dispose(); }
}`;
}

function inputExample(symbol, stateSymbol) {
  return `import { View } from "gpui-kit";
import { ${stateSymbol} } from "gpui-base";
import { UIHost, ${symbol} } from "./ui/index.js";
export default class Example extends View {
  init() { this.ui = new UIHost(); this.input = this.ui.track(${stateSymbol}.new({ placeholder: "Your text" })); }
  render() { return ${symbol}(this.input); }
  close() { this.ui.dispose(); }
}`;
}

const entry = (id, label, section, tier, code, keywords = "") => ({ id, label, section, tier, code, keywords, command: `npx herdr-ui add my-mod ${tier}` });
export const GALLERY_EXAMPLES = [
  entry("button", "Button", "primitives", "core", primitive("Button", 'Button("save", { label: "Save", variant: "primary", onClick: (_event, cx) => { cx.notify(); } });'), "primary secondary outline ghost danger action"),
  entry("badge", "Badge", "primitives", "core", primitive("Badge", 'Badge("Ready", { variant: "success", dot: true });'), "tag status pill"),
  entry("card", "Card", "primitives", "core", primitive("Card", 'Card("summary", { title: "Summary", subtitle: "Sample content" }).child("Your content");'), "container layout"),
  entry("alert", "Alert", "primitives", "core", primitive("Alert", 'Alert("notice", { variant: "info", title: "Example notice", description: "Your message goes here." });'), "feedback warning success error"),
  entry("code", "CodeBlock", "primitives", "core", primitive("CodeBlock", 'CodeBlock("example", { language: "javascript", code: "const answer = 42;" });'), "copy source snippet"),
  entry("icon-button", "Icon button", "primitives", "core", primitive("IconButton", 'IconButton("add", { icon: "plus", label: "Add item", variant: "primary" });'), "action compact icon"),
  entry("progress", "Progress bar", "primitives", "core", primitive("ProgressBar", 'ProgressBar("build-progress", { value: 64, label: "Sample build", showPercent: true });'), "percentage loading completion"),
  entry("empty", "Empty state", "primitives", "core", primitive("EmptyState", 'EmptyState("empty-list", { title: "No items yet", description: "Create an item to get started." });'), "placeholder no results"),
  entry("skeleton", "Skeleton", "primitives", "core", primitive("Skeleton", 'Skeleton({ height: 16, rounded: 6 });'), "loading placeholder"),
  entry("spinner", "Spinner", "primitives", "core", primitive("Spinner", 'Spinner({ size: 16 });'), "loading busy"),
  entry("steps", "Steps", "primitives", "core", primitive("Steps", 'Steps("workflow", [{ title: "Draft" }, { title: "Review" }, { title: "Done" }], { current: 1 });'), "wizard progress stepper"),
  entry("key-value", "Key/value list", "primitives", "core", primitive("KeyValue", 'KeyValue([{ label: "Name", value: "Example" }, { label: "Status", value: "Ready" }]);'), "details metadata"),
  entry("text-input", "Text input", "forms", "forms", inputExample("StyledInput", "InputState"), "text field inputstate"),
  entry("textarea", "Textarea", "forms", "forms", inputExample("StyledTextarea", "TextareaState"), "multiline notes"),
  entry("checkbox", "Checkbox", "forms", "forms", primitive("StyledCheckbox", 'StyledCheckbox("option", { label: "Enable option", checked: true, onChange: (checked, cx) => { /* Update your view state. */ cx.notify(); } });'), "boolean check toggle"),
  entry("switch", "Switch", "forms", "forms", primitive("StyledSwitch", 'StyledSwitch("refresh", { label: "Auto-refresh", checked: true, onChange: (checked, cx) => { /* Update your view state. */ cx.notify(); } });'), "boolean toggle"),
  entry("radio", "Radio group", "forms", "forms", primitive("StyledRadioGroup", 'StyledRadioGroup("environment", { value: "local", options: [{ value: "local", label: "Local" }, { value: "staging", label: "Staging" }] });'), "single choice options"),
  entry("segmented", "Segmented control", "forms", "forms", primitive("SegmentedControl", 'SegmentedControl("view", { value: "list", options: [{ value: "list", label: "List" }, { value: "grid", label: "Grid" }] });'), "toggle buttons view mode"),
  entry("select", "Select", "forms", "forms", controller("SelectController", { id: "environment", value: "local", options: [{ value: "local", label: "Local" }, { value: "staging", label: "Staging" }] }), "dropdown picker options"),
  entry("combobox", "Combobox", "forms", "forms", controller("ComboboxController", { id: "component", placeholder: "Find a component", options: [{ value: "table", label: "Table" }, { value: "chart", label: "Chart" }] }), "search filter picker"),
  entry("dropdown", "Dropdown menu", "forms", "forms", controller("DropdownMenuController", { id: "actions", triggerLabel: "Actions", items: [{ id: "copy", label: "Copy" }, { id: "archive", label: "Archive" }] }), "menu actions"),
  entry("filter", "Filter bar", "forms", "forms", controller("FilterBarController", { id: "filters", placeholder: "Filter items", filters: [{ value: "all", label: "All" }, { value: "ready", label: "Ready" }], activeFilter: "all" }), "search sort chips"),
  entry("confirm", "Confirm dialog", "forms", "forms", primitive("openConfirmDialog", 'openConfirmDialog({ title: "Continue?", description: "Review your changes first.", confirmLabel: "Continue", onConfirm: cx => { cx.notify(); } });'), "modal overlay confirmation"),
  entry("drawer", "Drawer", "forms", "forms", primitive("openDrawer", 'openDrawer({ title: "Inspector", description: "Details beside your work", side: "right", renderContent: () => "Your content" });'), "sheet overlay inspector"),
  entry("table", "Data table", "data", "table", controller("DataTableController", { id: "jobs", title: "Sample jobs", rows: [{ id: "one", name: "Build", status: "success", duration: 42 }], columns: [{ key: "name", label: "Job", width: 180 }, { key: "status", label: "Status", type: "status", width: 110 }, { key: "duration", label: "Duration", type: "duration", width: 90 }] }), "sort filter rows columns pagination"),
  entry("time-series", "Time series chart", "data", "chart", controller("TimeSeriesController", { id: "latency", title: "Sample latency", data: [{ t: 0, latency: 12 }, { t: 1000, latency: 18 }, { t: 2000, latency: 14 }], series: [{ id: "latency", name: "Latency", color: "ansi4" }], unit: "ms" }), "line area history zoom brush"),
  entry("sparkline", "Sparkline", "data", "sparkline", controller("SparklineController", { id: "trend", type: "area", values: [4, 8, 5, 10, 7], height: 40, color: "ansi4" }), "micro chart bullet win loss columns donut"),
  entry("analytical-chart", "Analytical chart", "data", "charts", controller("ChartController", { id: "counts", type: "bar", title: "Sample counts", data: [{ label: "A", value: 12 }, { label: "B", value: 18 }], series: [{ id: "value", name: "Count", color: "ansi4" }] }), "bar histogram scatter heatmap waterfall treemap boxplot"),
  entry("data-state", "Async data states", "data", "data", primitive("DataStateView", 'DataStateView("feed", { status: "ready", source: "sample", isSample: true, content: () => Card("result", { title: "Sample result" }).child("Replace with your data") });', ["Card"]), "loading empty error stale freshness retry"),
  entry("inbox", "Notification inbox", "data", "data", primitive("NotificationInboxController", 'const inbox = new NotificationInboxController({ id: "alerts" });\ninbox.push({ title: "Sample event", level: "info" });\nNotificationInbox("alerts", { controller: inbox });', ["NotificationInbox"]), "persistent unread notifications"),
  entry("toasts", "Toasts", "data", "toasts", primitive("ToastCenter", 'const toasts = new ToastCenter("my-mod", createToastTransport());\ntoasts.show({ title: "Sample saved", level: "success" });\n// During close(): toasts.close();', ["createToastTransport"]), "notifications success warning error"),
  entry("tabs", "Tabs", "data", "tabs", controller("TabStripController", { id: "navigation", value: "overview", items: [{ id: "overview", label: "Overview" }, { id: "details", label: "Details" }] }), "navigation tabstrip pills underline"),
  entry("palette", "Command palette", "forms", "command-palette", controller("CommandPaletteController", { id: "commands", triggerLabel: "Commands", commands: [{ id: "help", label: "Show help", group: "Navigation" }] }), "search actions navigation"),
  entry("tree", "Tree grid", "widgets", "tree-grid", controller("TreeGridController", { id: "tasks", title: "Sample tasks", columns: [{ key: "name", label: "Task", width: 260 }], nodes: [{ id: "build", name: "Build", children: [{ id: "test", name: "Tests" }] }] }), "hierarchy expandable nested treegrid"),
  entry("gantt", "Timeline Gantt", "widgets", "gantt", controller("TimelineGanttController", { id: "schedule", title: "Sample timeline", lanes: [{ id: "build", label: "Build" }], items: [{ id: "compile", lane: "build", label: "Compile", start: 0, end: 30000 }] }), "schedule milestones time lanes"),
  entry("structured-form", "Structured form", "widgets", "structured-form", controller("StructuredFormController", { id: "request", title: "Sample request", schema: { fields: [{ id: "name", label: "Name", type: "text", required: true }] }, values: { name: "Example" } }), "schema validation draft review approval"),
  entry("master-detail", "Master detail", "widgets", "master-detail", controller("MasterDetailController", { id: "records", title: "Sample records", records: [{ id: "one", name: "Example" }], fields: [{ key: "name", label: "Name", type: "text" }] }), "inspector split responsive drill in"),
  entry("comparison", "Comparison matrix", "widgets", "comparison", controller("ComparisonMatrixController", { id: "options", title: "Sample comparison", options: [{ id: "a", name: "A" }, { id: "b", name: "B" }], criteria: [{ id: "quality", label: "Quality", weight: 1 }], cells: { quality: { a: { score: 8 }, b: { score: 6 } } } }), "score criteria weighted recommendation"),
  entry("flow", "Flow graph", "flow", "flow", controller("FlowGraphController", { id: "workflow", title: "Sample graph", nodes: [{ id: "start", label: "Start", type: "source", x: 0, y: 0 }, { id: "finish", label: "Finish", type: "output", x: 280, y: 0 }], edges: [{ id: "link", source: "start", target: "finish" }] }), "graph nodes edges canvas dag dependencies"),
  entry("artifact", "Interactive artifact", "flow", "artifact", controller("ArtifactHost", { id: "dashboard", document: { schema_version: 1, kind: "dashboard", title: "Sample dashboard", blocks: [{ id: "intro", type: "markdown", content: "## Example dashboard" }] } }), "dashboard declarative document blocks"),
  entry("lifecycle", "UIHost lifecycle", "quickstart", "core", primitive("UIHost", "const ui = new UIHost();\n// In init(): ui.track(handle) or ui.use(controller, options, cx).\n// In close():\nui.dispose();"), "init render cleanup handles dispose"),
];

export function searchExamples(query = "") {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return GALLERY_EXAMPLES.filter(example => {
    const symbols = [...example.code.matchAll(/import\s*\{([^}]+)\}/g)].map(match => match[1]).join(" ");
    return words.every(word => `${example.label} ${example.id} ${example.keywords} ${example.tier} ${symbols}`.toLowerCase().includes(word));
  });
}
