import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";

// ---- Pure JS imports first (verifies zero gpui/herdr dependency in data-model.js & model.js) ----
import {
  DATA_STATES,
  DATA_SOURCES,
  NOTIFICATION_LEVELS,
  WIDGET_API_ERRORS,
  MAX_WIDGET_API_RECEIPTS,
  normalizeDataState,
  formatAge,
  computeFreshness,
  createDataEnvelope,
  DataSourceController,
  createDataSource,
  LinkBus,
  createLinkBus,
  WidgetApiController,
  createWidgetApi,
  ViewStateStore,
  createViewStateStore,
  NotificationInboxController,
  createNotificationInbox,
} from "../ui/data-model.js";

import {
  filterSort,
  matchesColumnFilter,
  computeAggregates,
  groupRows,
  escapeCsvCell,
  exportTableData,
} from "../ui/model.js";

// ---- In-process virtual mocks for native GPUI/Herdr render tests (data.js & composites.js) ----
const mockEnv = {
  checking: false,
  zoom: 1,
  sharedStore: new Map(),
  clipboard: [],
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
    blocked: "#e05252",
    done: "#4caf50",
    ansi1: "#e05252",
    ansi2: "#4caf50",
    ansi3: "#e5a00d",
    ansi4: "#4da3ff",
    ansi5: "#b37feb",
    ansi6: "#36cfc9",
  },
};

globalThis.__HERDR_INFRA_ENV__ = mockEnv;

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

function collectTexts(node, out = []) {
  if (typeof node === "string") { out.push(node); return out; }
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node.__children)) {
    for (const child of node.__children) collectTexts(child, out);
  }
  return out;
}

function findNodeById(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.__id === id) return node;
  if (Array.isArray(node.__children)) {
    for (const child of node.__children) {
      const found = findNodeById(child, id);
      if (found) return found;
    }
  }
  return null;
}

function collectSvgs(node, out = []) {
  if (!node || typeof node !== "object") return out;
  if (node.__tag === "svg" && node.__attrs.path) out.push(node.__attrs.path);
  if (Array.isArray(node.__children)) {
    for (const child of node.__children) collectSvgs(child, out);
  }
  return out;
}

globalThis.__GPUI_INFRA_HELPERS__ = { makeNode };

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "herdr" || specifier === "gpui-kit" || specifier === "gpui-base") {
      return { shortCircuit: true, url: `mock-infra://${specifier}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock-infra://herdr") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const env = globalThis.__HERDR_INFRA_ENV__;
          export const checking = () => env.checking;
          export const theme = () => env.theme;
          export const settings = () => ({ zoom: env.zoom });
          export const shared = key => env.sharedStore.get(key);
          export const setShared = (key, val) => { env.sharedStore.set(key, val); return null; };
          export const notify = () => "n-1";
          export const openOverlay = () => "o-1";
          export const closeOverlay = () => null;
        `,
      };
    }
    if (url === "mock-infra://gpui-kit") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const { makeNode } = globalThis.__GPUI_INFRA_HELPERS__;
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
    if (url === "mock-infra://gpui-base") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const { makeNode } = globalThis.__GPUI_INFRA_HELPERS__;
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
                value: () => val,
                set_value(next) { val = String(next ?? ""); },
                focus() {},
                on(ev, fn) { listeners[ev] = fn; },
                emit(ev, cx) { listeners[ev]?.({}, cx); },
                release() { this.released = true; },
              };
            },
          };
          export const ScrollHandle = {
            new: () => ({ released: false, scroll_to_item() {}, release() { this.released = true; } }),
          };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const {
  FreshnessBadge,
  DataStateView,
  AsyncStateContainer,
  NotificationInbox,
  NotificationInboxView,
} = await import("../ui/data.js");

const { DataTableController } = await import("../ui/composites.js");

function makeCx() {
  const handles = [];
  let notified = 0;
  return {
    handles,
    get notified() { return notified; },
    focus_handle() {
      const h = { focused: false, released: false, focus() { this.focused = true; }, release() { this.released = true; } };
      handles.push(h);
      return h;
    },
    notify() { notified += 1; },
    stop_propagation() {},
    write_to_clipboard(text) { mockEnv.clipboard.push(text); },
  };
}

// ============================================================================
// 1. DATA_STATES & Freshness
// ============================================================================
test("data-model: DATA_STATES, freshness calculation, and live-first defaults", () => {
  assert.deepEqual(DATA_STATES, ["loading", "warming-up", "ready", "empty", "error", "stale"]);
  assert.deepEqual(DATA_SOURCES, ["live", "snapshot", "sample"]);
  assert.equal(normalizeDataState("ready"), "ready");
  assert.equal(normalizeDataState("bogus"), "warming-up");

  assert.equal(formatAge(1200), "just now");
  assert.equal(formatAge(18_000), "18s ago");
  assert.equal(formatAge(125_000), "2m ago");
  assert.equal(formatAge(7_200_000), "2h ago");
  assert.equal(formatAge(172_800_000), "2d ago");

  const base = 1_700_000_000_000;
  const fresh = computeFreshness({ updatedAt: base, staleAfterMs: 30_000, now: base + 10_000, source: "live" });
  assert.equal(fresh.source, "live");
  assert.equal(fresh.isSample, false);
  assert.equal(fresh.isStale, false);
  assert.equal(fresh.ageLabel, "10s ago");

  const stale = computeFreshness({ updatedAt: base, staleAfterMs: 30_000, now: base + 65_000, source: "live" });
  assert.equal(stale.isStale, true);
  assert.match(stale.label, /Stale/);

  const sample = computeFreshness({ updatedAt: base, now: base + 1000, isSample: true });
  assert.equal(sample.source, "sample");
  assert.equal(sample.isSample, true);
  assert.match(sample.label, /Sample/);

  const env = createDataEnvelope();
  assert.equal(env.status, "warming-up");
  assert.equal(env.source, "live");
  assert.equal(env.isSample, false);
});

// ============================================================================
// 2. DataSourceController
// ============================================================================
test("DataSourceController: live-first warming-up, opt-in sample, stale preservation, sync & async pull refresh", async () => {
  let clock = 1_700_000_000_000;
  const events = [];
  const sampleFixture = [{ id: "demo-1", val: 42 }];

  // Even when sampleData is provided, live-first default stays in warming-up unless isSample: true!
  const ds = createDataSource({
    id: "cpu-monitor",
    monitoring: true,
    samplesNeeded: 3,
    staleAfterMs: 30_000,
    sampleData: sampleFixture,
    now: () => clock,
  });
  const unsub = ds.subscribe((snap, ev) => events.push({ status: snap.status, type: ev.type }));

  assert.equal(ds.status, "warming-up");
  assert.equal(ds.source, "live");
  assert.equal(ds.isSample, false);
  assert.equal(ds.read(), null);

  // Push live samples until samplesNeeded reached
  ds.pushSample({ v: 10 });
  assert.equal(ds.status, "warming-up");
  assert.equal(ds.sampleCount, 1);

  ds.pushSample({ v: 20 });
  assert.equal(ds.status, "warming-up");
  ds.pushSample({ v: 30 });
  assert.equal(ds.status, "ready");
  assert.equal(ds.read().length, 3);
  assert.equal(ds.isSample, false);

  // Pull-based freshness check transitions ready -> stale after staleAfterMs
  clock += 45_000;
  const freshness = ds.checkFreshness();
  assert.equal(freshness.isStale, true);
  assert.equal(ds.status, "stale");

  // Refresh error preserves prior data in stale state rather than blanking
  ds.setData([{ v: 50 }]);
  assert.equal(ds.status, "ready");
  ds.setError(new Error("Upstream timeout"));
  assert.equal(ds.status, "stale");
  assert.equal(ds.retryCount, 1);
  assert.equal(ds.error, "Upstream timeout");
  assert.deepEqual(ds.read(), [{ v: 50 }]);

  // Explicit opt-in sample data
  ds.useSampleData();
  assert.equal(ds.status, "ready");
  assert.equal(ds.isSample, true);
  assert.equal(ds.source, "sample");
  assert.deepEqual(ds.read(), sampleFixture);

  // Reset returns to live-first warming-up; error without prior data transitions to error
  ds.reset();
  assert.equal(ds.status, "warming-up");
  assert.equal(ds.isSample, false);
  ds.setError("Connection refused");
  assert.equal(ds.status, "error");
  assert.equal(ds.retryCount, 1);

  // Pull refresh with sync & async readers
  const syncRes = ds.refresh({ reader: () => [{ id: "live-1" }] });
  assert.equal(syncRes.ok, true);
  assert.equal(ds.status, "ready");
  assert.equal(ds.retryCount, 0);

  const asyncRes = await ds.refresh({
    reader: async () => [],
  });
  assert.equal(asyncRes.ok, true);
  assert.equal(ds.status, "empty");

  const snap = ds.snapshot();
  assert.equal(snap.id, "cpu-monitor");
  assert.equal(snap.status, "empty");
  assert.ok(events.length >= 6);

  unsub();
  ds.close();

  // Explicit opt-in at construction
  const optIn = new DataSourceController({
    id: "demo-only",
    isSample: true,
    sampleData: [{ ok: true }],
    now: () => clock,
  });
  assert.equal(optIn.status, "ready");
  assert.equal(optIn.isSample, true);
  assert.equal(optIn.source, "sample");
});

// ============================================================================
// 3. LinkBus
// ============================================================================
test("LinkBus: select, filter, focus, clear, self-echo suppression, and cycle prevention", () => {
  const bus = createLinkBus("dashboard-links", { maxDepth: 3 });
  const receivedA = [];
  const receivedB = [];

  const unsubA = bus.subscribe(["select", "filter", "clear"], ev => receivedA.push(ev), { source: "table-a" });
  const unsubB = bus.subscribe(ev => receivedB.push(ev), { source: "chart-b" });

  // Source A selects -> B receives, A does NOT self-echo
  const r1 = bus.select("table-a", ["row-1", "row-2"]);
  assert.equal(r1.dropped, false);
  assert.equal(r1.delivered, 1);
  assert.equal(receivedA.length, 0);
  assert.equal(receivedB.length, 1);
  assert.deepEqual(bus.getSelection().ids, ["row-1", "row-2"]);

  // Source B filters -> A receives
  bus.filter("chart-b", { region: "eu-west", status: "error" });
  assert.equal(receivedA.length, 1);
  assert.deepEqual(bus.getFilters(), { region: "eu-west", status: "error" });

  // Removing a filter with null
  bus.filter("chart-b", "status", null);
  assert.deepEqual(bus.getFilters(), { region: "eu-west" });

  // Focus & clear
  bus.focus("table-a", { nodeId: "svc-api" });
  assert.equal(bus.getFocused().nodeId, "svc-api");
  bus.clear("table-a", "select");
  assert.equal(bus.getSelection(), null);
  assert.deepEqual(bus.getFilters(), { region: "eu-west" });

  // Cycle prevention: A -> B -> A must be dropped safely
  const cyclicBus = new LinkBus("cycle-test", { maxDepth: 4 });
  let hopCount = 0;
  cyclicBus.subscribe("select", ev => {
    hopCount += 1;
    cyclicBus.select("widget-b", ev.payload.ids);
  }, { source: "widget-b" });
  cyclicBus.subscribe("select", ev => {
    hopCount += 1;
    // Attempt cyclic re-publish back to widget-a (already in active source chain!)
    const cyclicRes = cyclicBus.select("widget-a", ev.payload.ids);
    assert.equal(cyclicRes.dropped, true);
    assert.equal(cyclicRes.reason, "cycle");
  }, { source: "widget-a" });

  cyclicBus.select("widget-a", ["x1"]);
  assert.equal(hopCount, 2);
  assert.equal(cyclicBus.droppedCycles, 1);

  const snap = bus.snapshot();
  assert.equal(snap.id, "dashboard-links");
  assert.equal(snap.subscriberCount, 2);

  unsubA();
  unsubB();
  bus.close();
  cyclicBus.close();
});

// ============================================================================
// 4. WidgetApiController
// ============================================================================
test("WidgetApiController: revisions, optimistic concurrency, error codes, idempotency 16-receipt cache", () => {
  let clock = 1_700_000_000_000;
  let executions = 0;
  const api = createWidgetApi({
    id: "jobs-table",
    title: "Jobs",
    initialState: { query: "", selected: [] },
    context: () => ({ space: "space-alpha" }),
    now: () => clock,
    handlers: {
      setQuery: {
        description: "Update search query",
        schema: {
          type: "object",
          required: ["query"],
          additionalProperties: false,
          properties: { query: { type: "string", maxLength: 64 } },
        },
        run(state, args) {
          executions += 1;
          return { ...state, query: args.query };
        },
      },
      selectRows(state, args, ctx) {
        executions += 1;
        ctx.setState({ ...state, selected: args.ids ?? [] });
        return { count: (args.ids ?? []).length };
      },
      badAsync() {
        return Promise.resolve({ oops: true });
      },
    },
  });

  // Initial get
  const g1 = api.get();
  assert.equal(g1.ok, true);
  assert.equal(g1.revision, 1);
  assert.deepEqual(g1.state, { query: "", selected: [] });

  // Valid mutation with if_revision & request_id
  const d1 = api.dispatch({
    action: "setQuery",
    args: { query: "failed" },
    if_revision: 1,
    request_id: "req-0001",
    context: { space: "space-alpha" },
  });
  assert.equal(d1.ok, true);
  assert.equal(d1.revision, 2);
  assert.equal(d1.state.query, "failed");
  assert.equal(executions, 1);

  // Idempotent replay returns cached receipt WITHOUT re-executing handler
  const replay = api.dispatch({
    action: "setQuery",
    args: { query: "failed" },
    if_revision: 1,
    request_id: "req-0001",
    context: { space: "space-alpha" },
  });
  assert.equal(replay.ok, true);
  assert.equal(replay.revision, 2);
  assert.equal(executions, 1);

  // Reusing same request_id with DIFFERENT payload returns ID_REUSED
  const reused = api.dispatch({
    action: "setQuery",
    args: { query: "other" },
    if_revision: 2,
    request_id: "req-0001",
  });
  assert.equal(reused.ok, false);
  assert.equal(reused.error.code, WIDGET_API_ERRORS.ID_REUSED);

  // Stale if_revision returns CONFLICT
  const conflict = api.dispatch("setQuery", { query: "abc" }, { if_revision: 1 });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.error.code, WIDGET_API_ERRORS.CONFLICT);
  assert.equal(conflict.error.details.current_revision, 2);

  // Busy guard returns BUSY
  api.setBusy(true);
  const busyRes = api.dispatch("setQuery", { query: "abc" }, { if_revision: 2 });
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.error.code, WIDGET_API_ERRORS.BUSY);
  api.setBusy(false);

  // Context mismatch returns CONTEXT_CHANGED
  const ctxRes = api.dispatch({
    action: "setQuery",
    args: { query: "abc" },
    if_revision: 2,
    context: { space: "space-beta" },
  });
  assert.equal(ctxRes.ok, false);
  assert.equal(ctxRes.error.code, WIDGET_API_ERRORS.CONTEXT_CHANGED);

  // Unknown action returns INVALID_ACTION
  const unknown = api.dispatch("nonExistent", {});
  assert.equal(unknown.ok, false);
  assert.equal(unknown.error.code, WIDGET_API_ERRORS.INVALID_ACTION);

  // Schema violation returns INVALID_ARGUMENT
  const invalidArg = api.dispatch("setQuery", { query: 123, extra: true });
  assert.equal(invalidArg.ok, false);
  assert.equal(invalidArg.error.code, WIDGET_API_ERRORS.INVALID_ARGUMENT);

  // Prototype pollution rejected
  const protoArg = api.dispatch("selectRows", JSON.parse('{"__proto__":{"polluted":true}}'));
  assert.equal(protoArg.ok, false);
  assert.equal(protoArg.error.code, WIDGET_API_ERRORS.INVALID_ARGUMENT);

  // Returning a Promise returns ASYNC_UNSUPPORTED and does not mutate state
  const asyncErr = api.dispatch("badAsync", {});
  assert.equal(asyncErr.ok, false);
  assert.equal(asyncErr.error.code, WIDGET_API_ERRORS.ASYNC_UNSUPPORTED);

  // Registering an AsyncFunction throws immediately
  assert.throws(() => api.registerHandler("asyncFn", async () => {}), /synchronous/i);

  // Imperative ctx.setState + return value
  const selRes = api.dispatch("selectRows", { ids: ["a", "b"] }, { if_revision: 2, request_id: "req-0002" });
  assert.equal(selRes.ok, true);
  assert.equal(selRes.revision, 3);
  assert.deepEqual(selRes.result, { count: 2 });

  // 16-receipt cache eviction (FIFO)
  for (let i = 3; i <= 20; i += 1) {
    api.dispatch("selectRows", { ids: [`r-${i}`] }, { request_id: `req-${String(i).padStart(4, "0")}` });
  }
  assert.equal(api.listReceipts().length, MAX_WIDGET_API_RECEIPTS);
  assert.equal(api.getReceipt("req-0001"), null);
  assert.ok(api.getReceipt("req-0020")?.ok);

  // Snapshot for workbench.ui.*
  const snap = api.snapshot();
  assert.equal(snap.id, "jobs-table");
  assert.equal(snap.receipt_count, 16);
  assert.ok(snap.actions.includes("setQuery"));
});

// ============================================================================
// 5. ViewStateStore
// ============================================================================
test("ViewStateStore: get, set, patch, reset, serialize/hydrate, storage adapter", () => {
  const backing = new Map();
  const storage = {
    getItem: k => backing.get(k) ?? null,
    setItem: (k, v) => backing.set(k, v),
    removeItem: k => backing.delete(k),
  };

  const store = createViewStateStore("report-1", {
    defaults: { activeTab: "overview", sort: { key: "name", direction: "asc" }, collapsedGroups: [] },
    storage,
  });

  assert.equal(store.get("activeTab"), "overview");
  store.set("activeTab", "metrics");
  assert.equal(store.get("activeTab"), "metrics");

  store.patch({ columnWidths: { name: 200, status: 110 }, hiddenSeries: ["p99"] });
  assert.deepEqual(store.get("columnWidths"), { name: 200, status: 110 });
  assert.equal(backing.size, 1);

  const serialized = store.serialize();
  const restored = createViewStateStore("report-1", {
    defaults: { activeTab: "overview", collapsedGroups: [] },
  });
  const hyd = restored.hydrate(serialized);
  assert.equal(hyd.ok, true);
  assert.equal(restored.get("activeTab"), "metrics");
  assert.deepEqual(restored.get("hiddenSeries"), ["p99"]);

  // Reject malformed JSON & reserved keys
  assert.equal(restored.hydrate("{bad json").ok, false);
  assert.equal(restored.hydrate('{"state":{"__proto__":{"x":1}}}').ok, false);
  assert.throws(() => store.set("__proto__", {}), /Invalid view-state key/);

  // Partial & full reset
  store.reset(["activeTab"]);
  assert.equal(store.get("activeTab"), "overview");
  assert.deepEqual(store.get("hiddenSeries"), ["p99"]);

  store.reset();
  assert.equal(store.get("hiddenSeries", null), null);
  assert.equal(store.get("activeTab"), "overview");

  // Auto-hydration from storage on new instance
  store.set("activeTab", "logs");
  const reloaded = createViewStateStore("report-1", { defaults: { activeTab: "overview" }, storage });
  assert.equal(reloaded.get("activeTab"), "logs");
});

// ============================================================================
// 6. NotificationInboxController
// ============================================================================
test("NotificationInboxController: push, bounded history, unreadCount, markRead, markAllRead, dismiss, filter, clear", () => {
  let clock = 1_700_000_000_000;
  const inbox = createNotificationInbox({ id: "ops-inbox", maxItems: 3, now: () => clock });

  const n1 = inbox.push({ title: "Deploy started", level: "info", source: "ci" });
  clock += 5_000;
  const n2 = inbox.push({ title: "Latency spike", description: "p95 > 800ms", level: "warning", source: "monitor" });
  clock += 5_000;
  const n3 = inbox.push({ title: "Worker crashed", level: "error", source: "agent" });

  assert.equal(inbox.count, 3);
  assert.equal(inbox.unreadCount, 3);
  assert.equal(inbox.items[0].id, n3.id);

  // Pushing a 4th item evicts the oldest (bounded maxItems = 3)
  clock += 5_000;
  const n4 = inbox.push({ title: "Recovered", level: "success", source: "monitor" });
  assert.equal(inbox.count, 3);
  assert.deepEqual(inbox.items.map(i => i.id), [n4.id, n3.id, n2.id]);

  // Filtering
  assert.equal(inbox.filter({ level: "error" }).length, 1);
  assert.equal(inbox.filter({ source: "monitor" }).length, 2);
  assert.equal(inbox.filter({ query: "p95" }).length, 1);

  // Mark read / unread / markAllRead
  assert.equal(inbox.markRead(n3.id), true);
  assert.equal(inbox.markRead(n3.id), false);
  assert.equal(inbox.unreadCount, 2);
  assert.equal(inbox.filter({ unreadOnly: true }).length, 2);

  assert.equal(inbox.markAllRead(), 2);
  assert.equal(inbox.unreadCount, 0);

  // Dismiss & clear
  assert.equal(inbox.dismiss(n2.id), true);
  assert.equal(inbox.dismiss("missing"), false);
  assert.equal(inbox.count, 2);

  assert.equal(inbox.clear(), 2);
  assert.equal(inbox.count, 0);

  // Validation
  assert.throws(() => inbox.push({ title: "   " }), /title/);
  assert.throws(() => inbox.push({ title: "Bad", level: "verbose" }), /level/);
  assert.ok(NOTIFICATION_LEVELS.includes("error"));
});

// ============================================================================
// 7. Native GPUI renderers in ui/data.js
// ============================================================================
test("data.js: FreshnessBadge, DataStateView/AsyncStateContainer, and NotificationInbox render all states with prefixed IDs", () => {
  assert.equal(AsyncStateContainer, DataStateView);
  const base = 1_700_000_000_000;

  // FreshnessBadge across modes
  const bLive = FreshnessBadge("fb-live", { source: "live", updatedAt: base, now: base + 12_000 });
  assert.ok(collectTexts(bLive).join(" ").includes("Live"));
  assert.ok(collectTexts(bLive).join(" ").includes("12s ago"));

  const bSample = FreshnessBadge("fb-sample", { isSample: true, updatedAt: base, now: base + 2_000 });
  assert.ok(collectTexts(bSample).join(" ").includes("Sample"));

  // DataStateView renders all 6 states cleanly
  let retried = 0;
  let refreshed = 0;
  let sampled = 0;
  const cx = makeCx();

  const loadingTree = DataStateView("ds-load", { status: "loading", now: base });
  assert.ok(collectTexts(loadingTree).join(" ").includes("Loading"));
  for (const id of collectIds(loadingTree)) assert.ok(id === "ds-load" || id.startsWith("ds-load-"));

  const warmTree = DataStateView("ds-warm", {
    status: "warming-up",
    sampleCount: 1,
    samplesNeeded: 3,
    onRefresh: () => { refreshed += 1; },
    onUseSample: () => { sampled += 1; },
  });
  assert.ok(collectTexts(warmTree).join(" ").includes("1/3"));
  findNodeById(warmTree, "ds-warm-use-sample").__handlers.on_click({}, cx);
  assert.equal(sampled, 1);

  const emptyTree = DataStateView("ds-empty", { status: "empty", emptyTitle: "No jobs yet" });
  assert.ok(collectTexts(emptyTree).join(" ").includes("No jobs yet"));

  const errorTree = DataStateView("ds-err", {
    status: "error",
    error: "503 Service Unavailable",
    retryCount: 2,
    onRetry: () => { retried += 1; },
  });
  assert.ok(collectTexts(errorTree).join(" ").includes("503 Service Unavailable"));
  findNodeById(errorTree, "ds-err-retry").__handlers.on_click({}, cx);
  assert.equal(retried, 1);

  // Stale preserves content AND shows stale banner + refresh (supports lazy factory functions too)
  let factoryCalls = 0;
  DataStateView("ds-loading-lazy", {
    status: "loading",
    content: () => { factoryCalls += 1; return makeNode("div"); },
  });
  assert.equal(factoryCalls, 0);

  const staleTree = DataStateView("ds-stale", {
    status: "stale",
    updatedAt: base,
    now: base + 120_000,
    error: "Timeout",
    content: () => {
      factoryCalls += 1;
      return makeNode("div", "ds-stale-content").child("Cached rows kept visible");
    },
    onRefresh: () => { refreshed += 1; },
  });
  assert.equal(factoryCalls, 1);
  const staleText = collectTexts(staleTree).join(" ");
  assert.ok(staleText.includes("Cached rows kept visible"));
  assert.ok(staleText.includes("Stale"));
  assert.equal(typeof staleTree.__children[staleTree.__children.length - 1], "object");
  findNodeById(staleTree, "ds-stale-refresh").__handlers.on_click({}, cx);
  assert.equal(refreshed, 1);

  // Deferred content must become native elements before reaching child().
  let contentCalls = 0;
  const deferredContent = () => {
    contentCalls += 1;
    return makeNode("div", "deferred-content").child("Deferred rows rendered");
  };
  for (const status of ["ready", "stale"]) {
    const before = contentCalls;
    const tree = DataStateView(`ds-deferred-${status}`, {
      status, updatedAt: base, now: base, content: deferredContent,
    });
    assert.equal(contentCalls, before + 1, `${status} should evaluate its content factory once`);
    assert.ok(findNodeById(tree, "deferred-content"));
    assert.ok(collectTexts(tree).includes("Deferred rows rendered"));
  }
  for (const status of ["loading", "warming-up", "empty", "error"]) {
    const before = contentCalls;
    DataStateView(`ds-deferred-${status}`, { status, content: deferredContent });
    assert.equal(contentCalls, before, `${status} should keep its content factory lazy`);
  }

  // Ready state resolves lazy content factory and keeps outer container when showReadyHeader is true
  const readyTree = DataStateView("ds-ready", {
    status: "ready",
    title: "Live metrics",
    showReadyHeader: true,
    updatedAt: base,
    now: base + 5_000,
    content: () => {
      factoryCalls += 1;
      return makeNode("div", "ds-ready-body").child("Ready payload rendered");
    },
  });
  assert.equal(factoryCalls, 2);
  assert.equal(readyTree.__id, "ds-ready");
  const readyText = collectTexts(readyTree).join(" ");
  assert.ok(readyText.includes("Live metrics"));
  assert.ok(readyText.includes("Ready payload rendered"));

  // NotificationInbox multi-instance separation & actions
  const inboxCtrl = createNotificationInbox({ id: "alerts-a", now: () => base });
  const item = inboxCtrl.push({ title: "Disk 90%", description: "Volume /data", level: "warning", source: "host" });
  const treeA = NotificationInbox("alerts-a", { controller: inboxCtrl, now: base + 10_000 });
  const idsA = collectIds(treeA);
  for (const id of idsA) assert.ok(id === "alerts-a" || id.startsWith("alerts-a-"), `Unprefixed ID: ${id}`);

  // Clicking mark-all-read updates controller
  findNodeById(treeA, "alerts-a-mark-all-read").__handlers.on_click({}, cx);
  assert.equal(inboxCtrl.unreadCount, 0);

  // Clicking dismiss removes item
  findNodeById(treeA, `alerts-a-dismiss-${item.id}`).__handlers.on_click({}, cx);
  assert.equal(inboxCtrl.count, 0);

  // NotificationInboxView responsive zoom-safe width handling
  mockEnv.zoom = 2;
  const view = new NotificationInboxView();
  view.init({ id: "alerts-view", controller: inboxCtrl });
  const root = view.render();
  root.__handlers.on_size_change({ width: 720 }, cx); // 720 / 2 = 360 logical px -> compact
  assert.equal(view.width, 360);
  view.close();
  mockEnv.zoom = 1;
});

// ============================================================================
// 8. DataTable model.js & composites.js upgrades
// ============================================================================
test("model.js: per-column filtering, grouping, aggregates, and RFC-4180 CSV / JSON export", () => {
  const columns = [
    { key: "name", label: "Service" },
    { key: "region", label: "Region", filterType: "enum" },
    { key: "status", label: "Status" },
    { key: "latency", label: "Latency (ms)", type: "number", aggregate: "avg" },
    { key: "errors", label: "Errors", type: "number", aggregate: "sum" },
  ];
  const rows = [
    { id: "s1", name: 'API, "Primary"', region: "eu", status: "ok", latency: 100, errors: 2 },
    { id: "s2", name: "Worker\nBatch", region: "eu", status: "error", latency: 300, errors: 8 },
    { id: "s3", name: "Auth", region: "us", status: "ok", latency: 50, errors: 0 },
    { id: "s4", name: "Search", region: "us", status: "error", latency: 150, errors: 5 },
  ];

  // Per-column filters: enum, range, array, custom predicate
  assert.equal(matchesColumnFilter(rows[0], columns[1], "eu"), true);
  assert.equal(matchesColumnFilter(rows[2], columns[1], "eu"), false);
  assert.deepEqual(
    filterSort(rows, columns, "", "all", { key: "latency", direction: "asc" }, "status", {
      region: "eu",
      latency: { min: 150, max: 400 },
    }).map(r => r.id),
    ["s2"]
  );
  assert.deepEqual(
    filterSort(rows, columns, "", "all", { key: "latency", direction: "asc" }, "status", {
      status: ["error"],
      errors: v => v >= 5,
    }).map(r => r.id),
    ["s4", "s2"]
  );

  // Aggregates: sum, avg, min, max, count, custom
  const agg = computeAggregates(rows, columns, {
    name: "count",
    latency: "avg",
    errors: "sum",
    minLat: (_vals, list) => Math.min(...list.map(r => r.latency)),
  });
  assert.equal(agg.name, 4);
  assert.equal(agg.latency, 150);
  assert.equal(agg.errors, 15);
  assert.equal(agg.minLat, 50);

  const minMax = computeAggregates(rows, columns, { latency: "min", errors: "max" });
  assert.equal(minMax.latency, 50);
  assert.equal(minMax.errors, 8);

  // Grouping with per-group aggregates & collapsed state
  const groups = groupRows(rows, "region", {
    columns,
    collapsedGroups: new Set(["us"]),
  });
  assert.equal(groups.length, 2);
  assert.equal(groups[0].key, "eu");
  assert.equal(groups[0].count, 2);
  assert.equal(groups[0].collapsed, false);
  assert.equal(groups[0].aggregates.latency, 200);
  assert.equal(groups[0].aggregates.errors, 10);
  assert.equal(groups[1].key, "us");
  assert.equal(groups[1].collapsed, true);

  // RFC-4180 CSV escaping & JSON export
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  assert.equal(escapeCsvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(escapeCsvCell(null), "");

  const csv = exportTableData(rows.slice(0, 2), columns, "csv");
  assert.ok(csv.includes("\r\n"));
  assert.ok(csv.includes('"API, ""Primary"""'));
  assert.ok(csv.includes('"Worker\nBatch"'));

  const json = exportTableData(rows.slice(0, 1), columns, "json");
  const parsed = JSON.parse(json);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].id, "s1");
  assert.equal(parsed[0].latency, 100);
});

test("DataTableController: column filters, grouping, aggregates, CSV/JSON export, LinkBus binding, compact width, and prefixed IDs", () => {
  const cx = makeCx();
  const bus = createLinkBus("tables-bus");
  const exported = [];
  const columns = [
    { key: "name", label: "Name", width: 120 },
    { key: "region", label: "Region", width: 90, filterType: "enum" },
    { key: "latency", label: "Latency", type: "number", width: 90, aggregate: "avg" },
    { key: "errors", label: "Errors", type: "number", width: 80, aggregate: "sum" },
  ];
  const rows = [
    { id: "r1", name: "Gateway", region: "eu", latency: 120, errors: 1 },
    { id: "r2", name: "Billing", region: "eu", latency: 280, errors: 3 },
    { id: "r3", name: "Search", region: "us", latency: 80, errors: 0 },
  ];

  const t1 = new DataTableController();
  t1.init({
    id: "tbl-primary",
    title: "Services",
    rows,
    columns,
    exportable: true,
    onExport: (payload, format, scope) => exported.push({ payload, format, scope }),
    linkBus: bus,
  }, cx);

  const t2 = new DataTableController();
  t2.init({
    id: "tbl-mirror",
    rows,
    columns,
    linkBus: bus,
  }, cx);

  // Per-column filter (default sort by name asc: Billing [r2], Gateway [r1])
  t1.setColumnFilter("region", "eu", cx);
  assert.deepEqual(t1.filtered().map(r => r.id), ["r2", "r1"]);
  assert.deepEqual(t1.computeAggregates("filtered"), { latency: 200, errors: 4 });

  // Export filtered / selected / all in CSV & JSON
  const csvFiltered = t1.exportData("csv", { scope: "filtered" });
  assert.ok(csvFiltered.includes("Gateway") && !csvFiltered.includes("Search"));
  const jsonAll = JSON.parse(t1.exportData("json", { scope: "all" }));
  assert.equal(jsonAll.length, 3);

  // LinkBus selection sync: selecting in t1 syncs t2 without infinite loops
  t1.toggleSelect("r1", true, cx);
  assert.deepEqual([...t2.selected], ["r1"]);
  const csvSelected = t1.exportData("csv", { scope: "selected" });
  assert.ok(csvSelected.includes("Gateway") && !csvSelected.includes("Billing"));

  // Grouping & toggleGroup
  t1.clearColumnFilters(cx);
  t1.setGroupBy("region", cx);
  assert.equal(t1.grouped().length, 2);
  t1.toggleGroup("us", cx);
  assert.equal(t1.grouped().find(g => g.key === "us").collapsed, true);

  // Render with column filters + grouping + aggregates + export buttons -> ALL IDs must be prefixed!
  t1.setColumnFilter("latency", { min: 50, max: 300 }, cx);
  const tree = t1.render(cx);
  const ids = collectIds(tree);
  for (const id of ids) {
    assert.ok(id === "tbl-primary" || id.startsWith("tbl-primary-"), `Unprefixed ID in DataTable: ${id}`);
  }
  assert.ok(ids.includes("tbl-primary-group-0"));
  assert.ok(ids.includes("tbl-primary-aggregates-row"));
  assert.ok(ids.includes("tbl-primary-export-csv"));
  assert.ok(ids.includes("tbl-primary-export-json"));
  assert.ok(ids.includes("tbl-primary-colfilter-latency"));

  // Trigger export button
  findNodeById(tree, "tbl-primary-export-json").__handlers.on_click({}, cx);
  assert.equal(exported.length, 1);
  assert.equal(exported[0].format, "json");
  assert.equal(exported[0].scope, "selected");

  // Responsive compact width measurement (zoom-safe)
  mockEnv.zoom = 1.5;
  tree.__handlers.on_size_change({ width: 540 }, cx); // 540 / 1.5 = 360 logical px
  assert.equal(t1.width, 360);
  mockEnv.zoom = 1;

  // Verify chevron icons in grouped headers use bundled iconPath
  const svgs = collectSvgs(tree);
  assert.ok(svgs.some(p => p.endsWith("/chevron-down.svg")));
  assert.ok(svgs.some(p => p.endsWith("/chevron-right.svg")));

  t1.close();
  t2.close();
  assert.ok(cx.handles.every(h => h.released));
});

// ============================================================================
// 9. Sandbox hygiene checks (zero timers, zero ../ imports, zero /Users/ paths)
// ============================================================================
test("infra modules obey Herdr sandbox hygiene (zero timers, zero ../ imports, zero hardcoded user paths)", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const files = [
    path.join(here, "../ui/data-model.js"),
    path.join(here, "../ui/data.js"),
    path.join(here, "../ui/model.js"),
    path.join(here, "../ui/composites.js"),
  ];
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    assert.ok(!/\bsetTimeout\b|\bsetInterval\b/.test(src), `JS timer found in ${path.basename(file)}`);
    assert.ok(!/from\s+["']\.\.\//.test(src), `Cross-mod ../ import found in ${path.basename(file)}`);
    assert.ok(!src.includes("/Users/"), `Hardcoded /Users/ path found in ${path.basename(file)}`);
  }
});
