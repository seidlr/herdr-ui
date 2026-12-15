import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// ---- In-process virtual module mocks for Herdr / GPUI host modules ----
const mockEnv = {
  checking: false,
  zoom: 1,
  sharedStore: new Map(),
  notifyCalls: [],
  openOverlayCalls: [],
  closeOverlayCalls: [],
  nextOverlayId: 0,
  theme: {
    foreground: "#eee",
    muted: "#999",
    dim: "#666",
    background: "#111",
    surface: "#181818",
    raised: "#222",
    popover: "#252525",
    border: "#333",
    input: "#444",
    hover: "#2a2a2a",
    selected: "#303040",
    selection: "#335588",
    accent: "#4da3ff",
    accent_foreground: "#000",
    solid: "#4da3ff",
    solid_foreground: "#000",
    working: "#e5a00d",
    ansi1: "#e05252",
    ansi2: "#4caf50",
    ansi3: "#e5a00d",
    ansi4: "#4da3ff",
    ansi5: "#b37feb",
    ansi6: "#36cfc9",
  },
};

globalThis.__HERDR_TEST_ENV__ = mockEnv;

function makeNode(tag, initialId = null, extra = {}) {
  const node = {
    __tag: tag,
    __id: initialId,
    __children: [],
    __attrs: { ...extra },
    __handlers: {},
  };
  const proxy = new Proxy(node, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "id") {
        return value => { target.__id = value; return proxy; };
      }
      if (prop === "child" || prop === "content" || prop === "trigger") {
        return child => {
          if (child != null) target.__children.push(child);
          return proxy;
        };
      }
      if (prop === "children") {
        return list => {
          if (Array.isArray(list)) for (const c of list) if (c != null) target.__children.push(c);
          return proxy;
        };
      }
      if (prop === "when") {
        return (cond, fn) => (cond ? fn(proxy) : proxy);
      }
      if (typeof prop === "string" && prop.startsWith("on_")) {
        return (...args) => { target.__handlers[prop] = args[args.length - 1]; return proxy; };
      }
      return (...args) => {
        target.__attrs[prop] = args.length <= 1 ? args[0] : args;
        return proxy;
      };
    },
  });
  return proxy;
}

function collectIds(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (node.__id != null) out.push(String(node.__id));
  if (Array.isArray(node.__children)) {
    for (const child of node.__children) collectIds(child, out);
  }
  return out;
}

function collectSvgs(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (node.__tag === "svg" && node.__attrs.path) out.push(node.__attrs.path);
  if (Array.isArray(node.__children)) {
    for (const child of node.__children) collectSvgs(child, out);
  }
  return out;
}

function collectTexts(node, out = []) {
  if (typeof node === "string") { out.push(node); return out; }
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node.__children)) {
    for (const child of node.__children) collectTexts(child, out);
  }
  return out;
}

globalThis.__GPUI_TEST_HELPERS__ = { makeNode };

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "herdr" || specifier === "gpui-kit" || specifier === "gpui-base") {
      return { shortCircuit: true, url: `mock://${specifier}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock://herdr") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const env = globalThis.__HERDR_TEST_ENV__;
          export const checking = () => env.checking;
          export const theme = () => env.theme;
          export const settings = () => ({ zoom: env.zoom });
          export const shared = key => env.sharedStore.get(key);
          export const setShared = (key, val) => { env.sharedStore.set(key, val); return null; };
          export const notify = n => { const id = "notify-" + (++env.nextOverlayId); env.notifyCalls.push({ id, ...n }); return id; };
          export const openOverlay = spec => { const id = "overlay-" + (++env.nextOverlayId); env.openOverlayCalls.push({ id, ...spec }); return id; };
          export const closeOverlay = id => { env.closeOverlayCalls.push(id); return null; };
        `,
      };
    }
    if (url === "mock://gpui-kit") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const { makeNode } = globalThis.__GPUI_TEST_HELPERS__;
          export class View {}
          export const div = () => makeNode("div");
          export const svg = path => makeNode("svg", null, { path });
          export const image = path => makeNode("image", null, { path });
          export const PathBuilder = {
            stroke: () => { const b = { move_to: () => b, line_to: () => b, close: () => b, build: () => ({}) }; return b; },
            fill: () => { const b = { move_to: () => b, line_to: () => b, close: () => b, build: () => ({}) }; return b; },
          };
          export const Background = {
            solid: color => ({ color, opacity: () => ({ color }) }),
          };
        `,
      };
    }
    if (url === "mock://gpui-base") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const { makeNode } = globalThis.__GPUI_TEST_HELPERS__;
          export const h_flex = () => makeNode("h_flex");
          export const v_flex = () => makeNode("v_flex");
          const ctor = tag => ({ new: (id, ...rest) => makeNode(tag, typeof id === "string" ? id : null, { rest }) });
          export const Button = ctor("Button");
          export const Checkbox = ctor("Checkbox");
          export const Input = ctor("Input");
          export const Popover = ctor("Popover");
          export const Popup = { new: (id, trigger) => { const n = makeNode("Popup", id); if (trigger) n.trigger(trigger); return n; } };
          export const Tabs = ctor("Tabs");
          export const Tab = ctor("Tab");
          export const Table = ctor("Table");
          export const TableHeader = ctor("TableHeader");
          export const TableBody = ctor("TableBody");
          export const TableRow = ctor("TableRow");
          export const TableHead = ctor("TableHead");
          export const TableCell = ctor("TableCell");
          export const Progress = ctor("Progress");
          export const ProgressTrack = ctor("ProgressTrack");
          export const ProgressIndicator = ctor("ProgressIndicator");
          export const InputState = {
            new: (opts = {}) => {
              let val = opts.value ?? "";
              const listeners = {};
              return {
                placeholder: opts.placeholder ?? "",
                released: false,
                focused: false,
                value: () => val,
                set_value(next) { val = String(next ?? ""); },
                focus() { this.focused = true; },
                on(ev, fn) { listeners[ev] = fn; },
                emit(ev, cx) { listeners[ev]?.({}, cx); },
                release() { this.released = true; },
              };
            },
          };
          export const ScrollHandle = {
            new: () => ({
              released: false,
              scrolledTo: null,
              scroll_to_item(index) { this.scrolledTo = index; },
              release() { this.released = true; },
            }),
          };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

globalThis.window = {
  paint_path: () => makeNode("paint_path"),
  viewport_size: () => ({ width: 1200, height: 800 }),
  push_toast: options => options.id,
  remove_toast: () => true,
};

const {
  clamp,
  filterSort,
  paginate,
  columnWidth,
  formatDuration,
  timeWindow,
  nearestIndex,
  nearestPoint,
  seriesSegments,
  computeDomain,
  brushWindow,
  formatTime,
  sparklineGeometry,
  matchingCommands,
} = await import("../ui/model.js");

const {
  SPARKLINE_TYPES,
  quantile,
  formatSparkValue,
  sparklineModel,
  hitSparkline,
  sparklineMetric,
} = await import("../ui/sparkline-model.js");

const {
  default: ToastCenterDefault,
  ToastCenter,
  createToastTransport,
  createWorkbenchToastTransport,
} = await import("../ui/toasts.js");

const {
  TabStripController,
  DataTableController,
  TimeSeriesController,
  CommandPaletteController,
} = await import("../ui/composites.js");

function makeCx() {
  const handles = [];
  let notified = 0;
  let stopped = 0;
  return {
    handles,
    get notified() { return notified; },
    get stopped() { return stopped; },
    focus_handle() {
      const h = { focused: false, released: false, focus() { this.focused = true; }, release() { this.released = true; } };
      handles.push(h);
      return h;
    },
    notify() { notified++; },
    stop_propagation() { stopped++; },
  };
}

// ============================================================================
// 1. model.js tests
// ============================================================================
test("model: clamp, filterSort, paginate, columnWidth, formatDuration", () => {
  assert.equal(clamp(15, 0, 10), 10);
  assert.equal(clamp(-5, 0, 10), 0);

  const columns = [
    { key: "name" },
    { key: "status" },
    { key: "owner" },
    { key: "duration", type: "duration" },
    { key: "trend", type: "sparkline", sparkline: { sortBy: "last" } },
  ];
  const rows = [
    { id: "a", name: "Build", status: "success", owner: "Sam", duration: 120, trend: [2, 9] },
    { id: "b", name: "Lint", status: "failed", owner: "Alex", duration: 9, trend: [8, 3] },
    { id: "c", name: "API checks", status: "failed", owner: "Sam", duration: 9, trend: [] },
    { id: "d", name: "Deploy", status: "pending", owner: "Sam", duration: null, trend: [1, 3] },
  ];

  assert.deepEqual(filterSort(rows, columns, "", "all", { key: "duration", direction: "asc" }).map(r => r.id), ["b", "c", "a", "d"]);
  assert.deepEqual(filterSort(rows, columns, "", "all", { key: "duration", direction: "desc" }).map(r => r.id), ["a", "b", "c", "d"]);
  assert.deepEqual(filterSort(rows, columns, "API sam", "failed").map(r => r.id), ["c"]);
  assert.deepEqual(filterSort(rows, columns, "", "all", { key: "trend", direction: "asc" }).map(r => r.id), ["b", "d", "a", "c"]);
  assert.deepEqual(rows.map(r => r.id), ["a", "b", "c", "d"]);

  assert.deepEqual(paginate(rows, 99, 2), { page: 2, pages: 2, rows: rows.slice(2) });
  assert.deepEqual(paginate([], 99, 6), { page: 1, pages: 1, rows: [] });
  assert.equal(columnWidth({ min: 80, max: 200 }, 500), 200);
  assert.equal(columnWidth({ min: 80, max: 200 }, -10), 80);
  assert.equal(formatDuration(119.8), "2m 0s");
  assert.equal(formatDuration(null), "—");
});

test("model: timeWindow, nearestIndex, nearestPoint, seriesSegments, computeDomain, brushWindow, formatTime, sparklineGeometry", () => {
  const unsorted = [{ time: 120000, a: 20 }, { time: 0, a: 10 }, { time: 60000, a: 30 }, { time: NaN, a: 99 }];
  assert.deepEqual(timeWindow(unsorted, 1).map(p => p.time), [60000, 120000]);
  assert.deepEqual(timeWindow([{ time: 0 }, { time: 60000 }, { time: 120000 }], 3, [1000, 90000]), [{ time: 60000 }]);

  assert.equal(nearestIndex(5, 0.5), 2);
  assert.equal(nearestIndex(0, 0.5), -1);
  assert.equal(nearestPoint([{ time: 0 }, { time: 10 }, { time: 1000 }], 0.1), 1);
  assert.equal(nearestPoint([], 0.5), -1);

  const segs = seriesSegments([{ time: 0, v: 0 }, { time: 1, v: null }, { time: 2, v: 50 }], "v");
  assert.equal(segs.length, 2);
  assert.deepEqual(segs[0][0], { x: 0, y: 100, value: 0 });
  assert.deepEqual(segs[1][0], { x: 100, y: 50, value: 50 });

  const autoDom = computeDomain([{ time: 0, lat: 200 }, { time: 1, lat: 450 }], [{ id: "lat" }]);
  assert.ok(autoDom[0] < 200 && autoDom[0] >= 0);
  assert.ok(autoDom[1] > 450);
  assert.deepEqual(computeDomain([], [{ id: "lat" }], [0, 50]), [0, 50]);

  const series = Array.from({ length: 6 }, (_, i) => ({ time: i * 100 }));
  assert.deepEqual(brushWindow(series, 4, 1), [100, 400]);
  assert.equal(brushWindow(series, 2, 2), null);

  assert.equal(formatTime(Date.UTC(2026, 0, 1, 9, 45)), "09:45");

  const geom = sparklineGeometry([0, 2, null, 4]);
  assert.equal(geom.segments.length, 2);
  assert.equal(geom.delta, 4);
  assert.deepEqual(sparklineGeometry([]), { segments: [], last: null, delta: null });
});

test("model: matchingCommands matches across label, group, keywords, and description", () => {
  const cmds = [
    { id: "deploy", label: "Deploy service", group: "Ops", keywords: "release prod", description: "Push to cluster" },
    { id: "logs", label: "Tail logs", group: "Debug", keywords: ["stream", "stdout"] },
    { id: "theme", label: "Switch theme", group: "Appearance" },
  ];
  assert.equal(matchingCommands(cmds, "").length, 3);
  assert.deepEqual(matchingCommands(cmds, "ops cluster").map(c => c.id), ["deploy"]);
  assert.deepEqual(matchingCommands(cmds, "stdout debug").map(c => c.id), ["logs"]);
  assert.deepEqual(matchingCommands(cmds, "nonexistent"), []);
});

// ============================================================================
// 2. sparkline-model.js tests
// ============================================================================
test("sparkline-model: all 10 types handle empty data and key geometry invariants", () => {
  for (const type of SPARKLINE_TYPES) {
    const m = sparklineModel([], { type });
    assert.equal(m.known.length, 0, type);
    assert.equal(hitSparkline(m, 0.5), null, type);
    assert.ok(m.domain.every(Number.isFinite), type);
  }
  const box = sparklineModel([4, 5, 5, 6, 7, 7, 8, 9, 9, 10, 24], { type: "boxPlot" });
  assert.equal(box.box.median, 7);
  assert.deepEqual(box.box.outliers, [24]);
  assert.equal(quantile([10, 20, 30], 0.5), 20);
  assert.equal(formatSparkValue(119.8, { valueFormat: "duration" }), "2m 0s");
  assert.equal(sparklineMetric([2, null, 9], { sortBy: "mean" }), 5.5);
  assert.equal(sparklineMetric([2, 9, 4], { sortBy: "median" }), 4);
});

// ============================================================================
// 3. toasts.js tests
// ============================================================================
test("ToastCenter: scoping isolation, stable replacement, validation, and default export parity", () => {
  assert.equal(ToastCenter, ToastCenterDefault);
  const active = new Map();
  const makeHostTransport = () => ({
    post(options) { active.set(options.id, options); return options.id; },
    remove(id) { return active.delete(id); },
  });

  const first = new ToastCenter("alpha", makeHostTransport());
  const second = new ToastCenter("beta", makeHostTransport());

  const id1 = first.show({ title: "Saved", level: "success" });
  assert.equal(active.get(id1).timeout, 3500);
  assert.equal(first.show({ title: "Saved again", level: "success" }), id1);
  assert.equal(active.size, 1);

  const id2 = second.show({ title: "Other notice", level: "info" });
  assert.equal(active.size, 2);
  assert.equal(first.dismiss(id2), false);
  assert.throws(() => first.replace(id2, { title: "Hijack" }), /another component/);
  assert.throws(() => first.show({ title: "   " }), /title/);
  assert.throws(() => first.show({ title: "Bad", level: "debug" }), /level/);

  assert.equal(first.clear(), 1);
  assert.equal(active.size, 1);
  assert.ok(active.has(id2));
  assert.equal(second.close(), 1);
  assert.equal(active.size, 0);
});

test("createToastTransport / createWorkbenchToastTransport: uses notify for timed, herdr-ui-toast overlay for persistent, and guards checking()", () => {
  assert.equal(createToastTransport, createWorkbenchToastTransport);
  mockEnv.notifyCalls.length = 0;
  mockEnv.openOverlayCalls.length = 0;
  mockEnv.closeOverlayCalls.length = 0;
  mockEnv.checking = false;

  const center = new ToastCenter("demo", createToastTransport());
  const timedId = center.show({ title: "Build passed", description: "All checks green", level: "success", timeout: 4000 });
  assert.equal(mockEnv.notifyCalls.length, 1);
  assert.equal(mockEnv.notifyCalls[0].title, "Build passed");
  assert.equal(mockEnv.openOverlayCalls.length, 0);

  const persistentId = center.show({ title: "Deploying…", key: "op", level: "info", timeout: null });
  assert.equal(mockEnv.openOverlayCalls.length, 1);
  assert.equal(mockEnv.openOverlayCalls[0].mod, "herdr-ui-toast");
  assert.equal(mockEnv.openOverlayCalls[0].props.persistent, true);

  // Custom mod override remains supported
  const customCenter = new ToastCenter("custom", createWorkbenchToastTransport({ mod: "custom-toast" }));
  const customId = customCenter.show({ title: "Custom", key: "c", level: "warning", timeout: null });
  assert.equal(mockEnv.openOverlayCalls[1].mod, "custom-toast");
  customCenter.dismiss(customId);

  center.replace(persistentId, { title: "Deployed", level: "success", timeout: 3000 });
  assert.equal(mockEnv.closeOverlayCalls.includes(persistentId), true);
  assert.equal(mockEnv.notifyCalls.length, 2);

  // During `herdr-app check`, transport must not call notify/openOverlay/closeOverlay
  mockEnv.checking = true;
  const checkNotifyCount = mockEnv.notifyCalls.length;
  const checkOverlayCount = mockEnv.openOverlayCalls.length;
  const checkCloseCount = mockEnv.closeOverlayCalls.length;
  const checkedId = center.show({ title: "During check", key: "chk", timeout: null });
  center.dismiss(checkedId);
  assert.equal(mockEnv.notifyCalls.length, checkNotifyCount);
  assert.equal(mockEnv.openOverlayCalls.length, checkOverlayCount);
  assert.equal(mockEnv.closeOverlayCalls.length, checkCloseCount);
  mockEnv.checking = false;
  center.dismiss(timedId);
});

// ============================================================================
// 4. composites.js multi-instance separation & controller behavior tests
// ============================================================================
test("DataTableController: two instances with identical row IDs have zero colliding GPUI IDs and zero hardcoded pipeline copy", () => {
  mockEnv.sharedStore.clear();
  const cx = makeCx();
  const sharedRows = [
    { id: "r1", title: "Alpha", status: "active", latency: [10, 20, 15], details: { region: "eu-west", summary: "Healthy node" } },
    { id: "r2", title: "Beta", status: "error", latency: [40, 80, 95], details: "Degraded disk" },
  ];
  const columns = [
    { key: "title", label: "Service", width: 140 },
    { key: "latency", label: "Latency", type: "sparkline", width: 100, sparkline: { type: "line", sortBy: "last" } },
    { key: "status", label: "Health", type: "status", width: 90 },
  ];

  const tableA = new DataTableController();
  tableA.init({
    id: "services-eu",
    title: "EU Services",
    subtitle: "Primary region",
    rows: sharedRows,
    columns,
    statusFilters: [{ value: "all", label: "All" }, { value: "active", label: "Active" }, { value: "error", label: "Error" }],
    expose: true,
  }, cx);
  tableA.expanded.add("r1");

  const tableB = new DataTableController();
  tableB.init({
    id: "services-us",
    title: "US Services",
    rows: sharedRows,
    columns,
    statusFilters: [{ value: "all", label: "All" }, { value: "active", label: "Active" }],
    expose: true,
  }, cx);
  tableB.expanded.add("r1");

  const treeA = tableA.render(cx);
  const treeB = tableB.render(cx);

  const idsA = collectIds(treeA);
  const idsB = collectIds(treeB);
  assert.ok(idsA.length > 10);
  assert.ok(idsB.length > 10);

  // Every ID in each table must be scoped to its own prefix
  for (const id of idsA) assert.ok(id === "services-eu" || id.startsWith("services-eu-"), `Unprefixed ID in tableA: ${id}`);
  for (const id of idsB) assert.ok(id === "services-us" || id.startsWith("services-us-"), `Unprefixed ID in tableB: ${id}`);

  // Zero intersection between the two tables
  const setA = new Set(idsA);
  const overlap = idsB.filter(id => setA.has(id));
  assert.deepEqual(overlap, []);

  // Verify chevron icons come from iconPath (never mods/workspace-chrome/...)
  const svgs = collectSvgs(treeA);
  assert.ok(svgs.some(p => p.endsWith("/chevron-down.svg")));
  assert.ok(svgs.some(p => p.endsWith("/chevron-right.svg")));
  assert.ok(svgs.every(p => !p.includes("workspace-chrome")));

  // Verify zero hardcoded pipeline strings
  const allText = collectTexts(treeA).join(" ");
  assert.ok(!allText.includes("Demo pipeline data"));
  assert.ok(!allText.includes("No matching pipelines"));

  // Distinct scoped UI state keys
  assert.ok(mockEnv.sharedStore.has("workbench.ui.herdr-ui.table.services-eu"));
  assert.ok(mockEnv.sharedStore.has("workbench.ui.herdr-ui.table.services-us"));

  tableA.close();
  tableB.close();
  assert.equal(tableA.query.released, true);
  assert.equal(tableB.query.released, true);
  assert.ok(cx.handles.every(h => h.released));
});

test("TimeSeriesController: two instances coexist without ID collisions and auto-compute domains when domain is null", () => {
  mockEnv.sharedStore.clear();
  const cx = makeCx();
  const base = Date.UTC(2026, 11, 9, 12, 0);
  const dataA = Array.from({ length: 10 }, (_, i) => ({ time: base + i * 30000, p95: 120 + i * 10 }));
  const dataB = Array.from({ length: 10 }, (_, i) => ({ time: base + i * 30000, rps: 1200 + i * 50 }));

  const chartA = new TimeSeriesController();
  chartA.init({
    id: "latency-chart",
    title: "API Latency",
    subtitle: "p95 milliseconds",
    data: dataA,
    series: [{ id: "p95", name: "p95", color: "ansi4" }],
    domain: null,
    unit: "ms",
    ranges: [5, 15],
    defaultRange: 15,
    expose: true,
  }, cx);

  const chartB = new TimeSeriesController();
  chartB.init({
    id: "throughput-chart",
    title: "Throughput",
    data: dataB,
    series: [{ id: "rps", name: "Req/s", color: "ansi2" }],
    domain: null,
    unit: "/s",
    ranges: [5, 30, 60],
    defaultRange: 30,
    expose: true,
  }, cx);

  const treeA = chartA.render(cx);
  const treeB = chartB.render(cx);

  const idsA = collectIds(treeA);
  const idsB = collectIds(treeB);
  for (const id of idsA) assert.ok(id === "latency-chart" || id.startsWith("latency-chart-"), `Unprefixed ID in chartA: ${id}`);
  for (const id of idsB) assert.ok(id === "throughput-chart" || id.startsWith("throughput-chart-"), `Unprefixed ID in chartB: ${id}`);

  const setA = new Set(idsA);
  assert.deepEqual(idsB.filter(id => setA.has(id)), []);

  // Auto-computed domains differ and reflect each chart's actual data
  const stateA = mockEnv.sharedStore.get("workbench.ui.herdr-ui.chart.latency-chart").state;
  const stateB = mockEnv.sharedStore.get("workbench.ui.herdr-ui.chart.throughput-chart").state;
  assert.ok(stateA.domain[1] >= 210 && stateA.domain[1] < 300);
  assert.ok(stateB.domain[1] >= 1650 && stateB.domain[0] >= 1000);

  // Zero hardcoded CPU/GPU copy
  const textsA = collectTexts(treeA).join(" ");
  assert.ok(!textsA.includes("CPU") && !textsA.includes("GPU"));

  // Keyboard navigation
  chartA.key({ key: "home" }, cx);
  assert.equal(chartA.hover, 0);
  chartA.key({ key: "right" }, cx);
  assert.equal(chartA.hover, 1);
  chartA.key({ key: "end" }, cx);
  assert.equal(chartA.hover, 9);
  chartA.key({ key: "escape" }, cx);
  assert.equal(chartA.hover, null);

  chartA.close();
  chartB.close();
  assert.ok(cx.handles.every(h => h.released));
});

test("TabStripController: keyboard navigation skips disabled tabs and isolates IDs across instances", () => {
  const cx = makeCx();
  const changes = [];
  const tabsA = new TabStripController();
  tabsA.init({
    id: "main-tabs",
    items: [
      { id: "one", label: "One", icon: "layers" },
      { id: "two", label: "Two", disabled: true },
      { id: "three", label: "Three", icon: "activity" },
    ],
    value: "one",
    onChange: id => changes.push(id),
  }, cx);

  const tabsB = new TabStripController();
  tabsB.init({
    id: "sub-tabs",
    items: [{ id: "one", label: "One" }, { id: "three", label: "Three" }],
    value: "one",
    variant: "underline",
  }, cx);

  tabsA.key({ key: "right" }, 0, cx);
  assert.equal(tabsA.value, "three");
  assert.deepEqual(changes, ["three"]);

  tabsA.key({ key: "home" }, 2, cx);
  assert.equal(tabsA.value, "one");

  const idsA = collectIds(tabsA.render(cx));
  const idsB = collectIds(tabsB.render(cx));
  const setA = new Set(idsA);
  assert.deepEqual(idsB.filter(id => setA.has(id)), []);

  tabsA.close();
  tabsB.close();
  assert.ok(cx.handles.every(h => h.released));
});

test("CommandPaletteController: never builds option list while closed, groups & executes commands when open", () => {
  const cx = makeCx();
  const ran = [];
  const palette = new CommandPaletteController();
  palette.init({
    id: "quick-palette",
    commands: [
      { id: "open-settings", label: "Open Settings", group: "App", icon: "settings", shortcut: ["⌘", ","] },
      { id: "new-task", label: "Create Task", group: "Workspace", icon: "plus", keywords: "add item" },
      { id: "clear-cache", label: "Clear Cache", group: "App", description: "Reset local data" },
    ],
    onRun: cmd => ran.push(cmd.id),
  }, cx);

  // Closed render must NOT construct command option rows or group headers
  const closedIds = collectIds(palette.render(cx));
  assert.ok(!closedIds.some(id => id.includes("-cmd-") || id.includes("-group-") || id.endsWith("-results")));

  // Open and verify grouped option IDs exist and are prefixed
  palette.open(cx);
  const openIds = collectIds(palette.render(cx));
  assert.ok(openIds.includes("quick-palette-cmd-open-settings"));
  assert.ok(openIds.includes("quick-palette-cmd-clear-cache"));
  assert.ok(openIds.includes("quick-palette-cmd-new-task"));
  for (const id of openIds) assert.ok(id.startsWith("quick-palette-"), `Unprefixed ID in palette: ${id}`);

  // Keyboard navigation follows visual group order (App: open-settings, clear-cache; Workspace: new-task)
  palette.key({ key: "down" }, cx);
  assert.equal(palette.highlight, 1);
  palette.key({ key: "enter" }, cx);
  assert.deepEqual(ran, ["clear-cache"]);
  assert.equal(palette.isOpen, false);

  // Filtering + escape
  palette.open(cx);
  palette.query.set_value("add item");
  assert.deepEqual(palette.results().map(c => c.id), ["new-task"]);
  palette.key({ key: "escape" }, cx);
  assert.equal(palette.isOpen, false);

  palette.close();
  assert.equal(palette.query.released, true);
  assert.equal(palette.scroll.released, true);
  assert.ok(cx.handles.every(h => h.released));
});
