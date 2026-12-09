import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";
import { configureUI, uiConfig, iconPath } from "../ui/config.js";
import { UI_STATE_PREFIX, plainState, nextSnapshot } from "../ui/ui-state-model.js";

// Stub Herdr + GPUI runtime modules so `lifecycle.js` and `core.js` can be tested directly in Node.
const sharedStore = new Map();
let isChecking = false;
const mockTheme = {
  background: "#111111",
  surface: "#181818",
  canvas: "#141414",
  chrome: "#1a1a1a",
  popover: "#1e1e1e",
  raised: "#242424",
  hover: "#2c2c2c",
  selected: "#2b3a4a",
  border: "#333333",
  input: "#3c3c3c",
  foreground: "#f0f0f0",
  muted: "#a0a0a0",
  dim: "#707070",
  accent: "#3b82f6",
  accent_foreground: "#ffffff",
  solid: "#f0f0f0",
  solid_foreground: "#111111",
  working: "#3b82f6",
  blocked: "#ef4444",
  done: "#22c55e",
  idle: "#888888",
  ansi1: "#ef4444",
  ansi2: "#22c55e",
  ansi3: "#eab308",
  ansi4: "#3b82f6",
  ansi5: "#a855f7",
  ansi6: "#06b6d4",
};

const referencedSvgs = [];

function makeElement(kind, arg = null) {
  const el = {
    _kind: kind,
    _arg: arg,
    _children: [],
    _handlers: {},
    _props: {},
  };
  const proxy = new Proxy(el, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "when") {
        return (cond, branch) => {
          if (cond) {
            const res = branch(proxy);
            if (!res || typeof res.child !== "function") {
              throw new Error(".when() branch must return the element");
            }
            return res;
          }
          return proxy;
        };
      }
      if (prop === "hover" || prop === "focus" || prop === "active") {
        return fn => {
          fn(makeElement(`${kind}:${String(prop)}`));
          return proxy;
        };
      }
      if (prop === "child") {
        return child => {
          target._children.push(child);
          return proxy;
        };
      }
      if (prop === "children") {
        return list => {
          for (const child of list) target._children.push(child);
          return proxy;
        };
      }
      if (prop === "on_click") {
        return fn => {
          target._handlers.click = fn;
          return proxy;
        };
      }
      return (...args) => {
        target._props[String(prop)] = args;
        return proxy;
      };
    },
  });
  return proxy;
}

globalThis.__HERDR_TEST_MOCK__ = {
  checking: () => isChecking,
  shared: key => sharedStore.get(key),
  setShared: (key, value) => {
    sharedStore.set(key, value);
    return null;
  },
  theme: () => mockTheme,
  div: () => makeElement("div"),
  svg: p => {
    referencedSvgs.push(p);
    return makeElement("svg", p);
  },
  h_flex: () => makeElement("h_flex"),
  v_flex: () => makeElement("v_flex"),
  component: name => ({ new: id => makeElement(name, id) }),
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "herdr" || specifier === "gpui-kit" || specifier === "gpui-base") {
      return { url: `herdr-mock:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "herdr-mock:herdr") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const checking = () => globalThis.__HERDR_TEST_MOCK__.checking();
          export const shared = key => globalThis.__HERDR_TEST_MOCK__.shared(key);
          export const setShared = (key, value) => globalThis.__HERDR_TEST_MOCK__.setShared(key, value);
          export const theme = () => globalThis.__HERDR_TEST_MOCK__.theme();
        `,
      };
    }
    if (url === "herdr-mock:gpui-kit") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const div = () => globalThis.__HERDR_TEST_MOCK__.div();
          export const svg = path => globalThis.__HERDR_TEST_MOCK__.svg(path);
        `,
      };
    }
    if (url === "herdr-mock:gpui-base") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export const h_flex = () => globalThis.__HERDR_TEST_MOCK__.h_flex();
          export const v_flex = () => globalThis.__HERDR_TEST_MOCK__.v_flex();
          export const Button = globalThis.__HERDR_TEST_MOCK__.component("Button");
          export const Progress = globalThis.__HERDR_TEST_MOCK__.component("Progress");
          export const ProgressTrack = globalThis.__HERDR_TEST_MOCK__.component("ProgressTrack");
          export const ProgressIndicator = globalThis.__HERDR_TEST_MOCK__.component("ProgressIndicator");
        `,
      };
    }
    return nextLoad(url, context);
  },
});

const { UIHost, scopeUI } = await import("../ui/lifecycle.js");
const core = await import("../ui/core.js");

function resetState() {
  configureUI({ iconPrefix: "mods/herdr-ui/ui/icons", modName: "herdr-ui" });
  sharedStore.clear();
  isChecking = false;
}

test("config.js returns defaults, allows overrides, and resolves iconPath", () => {
  resetState();
  assert.deepEqual(uiConfig(), {
    iconPrefix: "mods/herdr-ui/ui/icons",
    modName: "herdr-ui",
  });
  assert.equal(iconPath("check"), "mods/herdr-ui/ui/icons/check.svg");
  assert.equal(iconPath("chevron-down"), "mods/herdr-ui/ui/icons/chevron-down.svg");
  assert.equal(iconPath("spinner.svg"), "mods/herdr-ui/ui/icons/spinner.svg");

  // Returning a copy prevents external mutation of internal config.
  const copy = uiConfig();
  copy.modName = "mutated";
  assert.equal(uiConfig().modName, "herdr-ui");

  configureUI({ iconPrefix: "mods/my-panel/ui/icons/", modName: "my-panel" });
  assert.deepEqual(uiConfig(), {
    iconPrefix: "mods/my-panel/ui/icons",
    modName: "my-panel",
  });
  assert.equal(iconPath("layers"), "mods/my-panel/ui/icons/layers.svg");
  assert.equal(iconPath("mods/other/custom.svg"), "mods/other/custom.svg");
  resetState();
});

test("ui-state-model.js creates deterministic snapshots, skips no-ops, and bounds history", () => {
  assert.equal(UI_STATE_PREFIX, "workbench.ui.");

  const first = nextSnapshot(
    null,
    "herdr-ui.demo",
    { selected: new Set(["a"]), sort: { key: "name", dir: "asc" } },
    100,
  );
  assert.equal(first.revision, 1);
  assert.deepEqual(first.state, { selected: ["a"], sort: { dir: "asc", key: "name" } });

  // Key order differences produce identical state -> no-op null.
  assert.equal(
    nextSnapshot(
      first,
      "herdr-ui.demo",
      { sort: { dir: "asc", key: "name" }, selected: ["a"] },
      200,
    ),
    null,
  );

  // Changed fields bump revision and record changed paths.
  const second = nextSnapshot(
    first,
    "herdr-ui.demo",
    { selected: ["b"], sort: { key: "name", dir: "desc" } },
    300,
  );
  assert.equal(second.revision, 2);
  assert.deepEqual(second.changes.at(-1).changed_paths, ["selected", "sort.dir"]);

  // Non-finite numbers, undefined, functions, and Dates serialize safely.
  assert.deepEqual(
    plainState({
      missing: undefined,
      fn: () => {},
      nan: NaN,
      inf: Infinity,
      at: new Date(0),
      map: new Map([["k", 1]]),
    }),
    { at: "1970-01-01T00:00:00.000Z", inf: null, map: { k: 1 }, nan: null },
  );

  // Change history is bounded to 24 entries.
  let snap = null;
  for (let i = 0; i < 35; i++) snap = nextSnapshot(snap, "demo", { step: i }, i);
  assert.equal(snap.changes.length, 24);
  assert.equal(snap.changes[0].revision, 12);
});

test("UIHost tracks handles, initializes controllers with use(), and disposes in reverse order", () => {
  const order = [];
  const host = new UIHost();

  const handleA = host.track({
    release() {
      order.push("release:A");
    },
  });
  assert.equal(typeof handleA.release, "function");

  const initCalls = [];
  const controllerB = host.use(
    {
      init(props, cx) {
        initCalls.push({ props, cx });
      },
      close() {
        order.push("close:B");
      },
      release() {
        order.push("should-not-call-release-when-close-exists");
      },
    },
    { id: "ctrl-b" },
    { token: "cx-1" },
  );
  assert.equal(initCalls.length, 1);
  assert.deepEqual(initCalls[0], { props: { id: "ctrl-b" }, cx: { token: "cx-1" } });

  // Tracking the same item twice does not double-dispose it.
  host.track(controllerB);

  // A throwing disposer must not prevent earlier items from being disposed.
  host.track({
    release() {
      order.push("release:C-throws");
      throw new Error("already released");
    },
  });

  // Null/undefined tracking is safely ignored.
  assert.equal(host.track(null), null);
  assert.equal(host.use(undefined, {}, {}), undefined);

  host.dispose();
  assert.deepEqual(order, ["release:C-throws", "close:B", "release:A"]);

  // Second dispose is a safe no-op because the internal list was cleared.
  host.dispose();
  assert.deepEqual(order, ["release:C-throws", "close:B", "release:A"]);
});

test("scopeUI respects checking(), opt-in expose flag, modName prefix, and custom scope", () => {
  resetState();

  // Disabled when expose is omitted or false.
  assert.equal(scopeUI("table", { count: 1 }), null);
  assert.equal(scopeUI("table", { count: 1 }, { expose: false }), null);
  assert.equal(sharedStore.size, 0);

  // Disabled while herdr-app check is running.
  isChecking = true;
  assert.equal(scopeUI("table", { count: 1 }, { expose: true }), null);
  assert.equal(sharedStore.size, 0);
  isChecking = false;

  // Uses `<modName>.<scope>` by default.
  configureUI({ modName: "ops-board" });
  const snap = scopeUI("table", { count: 3, mounted: true }, { expose: true });
  assert.equal(snap.scope, "ops-board.table");
  assert.equal(sharedStore.has("workbench.ui.ops-board.table"), true);
  assert.deepEqual(sharedStore.get("workbench.ui.ops-board.table").state, {
    count: 3,
    mounted: true,
  });

  // Custom scope override replaces default `<modName>.<scope>`.
  const custom = scopeUI("showcase", { tab: "primitives" }, { expose: true, scope: "herdr_ui" });
  assert.equal(custom.scope, "herdr_ui");
  assert.equal(sharedStore.has("workbench.ui.herdr_ui"), true);

  // Unmounting merges with previous state.
  scopeUI("table", { mounted: false }, { expose: true });
  assert.deepEqual(sharedStore.get("workbench.ui.ops-board.table").state, {
    count: 3,
    mounted: false,
  });

  resetState();
});

test("core.js exposes all required primitives, renders chainable elements, and uses only bundled SVG icons", () => {
  resetState();
  referencedSvgs.length = 0;

  const expectedExports = [
    "text",
    "Icon",
    "Button",
    "IconButton",
    "Badge",
    "Tag",
    "StatusPill",
    "Card",
    "Section",
    "Divider",
    "Alert",
    "EmptyState",
    "Spinner",
    "Skeleton",
    "ProgressBar",
    "StatCard",
    "KeyValue",
    "CodeBlock",
    "CopyButton",
    "Kbd",
    "Breadcrumb",
    "Steps",
  ];
  for (const name of expectedExports) {
    assert.equal(typeof core[name], "function", `missing export ${name}`);
  }
  assert.equal(core.Tag, core.Badge);
  assert.equal(core.StatusPill, core.Badge);

  const elements = [
    core.text("hello"),
    core.Icon("check", 14, "#22c55e"),
    ...["primary", "secondary", "outline", "ghost", "danger"].map(variant =>
      core.Button(`btn-${variant}`, { label: variant, variant, icon: "plus", iconRight: "right" }),
    ),
    ...["sm", "md", "lg"].map(size =>
      core.Button(`btn-${size}`, { label: size, size, loading: size === "sm", disabled: size === "lg", selected: size === "md", tooltip: "Tip" }),
    ),
    core.IconButton("ib-1", { icon: "settings", label: "Settings", variant: "ghost", size: "md" }),
    ...["neutral", "info", "success", "warning", "error", "working", "blocked", "done"].map(variant =>
      core.Badge(variant, { variant, dot: variant !== "working", spinning: variant === "working", onRemove: () => {} }),
    ),
    core.Card("card-1", { title: "Title", subtitle: "Sub", extra: core.Badge("Live"), footer: core.text("Foot"), variant: "elevated" }),
    core.Card("card-2", { title: "Unpadded", padded: false, variant: "surface" }),
    core.Section("sec-1", { title: "Section", subtitle: "Details", extra: core.Badge("3") }),
    core.Divider(),
    core.Divider({ vertical: true }),
    core.Divider({ label: "OR" }),
    ...["info", "success", "warning", "error"].map(variant =>
      core.Alert(`alert-${variant}`, { variant, title: variant, description: "Details", action: core.Button(`act-${variant}`, { label: "Fix" }), onDismiss: () => {} }),
    ),
    core.EmptyState("empty-1", { title: "Empty", description: "No items", action: core.Button("new", { label: "Create" }), secondaryAction: core.Button("docs", { label: "Docs" }) }),
    core.Spinner({ size: 16 }),
    core.Skeleton({ width: 120, height: 12 }),
    core.Skeleton(),
    core.ProgressBar("prog-1", { value: 65, max: 100, label: "Uploading", showPercent: true, variant: "success" }),
    core.StatCard("stat-1", { title: "Latency", value: "42ms", comparison: "-8%", description: "p95", tone: "success", badge: "Healthy", chart: core.Skeleton({ height: 32 }), stats: [{ label: "Min", value: "12ms" }, { label: "Max", value: "98ms" }] }),
    core.KeyValue([{ label: "Region", value: "us-east-1", mono: true }, { label: "Status", value: core.Badge("Healthy", { variant: "success" }) }], { compact: true }),
    core.CodeBlock("code-1", { code: "herdr-ui init demo\nherdr-ui add demo forms", language: "bash", copyable: true }),
    core.Kbd("⌘K"),
    core.Kbd(["Ctrl", "Shift", "P"]),
    core.Breadcrumb("bc-1", [{ label: "Mods", onClick: () => {} }, { label: "herdr-ui", icon: "layers", onClick: () => {} }, { label: "Core" }]),
    core.Steps("steps-1", [{ title: "Init", description: "Stamp config" }, { title: "Add" }, { title: "Ship" }], { current: 1 }),
  ];

  for (const el of elements) {
    assert.equal(typeof el.child, "function", "every primitive must return a chainable GPUI element");
  }

  // Verify every SVG path referenced by core.js exists inside `ui/icons/`.
  const iconsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../ui/icons");
  const bundled = new Set(fs.readdirSync(iconsDir).filter(f => f.endsWith(".svg")));
  assert.ok(bundled.has("chevron-down.svg"), "chevron-down.svg must be bundled");
  assert.ok(bundled.has("chevron-right.svg"), "chevron-right.svg must be bundled");
  assert.ok(bundled.has("spinner.svg"), "spinner.svg must be bundled");
  assert.ok(referencedSvgs.length > 0);
  for (const svgRef of referencedSvgs) {
    const file = path.basename(svgRef);
    assert.ok(bundled.has(file), `referenced icon ${svgRef} is missing from ui/icons/`);
  }
});

test("CopyButton writes to clipboard and resets using native cx.sleep without setTimeout", async () => {
  let written = "";
  let notifies = 0;
  let spawnedTask = null;
  let copiedCallbackArg = null;
  const cx = {
    write_to_clipboard(str) {
      written = str;
    },
    notify() {
      notifies++;
    },
    spawn(fn) {
      spawnedTask = fn({
        async sleep() {},
        notify() {
          notifies++;
        },
      });
    },
  };

  const btn = core.CopyButton("copy-test", {
    text: "herdr-ui init my-mod",
    onCopied: val => {
      copiedCallbackArg = val;
    },
  });
  btn._handlers.click({}, cx);
  assert.equal(written, "herdr-ui init my-mod");
  assert.equal(copiedCallbackArg, "herdr-ui init my-mod");
  assert.equal(notifies, 1);

  await spawnedTask;
  assert.equal(notifies, 2);
});
