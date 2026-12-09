import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";

// ---- 1. Pure-JS model imports MUST load directly in Node with ZERO GPUI/Herdr mocks ----
import {
  DEFAULT_SPLIT_BREAKPOINT,
  DETAIL_FIELD_TYPES,
  MasterDetailModel,
  filterSortMasterRecords,
  getFieldValue,
  normalizeDetailFields,
  normalizeKey,
  projectDetail,
  resolveLayoutMode,
  resolveSplitLayout,
} from "../ui/master-detail-model.js";

import {
  COMPACT_MATRIX_BREAKPOINT,
  COMPARISON_CELL_TYPES,
  ComparisonMatrixModel,
  cellKey,
  computeTotals,
  detectDisagreements,
  inferCellType,
  normalizeCells,
  resolveMatrixLayoutMode,
  resolveRecommendation,
} from "../ui/comparison-matrix-model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.resolve(__dirname, "../ui");
const ICONS_DIR = path.join(UI_DIR, "icons");

// ============================================================================
// MasterDetail Pure-JS Model Tests
// ============================================================================

test("MasterDetail: resolveLayoutMode switches at breakpoint (640px default)", () => {
  assert.equal(DEFAULT_SPLIT_BREAKPOINT, 640);
  assert.equal(resolveLayoutMode(340), "stacked");
  assert.equal(resolveLayoutMode(420), "stacked");
  assert.equal(resolveLayoutMode(640), "stacked");
  assert.equal(resolveLayoutMode(641), "split");
  assert.equal(resolveLayoutMode(900), "split");
  assert.equal(resolveLayoutMode(NaN), "stacked");
  assert.equal(resolveLayoutMode(500, 480), "split");
  assert.equal(resolveLayoutMode(480, 480), "stacked");
});

test("MasterDetail: resolveSplitLayout clamps ratio and respects min pane widths", () => {
  const wide = resolveSplitLayout(800, 0.5);
  assert.equal(wide.mode, "split");
  assert.equal(wide.ratio, 0.5);
  assert.equal(wide.masterWidth + wide.detailWidth, 800 - 12);

  const clampedLow = resolveSplitLayout(800, 0.05);
  assert.equal(clampedLow.ratio, 0.25);

  const clampedHigh = resolveSplitLayout(800, 0.95);
  assert.equal(clampedHigh.ratio, 0.75);

  const narrow = resolveSplitLayout(380, 0.45);
  assert.equal(narrow.mode, "stacked");
  assert.equal(narrow.masterWidth, 380);
  assert.equal(narrow.detailWidth, 380);
});

test("MasterDetail: projectDetail handles all 7 typed fields, dotted keys, and safe lookups", () => {
  assert.deepEqual(DETAIL_FIELD_TYPES, ["text", "badge", "code", "kv", "metric", "list", "link"]);

  const record = {
    id: "svc-gateway",
    name: "Edge Gateway",
    region: "eu-central-1",
    status: "healthy",
    version: "v2.4.1",
    latency_ms: 42,
    latency_delta: "-23%",
    config: { poolSize: 64, tls: "1.3" },
    snippet: "export const pool = 64;",
    checks: [
      { label: "TLS handshake", status: "passed" },
      { label: "Health probe", detail: "/healthz 200 OK", badge: "OK", tone: "success" },
    ],
    runbook: { label: "Gateway Runbook", href: "docs/runbooks/gateway.md" },
    emptyField: "",
  };

  const fields = normalizeDetailFields([
    { key: "version", label: "Version", type: "text", mono: true },
    { key: "status", label: "Health", type: "badge" },
    { key: "snippet", label: "Snippet", type: "code", language: "js" },
    { key: "config", label: "Config", type: "kv" },
    {
      key: "latency_ms",
      label: "P95 Latency",
      type: "metric",
      unit: " ms",
      comparison_key: "latency_delta",
      tone: "success",
    },
    { key: "checks", label: "Checks", type: "list" },
    { key: "runbook", label: "Runbook", type: "link" },
    { key: "emptyField", label: "Hidden", type: "text", hideEmpty: true },
  ]);

  const projected = projectDetail(record, {
    title_field: "name",
    subtitle_field: "region",
    status_field: "status",
    fields,
  });

  assert.equal(projected.id, "svc-gateway");
  assert.equal(projected.title, "Edge Gateway");
  assert.equal(projected.subtitle, "eu-central-1");
  assert.equal(projected.status, "healthy");
  assert.equal(projected.statusTone, "success");
  assert.equal(projected.fields.length, 7);

  assert.equal(projected.fields[0].type, "text");
  assert.equal(projected.fields[0].value, "v2.4.1");
  assert.equal(projected.fields[0].mono, true);

  assert.equal(projected.fields[1].type, "badge");
  assert.equal(projected.fields[1].variant, "success");

  assert.equal(projected.fields[2].type, "code");
  assert.equal(projected.fields[2].language, "js");
  assert.match(projected.fields[2].code, /pool = 64/);

  assert.equal(projected.fields[3].type, "kv");
  assert.equal(projected.fields[3].entries.length, 2);

  assert.equal(projected.fields[4].type, "metric");
  assert.equal(projected.fields[4].displayValue, "42 ms");
  assert.equal(projected.fields[4].comparison, "-23%");

  assert.equal(projected.fields[5].type, "list");
  assert.equal(projected.fields[5].items.length, 2);
  assert.equal(projected.fields[5].items[0].badge, "passed");

  assert.equal(projected.fields[6].type, "link");
  assert.equal(projected.fields[6].label, "Runbook");
  assert.equal(projected.fields[6].linkLabel, "Gateway Runbook");
  assert.equal(projected.fields[6].href, "docs/runbooks/gateway.md");

  // Prototype-pollution safety
  assert.equal(getFieldValue(record, "config.poolSize"), 64);
  assert.equal(getFieldValue(record, "__proto__.polluted"), undefined);
  assert.equal(getFieldValue(record, "constructor.name"), undefined);
});

test("MasterDetail: query filter, status filter, and deterministic sorting", () => {
  const records = [
    { id: "r1", title: "Billing Worker", subtitle: "us-east", status: "healthy", latency: 68 },
    { id: "r2", title: "Search Indexer", subtitle: "eu-central", status: "degraded", latency: 142 },
    { id: "r3", title: "Edge Gateway", subtitle: "eu-central", status: "healthy", latency: 42 },
  ];

  const byRegion = filterSortMasterRecords(records, { query: "eu-central" });
  assert.deepEqual(byRegion.map(r => r.id), ["r2", "r3"]);

  const byStatus = filterSortMasterRecords(records, { statusFilter: "degraded" });
  assert.deepEqual(byStatus.map(r => r.id), ["r2"]);

  const sortedNumAsc = filterSortMasterRecords(records, {
    sort: { key: "latency", direction: "asc" },
  });
  assert.deepEqual(sortedNumAsc.map(r => r.id), ["r3", "r1", "r2"]);

  const sortedNumDesc = filterSortMasterRecords(records, {
    sort: { key: "latency", direction: "desc" },
  });
  assert.deepEqual(sortedNumDesc.map(r => r.id), ["r2", "r1", "r3"]);
});

test("MasterDetail: keyboard navigation in stacked drill-in vs split mode", () => {
  const records = [
    { id: "a", title: "Alpha", status: "healthy" },
    { id: "b", title: "Beta", status: "degraded" },
    { id: "c", title: "Gamma", status: "failed" },
  ];

  // Stacked mode (420px <= 640px)
  const stacked = new MasterDetailModel({ id: "md-stacked", records, width: 420 });
  assert.equal(stacked.getLayoutMode(), "stacked");
  assert.equal(stacked.activePane, "master");

  // ArrowDown selects next item without opening detail pane in stacked mode
  const r1 = stacked.handleKey("ArrowDown");
  assert.equal(r1.handled, true);
  assert.equal(r1.selectedId, "b");
  assert.equal(r1.activePane, "master");

  // GPUI lowercase "down" also works
  const r2 = stacked.handleKey({ key: "down" });
  assert.equal(r2.selectedId, "c");
  assert.equal(r2.activePane, "master");

  // ArrowUp moves back to b
  assert.equal(stacked.handleKey("ArrowUp").selectedId, "b");

  // Enter drills into detail pane
  const enterRes = stacked.handleKey("Enter");
  assert.equal(enterRes.handled, true);
  assert.equal(enterRes.activePane, "detail");
  assert.equal(stacked.activePane, "detail");

  // Escape returns to master pane
  const escRes = stacked.handleKey("Escape");
  assert.equal(escRes.handled, true);
  assert.equal(escRes.activePane, "master");
  assert.equal(stacked.activePane, "master");

  // Escape on master is not handled
  assert.equal(stacked.handleKey("escape").handled, false);

  // Split mode (>640px) auto-selects first item and stays split
  const split = new MasterDetailModel({ id: "md-split", records, width: 780 });
  assert.equal(split.getLayoutMode(), "split");
  assert.equal(split.selectedId, "a");
  split.handleKey("End");
  assert.equal(split.selectedId, "c");
  split.handleKey("Home");
  assert.equal(split.selectedId, "a");
  assert.equal(split.handleKey("Escape").handled, false);

  // normalizeKey covers DOM + GPUI variants
  assert.equal(normalizeKey("ArrowDown"), "down");
  assert.equal(normalizeKey(" "), "space");
  assert.equal(normalizeKey({ key: "Return" }), "enter");
});

test("MasterDetail: LinkBus bidirectional sync with cycle prevention and snapshot()", () => {
  const listeners = new Set();
  const published = [];
  const bus = {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    publish(event) {
      published.push(event);
      for (const fn of listeners) fn(event);
    },
  };

  const records = [
    { id: "n1", title: "Node 1" },
    { id: "n2", title: "Node 2" },
  ];

  const mdA = new MasterDetailModel({ id: "md-a", records, width: 760, linkBus: bus });
  const mdB = new MasterDetailModel({ id: "md-b", records, width: 760, linkBus: bus });

  // Selecting in mdA publishes once and updates mdB without ping-ponging back
  mdA.select("n2");
  assert.equal(mdB.selectedId, "n2");
  assert.equal(published.length, 1);
  assert.equal(published[0].source, "md-a");
  assert.equal(published[0].recordId, "n2");

  // External clear clears both without looping
  bus.publish({ source: "external-table", action: "clear", channel: "selection" });
  assert.equal(mdA.selectedId, null);
  assert.equal(mdB.selectedId, null);

  // Snapshot is plain JSON-safe and multi-instance distinct
  const snapA = mdA.snapshot();
  assert.equal(snapA.id, "md-a");
  assert.equal(snapA.layout_mode, "split");
  assert.equal(snapA.total_count, 2);
  assert.equal(snapA.selected_id, null);

  // Dispose unsubscribes cleanly
  mdA.dispose();
  mdB.dispose();
  assert.equal(listeners.size, 0);
});

// ============================================================================
// ComparisonMatrix Pure-JS Model Tests
// ============================================================================

const SAMPLE_OPTIONS = [
  { id: "native", label: "Native GPUI", subtitle: "Direct Rust/GPUI" },
  { id: "webview", label: "Webview Bundle", subtitle: "HTML/CSS bridge" },
  { id: "cli", label: "Terminal TUI", subtitle: "ANSI text only" },
];

const SAMPLE_CRITERIA = [
  { id: "perf", label: "Render Latency", weight: 3, maxScore: 100 },
  { id: "sandbox", label: "Sandbox Safety", weight: 2, maxScore: 100 },
  { id: "offline", label: "Offline Support", weight: 1, maxScore: 100 },
  { id: "dx", label: "Authoring Ergonomics", weight: 2, maxScore: 100 },
];

const SAMPLE_CELLS = [
  {
    option_id: "native",
    criterion_id: "perf",
    type: "score",
    score: 95,
    evidence: "Zero IPC bridge; 60fps direct path painting.",
  },
  {
    option_id: "webview",
    criterion_id: "perf",
    type: "score",
    score: 58,
    evidence: "JSON serialization overhead per frame.",
  },
  {
    option_id: "cli",
    criterion_id: "perf",
    type: "score",
    score: 88,
    evidence: "Fast text redraws, limited graphics.",
  },
  {
    option_id: "native",
    criterion_id: "sandbox",
    type: "verdict",
    verdict: "Pass",
    score: 96,
    tone: "success",
  },
  {
    option_id: "webview",
    criterion_id: "sandbox",
    type: "verdict",
    verdict: "Fail",
    score: 35,
    tone: "error",
  },
  {
    option_id: "cli",
    criterion_id: "sandbox",
    type: "verdict",
    verdict: "Pass",
    score: 92,
    tone: "success",
  },
  {
    option_id: "native",
    criterion_id: "offline",
    type: "bool",
    value: true,
  },
  {
    option_id: "webview",
    criterion_id: "offline",
    type: "bool",
    value: true,
  },
  {
    option_id: "cli",
    criterion_id: "offline",
    type: "bool",
    value: true,
  },
  {
    option_id: "native",
    criterion_id: "dx",
    type: "badge",
    value: "Strong",
    score: 84,
    tone: "info",
    evaluators: [
      { evaluator: "Architect", score: 92, verdict: "Approve" },
      { evaluator: "Frontend", score: 65, verdict: "Mixed" },
    ],
    evidence: "Declarative JS builders; smaller ecosystem than DOM.",
  },
  {
    option_id: "webview",
    criterion_id: "dx",
    type: "badge",
    value: "Familiar",
    score: 82,
    tone: "info",
  },
  {
    option_id: "cli",
    criterion_id: "dx",
    type: "badge",
    value: "Basic",
    score: 76,
    tone: "neutral",
  },
];

test("ComparisonMatrix: layout mode switches to compact fallback at 340-440px", () => {
  assert.equal(COMPACT_MATRIX_BREAKPOINT, 440);
  assert.equal(resolveMatrixLayoutMode(340), "compact");
  assert.equal(resolveMatrixLayoutMode(420), "compact");
  assert.equal(resolveMatrixLayoutMode(440), "compact");
  assert.equal(resolveMatrixLayoutMode(441), "grid");
  assert.equal(resolveMatrixLayoutMode(820), "grid");
});

test("ComparisonMatrix: normalizeCells supports both SCHEMA.md array and nested map formats", () => {
  assert.deepEqual(COMPARISON_CELL_TYPES, ["score", "badge", "check", "bool", "text", "verdict"]);

  const fromArray = normalizeCells(SAMPLE_CELLS);
  assert.equal(fromArray.get(cellKey("perf", "native")).score, 95);
  assert.equal(fromArray.get(cellKey("offline", "native")).checked, true);
  assert.equal(fromArray.get(cellKey("offline", "native")).displayValue, "Yes");

  const fromNested = normalizeCells({
    perf: {
      native: { score: 95, evidence: "Fast" },
      webview: { value: "Moderate", type: "text" },
    },
  });
  assert.equal(fromNested.get(cellKey("perf", "native")).type, "score");
  assert.equal(fromNested.get(cellKey("perf", "webview")).type, "text");
  assert.equal(inferCellType({ checked: false }), "check");
});

test("ComparisonMatrix: computeTotals calculates weighted normalized (0-100) and raw scores accurately", () => {
  const norm = computeTotals(SAMPLE_OPTIONS, SAMPLE_CRITERIA, SAMPLE_CELLS, { mode: "normalized" });
  // native: (95*3 + 96*2 + 100*1 + 84*2) / (3+2+1+2) = (285 + 192 + 100 + 168) / 8 = 745 / 8 = 93.125 -> 93.1
  assert.equal(norm.byOption.native.normalizedScore, 93.1);
  assert.equal(norm.byOption.native.rank, 1);
  assert.equal(norm.leader.optionId, "native");

  // cli: (88*3 + 92*2 + 100*1 + 76*2) / 8 = (264 + 184 + 100 + 152) / 8 = 700 / 8 = 87.5
  assert.equal(norm.byOption.cli.normalizedScore, 87.5);
  assert.equal(norm.byOption.cli.rank, 2);

  // webview: (58*3 + 35*2 + 100*1 + 82*2) / 8 = (174 + 70 + 100 + 164) / 8 = 508 / 8 = 63.5
  assert.equal(norm.byOption.webview.normalizedScore, 63.5);
  assert.equal(norm.byOption.webview.rank, 3);

  const raw = computeTotals(SAMPLE_OPTIONS, SAMPLE_CRITERIA, SAMPLE_CELLS, { mode: "raw" });
  assert.equal(raw.byOption.native.rawScore, 745);
  assert.equal(raw.byOption.native.maxPossibleRaw, 800);
  assert.equal(raw.byOption.native.score, 745);
});

test("ComparisonMatrix: detectDisagreements flags score spread, polarity conflict, evaluator split, and explicit flags", () => {
  const result = detectDisagreements(SAMPLE_OPTIONS, SAMPLE_CRITERIA, SAMPLE_CELLS);

  // perf: 95 vs 58 => spread 37 >= 25 => score_spread
  assert.equal(result.byCriterion.perf.disagreed, true);
  assert.ok(result.byCriterion.perf.reasons.includes("score_spread"));
  assert.equal(result.byCriterion.perf.spread, 37);

  // sandbox: 96 vs 35 + Pass vs Fail => score_spread + polarity_conflict
  assert.equal(result.byCriterion.sandbox.disagreed, true);
  assert.ok(result.byCriterion.sandbox.reasons.includes("score_spread"));
  assert.ok(result.byCriterion.sandbox.reasons.includes("polarity_conflict"));

  // offline: all true (100, 100, 100) => aligned, NOT disagreed
  assert.equal(result.byCriterion.offline.disagreed, false);

  // dx: scores 84/82/76 (spread 8 < 25), BUT evaluators on native diverge (92 vs 65, Approve vs Mixed)
  assert.equal(result.byCriterion.dx.disagreed, true);
  assert.ok(result.byCriterion.dx.reasons.includes("evaluator_divergence"));
  assert.deepEqual(result.byCriterion.dx.cellDisagreements, ["native"]);

  assert.equal(result.count, 3);
  assert.deepEqual(result.disagreedCriterionIds, ["perf", "sandbox", "dx"]);

  // Explicit cell flag also triggers disagreement even when scores are identical
  const explicit = detectDisagreements(
    [{ id: "a", label: "A" }, { id: "b", label: "B" }],
    [{ id: "c1", label: "Cost" }],
    [
      { option_id: "a", criterion_id: "c1", score: 80, disagreed: true },
      { option_id: "b", criterion_id: "c1", score: 80 },
    ],
  );
  assert.equal(explicit.byCriterion.c1.disagreed, true);
  assert.ok(explicit.byCriterion.c1.reasons.includes("explicit"));
});

test("ComparisonMatrix: recommendation auto-derives leader or respects explicit recommendedId", () => {
  const totals = computeTotals(SAMPLE_OPTIONS, SAMPLE_CRITERIA, SAMPLE_CELLS);
  const autoRec = resolveRecommendation({ options: SAMPLE_OPTIONS, totals });
  assert.equal(autoRec.optionId, "native");
  assert.equal(autoRec.source, "auto");
  assert.equal(autoRec.normalizedScore, 93.1);
  assert.match(autoRec.rationale, /Highest weighted score/);

  const explicitRec = resolveRecommendation({
    options: SAMPLE_OPTIONS,
    totals,
    recommendedId: "cli",
    recommendedRationale: "Required for headless SSH workflows.",
  });
  assert.equal(explicitRec.optionId, "cli");
  assert.equal(explicitRec.source, "explicit");
  assert.equal(explicitRec.rationale, "Required for headless SSH workflows.");
});

test("ComparisonMatrix: model filter, evidence toggle, keyboard inspection, and snapshot()", () => {
  const model = new ComparisonMatrixModel({
    id: "council-1",
    options: SAMPLE_OPTIONS,
    criteria: SAMPLE_CRITERIA,
    cells: SAMPLE_CELLS,
    width: 720,
  });

  // Initial state
  assert.equal(model.getLayoutMode(), "grid");
  assert.equal(model.getVisibleCriteria().length, 4);

  // Filter by onlyDisagreements
  model.setOnlyDisagreements(true);
  assert.deepEqual(model.getVisibleCriteria().map(c => c.id), ["perf", "sandbox", "dx"]);

  // Toggle evidence on cell with evidence
  assert.equal(model.toggleEvidence("perf", "native"), true);
  assert.equal(model.isEvidenceExpanded("perf", "native"), true);
  assert.equal(model.toggleEvidence("perf", "native"), false);
  // Cell without evidence cannot expand
  assert.equal(model.toggleEvidence("sandbox", "native"), false);

  // Keyboard cell inspection
  const k1 = model.handleKey("ArrowDown");
  assert.equal(k1.handled, true);
  assert.equal(k1.focused.criterionId, "perf");
  assert.equal(k1.focused.optionId, "native");

  const kEnter = model.handleKey("Enter");
  assert.equal(kEnter.action, "toggle_evidence");
  assert.equal(kEnter.evidenceExpanded, true);

  // Escape collapses open evidence first, second Escape clears focus
  const kEsc1 = model.handleKey("Escape");
  assert.equal(kEsc1.action, "collapse_evidence");
  assert.equal(model.isEvidenceExpanded("perf", "native"), false);
  const kEsc2 = model.handleKey("escape");
  assert.equal(kEsc2.action, "clear_focus");
  assert.equal(model.getFocusedCell(), null);

  // ArrowRight switches option column and activeOptionId (for compact fallback)
  model.setWidth(360);
  assert.equal(model.getLayoutMode(), "compact");
  model.handleKey("ArrowRight");
  assert.equal(model.activeOptionId, "webview");

  // Snapshot is deterministic and JSON-serializable
  const snap = model.snapshot();
  assert.equal(snap.id, "council-1");
  assert.equal(snap.layout_mode, "compact");
  assert.equal(snap.only_disagreements, true);
  assert.equal(snap.disagreement_count, 3);
  assert.equal(snap.recommended_option_id, "native");
  assert.equal(snap.active_option_id, "webview");
  assert.equal(snap.totals.length, 3);
});

// ============================================================================
// Static Hygiene & GPUI Renderer Integration Tests (with Virtual Mocks)
// ============================================================================

test("Static hygiene: zero /Users/ paths, zero JS timers, and pure-JS models have zero GPUI imports", () => {
  const files = [
    "master-detail-model.js",
    "master-detail.js",
    "comparison-matrix-model.js",
    "comparison-matrix.js",
  ];
  for (const name of files) {
    const content = fs.readFileSync(path.join(UI_DIR, name), "utf8");
    assert.ok(!content.includes("/Users/"), `${name} must not contain /Users/ paths`);
    assert.ok(!/\bsetTimeout\s*\(|\bsetInterval\s*\(/.test(content), `${name} must not use JS timers`);
    assert.ok(!/from\s+["']\.\.\//.test(content), `${name} must not use cross-mod ../ imports`);
  }

  for (const modelName of ["master-detail-model.js", "comparison-matrix-model.js"]) {
    const content = fs.readFileSync(path.join(UI_DIR, modelName), "utf8");
    assert.ok(!/from\s+["'](gpui-kit|gpui-base|herdr)["']/.test(content), `${modelName} must have zero GPUI/Herdr imports`);
  }
});

test("GPUI renderers: MasterDetail and ComparisonMatrix render at 340px and 800px with valid icons, prefixed IDs, and opt-in scopeUI", async () => {
  const mockEnv = {
    checking: false,
    zoom: 1,
    sharedStore: new Map(),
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
  globalThis.__WIDGETS_B_MOCK__ = mockEnv;

  function makeNode(tag, initialId = null, extra = {}) {
    const node = { __tag: tag, __id: initialId, __children: [], __attrs: { ...extra }, __handlers: {} };
    const proxy = new Proxy(node, {
      get(target, prop) {
        if (prop in target) return target[prop];
        if (prop === "id") return v => { target.__id = v; return proxy; };
        if (prop === "child" || prop === "content" || prop === "trigger") {
          return c => { if (c != null) target.__children.push(c); return proxy; };
        }
        if (prop === "children") {
          return list => { if (Array.isArray(list)) for (const c of list) if (c != null) target.__children.push(c); return proxy; };
        }
        if (prop === "when") return (cond, fn) => (cond ? fn(proxy) : proxy);
        if (typeof prop === "string" && prop.startsWith("on_")) {
          return (...args) => { target.__handlers[prop] = args[args.length - 1]; return proxy; };
        }
        return (...args) => { target.__attrs[prop] = args.length <= 1 ? args[0] : args; return proxy; };
      },
    });
    return proxy;
  }

  function collectIds(node, out = []) {
    if (!node || typeof node !== "object") return out;
    if (node.__id != null) out.push(String(node.__id));
    if (Array.isArray(node.__children)) for (const c of node.__children) collectIds(c, out);
    return out;
  }

  function collectSvgs(node, out = []) {
    if (!node || typeof node !== "object") return out;
    if (node.__tag === "svg" && node.__attrs.path) out.push(node.__attrs.path);
    if (Array.isArray(node.__children)) for (const c of node.__children) collectSvgs(c, out);
    return out;
  }

  globalThis.__WIDGETS_B_NODE__ = makeNode;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (["gpui-kit", "gpui-base", "herdr"].includes(specifier)) {
        return { url: `virtual-wb:${specifier}`, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === "virtual-wb:gpui-kit") {
        return {
          format: "module",
          shortCircuit: true,
          source: `
            const mk = globalThis.__WIDGETS_B_NODE__;
            export class View {}
            export const div = () => mk("div");
            export const svg = p => mk("svg", null, { path: p });
          `,
        };
      }
      if (url === "virtual-wb:gpui-base") {
        return {
          format: "module",
          shortCircuit: true,
          source: `
            const mk = globalThis.__WIDGETS_B_NODE__;
            export const h_flex = () => mk("h_flex");
            export const v_flex = () => mk("v_flex");
            export const Button = { new: id => mk("Button", id) };
            export const Progress = { new: id => mk("Progress", id) };
            export const ProgressTrack = { new: () => mk("ProgressTrack") };
            export const ProgressIndicator = { new: () => mk("ProgressIndicator") };
            export const Input = { new: state => mk("Input", null, { state }) };
            export const InputState = {
              new: (opts = {}) => {
                let val = opts.value ?? "";
                const listeners = {};
                return {
                  value: () => val,
                  set_value: v => { val = String(v ?? ""); },
                  on: (evt, fn) => { listeners[evt] = fn; },
                  focus: () => {},
                  release: () => {},
                };
              },
            };
            export const ScrollHandle = { new: () => ({ scroll_to_item: () => {}, release: () => {} }) };
          `,
        };
      }
      if (url === "virtual-wb:herdr") {
        return {
          format: "module",
          shortCircuit: true,
          source: `
            const env = globalThis.__WIDGETS_B_MOCK__;
            export const theme = () => env.theme;
            export const settings = () => ({ zoom: env.zoom });
            export const checking = () => env.checking;
            export const shared = k => env.sharedStore.get(k);
            export const setShared = (k, v) => env.sharedStore.set(k, v);
          `,
        };
      }
      return nextLoad(url, context);
    },
  });

  const { MasterDetailController, MasterDetail } = await import("../ui/master-detail.js");
  const { ComparisonMatrixController, ComparisonMatrix } = await import("../ui/comparison-matrix.js");

  assert.equal(typeof MasterDetail, "function");
  assert.equal(typeof ComparisonMatrix, "function");

  const makeCx = () => ({
    notifyCount: 0,
    notify() { this.notifyCount++; },
    stop_propagation() {},
    focus_handle() { return { focus() {}, release() {} }; },
    write_to_clipboard() {},
  });

  // --- MasterDetail render check at 340px (stacked) and 800px (split) ---
  const cx1 = makeCx();
  const md = new MasterDetailController();
  md.init(
    {
      id: "md-inst-1",
      title: "Services",
      records: [
        {
          id: "s1",
          title: "Gateway",
          subtitle: "eu-central",
          status: "healthy",
          code: "listen(443)",
          meta: { region: "eu-central" },
          p95: 42,
          checks: ["TLS OK"],
          doc: { label: "Docs", href: "docs/gw.md" },
        },
      ],
      fields: [
        { key: "subtitle", label: "Region", type: "text" },
        { key: "status", label: "Status", type: "badge" },
        { key: "code", label: "Config", type: "code", language: "js" },
        { key: "meta", label: "Meta", type: "kv" },
        { key: "p95", label: "P95", type: "metric", unit: " ms" },
        { key: "checks", label: "Checks", type: "list" },
        { key: "doc", label: "Docs", type: "link" },
      ],
      width: 340,
      expose: true,
    },
    cx1,
  );

  const treeStacked = md.render(cx1);
  assert.ok(collectIds(treeStacked).includes("md-inst-1-stacked"));
  md.select("s1", cx1);
  const treeStackedDetail = md.render(cx1);
  assert.ok(collectIds(treeStackedDetail).includes("md-inst-1-back"));

  md.setWidth(800, cx1);
  const treeSplit = md.render(cx1);
  const splitIds = collectIds(treeSplit);
  assert.ok(splitIds.includes("md-inst-1-split"));
  for (const id of splitIds) {
    assert.ok(id.startsWith("md-inst-1"), `MasterDetail ID "${id}" must be prefixed with controller id`);
  }
  for (const svgPath of collectSvgs(treeSplit)) {
    const file = path.basename(svgPath);
    assert.ok(fs.existsSync(path.join(ICONS_DIR, file)), `Icon ${file} must exist in ui/icons/`);
  }

  assert.equal(mockEnv.sharedStore.get("workbench.ui.herdr-ui.master_detail.md-inst-1")?.state?.mounted, true);
  md.close();
  assert.equal(mockEnv.sharedStore.get("workbench.ui.herdr-ui.master_detail.md-inst-1")?.state?.mounted, false);

  // --- ComparisonMatrix render check at 340px (compact) and 800px (grid) ---
  const cx2 = makeCx();
  const cm = new ComparisonMatrixController();
  cm.init(
    {
      id: "cm-inst-1",
      title: "Architecture Comparison",
      options: SAMPLE_OPTIONS,
      criteria: SAMPLE_CRITERIA,
      cells: SAMPLE_CELLS,
      width: 360,
      expose: true,
    },
    cx2,
  );

  cm.toggleEvidence("perf", "native", cx2);
  const treeCompact = cm.render(cx2);
  assert.ok(collectIds(treeCompact).includes("cm-inst-1-compact"));
  assert.ok(collectIds(treeCompact).includes("cm-inst-1-recommendation"));

  cm.setWidth(820, cx2);
  const treeGrid = cm.render(cx2);
  const gridIds = collectIds(treeGrid);
  assert.ok(gridIds.includes("cm-inst-1-grid-head"));
  assert.ok(gridIds.includes("cm-inst-1-evidence-perf-native"));
  for (const id of gridIds) {
    assert.ok(id.startsWith("cm-inst-1"), `ComparisonMatrix ID "${id}" must be prefixed with controller id`);
  }
  for (const svgPath of collectSvgs(treeGrid)) {
    const file = path.basename(svgPath);
    assert.ok(fs.existsSync(path.join(ICONS_DIR, file)), `Icon ${file} must exist in ui/icons/`);
  }

  assert.equal(mockEnv.sharedStore.get("workbench.ui.herdr-ui.comparison.cm-inst-1")?.state?.mounted, true);
  cm.close();
  assert.equal(mockEnv.sharedStore.get("workbench.ui.herdr-ui.comparison.cm-inst-1")?.state?.mounted, false);
});
