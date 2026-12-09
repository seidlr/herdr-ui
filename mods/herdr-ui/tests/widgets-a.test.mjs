import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  TreeGridModel,
  buildNodeIndex,
  collectExpandableIds,
  collectInitialExpanded,
  countTreeNodes,
  filterTree,
  flattenTree,
  formatTreeDuration,
  getCellValue,
  handleTreeKey,
  resolveTreeColumns,
  sortTree,
} from "../ui/tree-grid-model.js";

import {
  TIMELINE_STATUSES,
  TimelineGanttModel,
  computeBarGeometry,
  computeMilestoneGeometry,
  computeTimeBounds,
  computeTimeTicks,
  formatTimelineDuration,
  getTimelineStatusMeta,
  panWindow,
  toEpochMs,
  zoomWindow,
} from "../ui/timeline-gantt-model.js";

import {
  FIELD_TYPES,
  StructuredFormModel,
  WORKFLOW_STATES,
  canTransitionWorkflow,
  coerceFieldValue,
  computeDiff,
  evaluateCondition,
  isValidIsoDate,
  normalizeSchema,
  validateTypedField,
} from "../ui/structured-form-model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_DIR = path.resolve(__dirname, "../ui");

// ============================================================================
// 1. TreeGrid Model Tests
// ============================================================================

const SAMPLE_TREE_COLUMNS = [
  { key: "name", label: "Agent / Task", width: 200 },
  { key: "status", label: "Status", type: "status", width: 100 },
  { key: "duration", label: "Elapsed", type: "duration", width: 90 },
  { key: "owner", label: "Owner", width: 110 },
];

const SAMPLE_TREE_NODES = [
  {
    id: "coord",
    cells: { name: "Coordinator", status: "running", duration: 120, owner: "lead" },
    expanded: true,
    children: [
      {
        id: "backend",
        cells: { name: "Backend Worker", status: "done", duration: 45, owner: "alice" },
        expanded: false,
        children: [
          { id: "db-mig", cells: { name: "DB Migration", status: "done", duration: 12, owner: "alice" } },
          { id: "api-test", cells: { name: "API Tests", status: "failed", duration: 33, owner: "bob" } },
        ],
      },
      {
        id: "frontend",
        cells: { name: "Frontend Worker", status: "working", duration: 75, owner: "carol" },
      },
    ],
  },
  {
    id: "audit",
    cells: { name: "Audit Gate", status: "queued", duration: 5, owner: "sec" },
  },
];

test("TreeGrid: initial expand, expand/collapse/toggle/expandAll/collapseAll, and guide flags", () => {
  assert.equal(countTreeNodes(SAMPLE_TREE_NODES), 6);
  assert.deepEqual([...collectInitialExpanded(SAMPLE_TREE_NODES)], ["coord"]);
  assert.deepEqual([...collectExpandableIds(SAMPLE_TREE_NODES)], ["coord", "backend"]);

  const model = new TreeGridModel({
    id: "swarm-tree",
    columns: SAMPLE_TREE_COLUMNS,
    nodes: SAMPLE_TREE_NODES,
  });

  // Initially coord is expanded, backend is collapsed
  assert.deepEqual(model.visibleRows().map(r => r.id), ["coord", "backend", "frontend", "audit"]);

  // Toggle backend open -> children appear with depth 2 and indentation guide flags
  assert.equal(model.toggle("backend"), true);
  const rows = model.visibleRows();
  assert.deepEqual(rows.map(r => r.id), ["coord", "backend", "db-mig", "api-test", "frontend", "audit"]);
  const dbRow = rows.find(r => r.id === "db-mig");
  const apiRow = rows.find(r => r.id === "api-test");
  assert.equal(dbRow.depth, 2);
  assert.equal(dbRow.parentId, "backend");
  assert.equal(dbRow.isLastSibling, false);
  assert.deepEqual(dbRow.ancestorLastFlags, [false, false]);
  assert.equal(apiRow.isLastSibling, true);

  // Leaf toggle returns false
  assert.equal(model.toggle("audit"), false);

  // CollapseAll & ExpandAll
  model.collapseAll();
  assert.deepEqual(model.visibleRows().map(r => r.id), ["coord", "audit"]);
  model.expandAll();
  assert.equal(model.visibleRows().length, 6);
});

test("TreeGrid: supports both node.cells[key] and flat node[key]", () => {
  const flatNodes = [
    { id: "n1", name: "Root", duration: 90, children: [{ id: "n2", name: "Leaf", duration: 15 }] },
  ];
  assert.equal(getCellValue(flatNodes[0], "name"), "Root");
  assert.equal(getCellValue(SAMPLE_TREE_NODES[0], "name"), "Coordinator");
  assert.equal(formatTreeDuration(125), "2m 5s");
  assert.equal(formatTreeDuration(3660), "1h 1m");
  assert.equal(buildNodeIndex(flatNodes).get("n2").parentId, "n1");
});

test("TreeGrid: sibling-preserving sorting sorts each level independently without mutating input", () => {
  const sortedAsc = sortTree(SAMPLE_TREE_NODES, SAMPLE_TREE_COLUMNS, { key: "duration", direction: "asc" });
  // Top level: audit (5) before coord (120)
  assert.deepEqual(sortedAsc.map(n => n.id), ["audit", "coord"]);
  // coord's children: backend (45) before frontend (75)
  assert.deepEqual(sortedAsc[1].children.map(n => n.id), ["backend", "frontend"]);
  // backend's children: db-mig (12) before api-test (33)
  assert.deepEqual(sortedAsc[1].children[0].children.map(n => n.id), ["db-mig", "api-test"]);

  const sortedDesc = sortTree(SAMPLE_TREE_NODES, SAMPLE_TREE_COLUMNS, { key: "duration", direction: "desc" });
  assert.deepEqual(sortedDesc.map(n => n.id), ["coord", "audit"]);
  assert.deepEqual(sortedDesc[0].children.map(n => n.id), ["frontend", "backend"]);
  assert.deepEqual(sortedDesc[0].children[1].children.map(n => n.id), ["api-test", "db-mig"]);

  // Original array order untouched
  assert.deepEqual(SAMPLE_TREE_NODES.map(n => n.id), ["coord", "audit"]);
});

test("TreeGrid: recursive filtering retains matching deep node + ancestor chain and auto-expands matches", () => {
  const filtered = filterTree(SAMPLE_TREE_NODES, SAMPLE_TREE_COLUMNS, "api tests");
  assert.equal(filtered.active, true);
  assert.equal(filtered.matchedIds.has("api-test"), true);
  assert.equal(filtered.ancestorIds.has("backend"), true);
  assert.equal(filtered.ancestorIds.has("coord"), true);
  assert.deepEqual(filtered.nodes.map(n => n.id), ["coord"]);
  assert.deepEqual(filtered.nodes[0].children.map(n => n.id), ["backend"]);
  assert.deepEqual(filtered.nodes[0].children[0].children.map(n => n.id), ["api-test"]);

  // In TreeGridModel, filtering auto-expands ancestors without overwriting user's expandedIds
  const model = new TreeGridModel({
    id: "filter-tree",
    columns: SAMPLE_TREE_COLUMNS,
    nodes: SAMPLE_TREE_NODES,
  });
  model.collapseAll();
  assert.deepEqual(model.visibleRows().map(r => r.id), ["coord", "audit"]);

  model.setQuery("bob");
  assert.deepEqual(model.visibleRows().map(r => r.id), ["coord", "backend", "api-test"]);

  // Status filter also retains ancestor chain
  model.clearFilters();
  model.setStatus("failed");
  assert.deepEqual(model.visibleRows().map(r => r.id), ["coord", "backend", "api-test"]);

  // Clearing filters restores manual collapsed state
  model.clearFilters();
  assert.deepEqual(model.visibleRows().map(r => r.id), ["coord", "audit"]);
});

test("TreeGrid: keyboard navigation (ArrowDown, ArrowUp, ArrowRight expand/enter child, ArrowLeft collapse/jump parent, Enter)", () => {
  const model = new TreeGridModel({
    id: "kb-tree",
    columns: SAMPLE_TREE_COLUMNS,
    nodes: SAMPLE_TREE_NODES,
    multiSelect: false,
  });
  // Visible: coord (expanded), backend (collapsed), frontend, audit
  assert.equal(model.activeId, "coord");

  // ArrowDown -> backend
  model.handleKey("ArrowDown");
  assert.equal(model.activeId, "backend");

  // ArrowRight on collapsed backend -> expands backend (stays on backend)
  let res = model.handleKey("ArrowRight");
  assert.equal(res.action, "expand");
  assert.equal(model.expandedIds.has("backend"), true);
  assert.equal(model.activeId, "backend");

  // ArrowRight on expanded backend -> enters first child (db-mig)
  res = model.handleKey("ArrowRight");
  assert.equal(res.action, "enter_child");
  assert.equal(model.activeId, "db-mig");

  // Enter activates & selects db-mig
  res = model.handleKey("Enter");
  assert.equal(res.action, "activate");
  assert.equal(res.activatedId, "db-mig");
  assert.deepEqual([...model.selectedIds], ["db-mig"]);

  // ArrowLeft on leaf db-mig -> jumps to parent backend
  res = model.handleKey("ArrowLeft");
  assert.equal(res.action, "jump_parent");
  assert.equal(model.activeId, "backend");

  // ArrowLeft on expanded backend -> collapses backend
  res = model.handleKey("ArrowLeft");
  assert.equal(res.action, "collapse");
  assert.equal(model.expandedIds.has("backend"), false);
  assert.equal(model.activeId, "backend");

  // ArrowLeft on collapsed backend -> jumps to parent coord
  res = model.handleKey("ArrowLeft");
  assert.equal(res.action, "jump_parent");
  assert.equal(model.activeId, "coord");

  // ArrowUp from top stays clamped; End jumps to last visible row
  model.handleKey("ArrowUp");
  assert.equal(model.activeId, "coord");
  model.handleKey("End");
  assert.equal(model.activeId, "audit");
  model.handleKey("Home");
  assert.equal(model.activeId, "coord");

  // Also works with GPUI lowercase key names
  const direct = handleTreeKey("down", {
    flatRows: flattenTree(SAMPLE_TREE_NODES, collectInitialExpanded(SAMPLE_TREE_NODES)),
    activeId: "coord",
    expandedIds: collectInitialExpanded(SAMPLE_TREE_NODES),
    selectedIds: new Set(),
  });
  assert.equal(direct.activeId, "backend");
});

test("TreeGrid: compact column collapse at <=420px and deterministic snapshot", () => {
  const narrow = resolveTreeColumns(SAMPLE_TREE_COLUMNS, 380);
  assert.equal(narrow.compact, true);
  assert.deepEqual(narrow.visibleColumns.map(c => c.key), ["name", "status"]);
  assert.deepEqual(narrow.hiddenColumns.map(c => c.key), ["duration", "owner"]);

  const wide = resolveTreeColumns(SAMPLE_TREE_COLUMNS, 640);
  assert.equal(wide.compact, false);
  assert.equal(wide.visibleColumns.length, 4);
  assert.equal(wide.hiddenColumns.length, 0);

  const model = new TreeGridModel({
    id: "tree-snap-1",
    columns: SAMPLE_TREE_COLUMNS,
    nodes: SAMPLE_TREE_NODES,
    containerWidth: 360,
  });
  const snap = model.snapshot();
  assert.equal(snap.id, "tree-snap-1");
  assert.equal(snap.compact, true);
  assert.equal(snap.total_nodes, 6);
  assert.equal(snap.visible_count, 4);
  assert.deepEqual(snap.visible_columns, ["name", "status"]);
});

// ============================================================================
// 2. TimelineGantt Model Tests
// ============================================================================

const SAMPLE_TRACKS = [
  { id: "build", label: "Build" },
  { id: "test", label: "Test Suite" },
  { id: "deploy", label: "Deploy" },
];

const SAMPLE_GANTT_ITEMS = [
  { id: "compile", laneId: "build", label: "Compile", status: "done", start: 0, end: 30_000 },
  { id: "bundle", laneId: "build", label: "Bundle", status: "warning", start: 30_000, end: 50_000 },
  { id: "unit", laneId: "test", label: "Unit Tests", status: "done", start: 25_000, end: 60_000 },
  { id: "e2e", laneId: "test", label: "E2E Tests", status: "failed", start: 60_000, end: 90_000 },
  { id: "canary", laneId: "deploy", label: "Canary", status: "running", start: 85_000, end: 110_000 },
  { id: "prod", laneId: "deploy", label: "Prod Rollout", status: "blocked", start: 110_000, end: 120_000 },
];

const SAMPLE_MILESTONES = [
  { id: "ms-freeze", laneId: "build", label: "Code Freeze", status: "done", at: 30_000 },
  { id: "ms-ship", label: "Release Cut", status: "queued", at: 100_000 },
];

test("TimelineGantt: status token coverage and time parsing/formatting", () => {
  for (const status of ["running", "done", "failed", "blocked", "queued", "warning"]) {
    assert.ok(TIMELINE_STATUSES[status], `Missing status metadata for ${status}`);
    const meta = getTimelineStatusMeta(status);
    assert.ok(meta.themeToken);
    assert.ok(meta.label);
    assert.ok(meta.badgeVariant);
  }
  assert.equal(toEpochMs(5000), 5000);
  assert.equal(toEpochMs("2026-12-09T15:00:00Z"), Date.parse("2026-12-09T15:00:00Z"));
  assert.equal(formatTimelineDuration(450), "450ms");
  assert.equal(formatTimelineDuration(12_500), "13s");
  assert.equal(formatTimelineDuration(95_000), "1m 35s");
});

test("TimelineGantt: bar and milestone geometry including clipping and off-screen culling", () => {
  // Full window 0..100
  const full = computeBarGeometry(20, 70, 0, 100);
  assert.equal(full.visible, true);
  assert.equal(full.leftPct, 20);
  assert.equal(full.widthPct, 50);
  assert.equal(full.clippedLeft, false);
  assert.equal(full.clippedRight, false);
  assert.equal(full.durationMs, 50);

  // Clipped left
  const clipL = computeBarGeometry(-20, 40, 0, 100);
  assert.equal(clipL.visible, true);
  assert.equal(clipL.clippedLeft, true);
  assert.equal(clipL.clippedRight, false);
  assert.equal(clipL.leftPct, 0);
  assert.equal(clipL.widthPct, 40);

  // Clipped right
  const clipR = computeBarGeometry(80, 140, 0, 100);
  assert.equal(clipR.visible, true);
  assert.equal(clipR.clippedLeft, false);
  assert.equal(clipR.clippedRight, true);
  assert.equal(clipR.leftPct, 80);
  assert.equal(clipR.widthPct, 20);

  // Completely outside left
  const outL = computeBarGeometry(-50, -10, 0, 100);
  assert.equal(outL.visible, false);
  assert.equal(outL.widthPct, 0);

  // Completely outside right
  const outR = computeBarGeometry(110, 150, 0, 100);
  assert.equal(outR.visible, false);
  assert.equal(outR.widthPct, 0);

  // Milestones
  const msIn = computeMilestoneGeometry(50, 0, 100);
  assert.equal(msIn.visible, true);
  assert.equal(msIn.leftPct, 50);
  const msOut = computeMilestoneGeometry(120, 0, 100);
  assert.equal(msOut.visible, false);
});

test("TimelineGantt: zoomIn, zoomOut, pan, fitAll, and bounds clamping", () => {
  const bounds = computeTimeBounds(SAMPLE_GANTT_ITEMS, SAMPLE_MILESTONES);
  assert.equal(bounds.min, 0);
  assert.equal(bounds.max, 120_000);

  const zIn = zoomWindow([0, 120_000], bounds, 0.5, 0.5);
  assert.deepEqual(zIn, [30_000, 90_000]);

  const pannedRight = panWindow(zIn, bounds, 0.5); // shift by +30_000
  assert.deepEqual(pannedRight, [60_000, 120_000]);

  // Panning further right stays clamped at bounds.max while preserving span
  const pannedClamped = panWindow(pannedRight, bounds, 0.5);
  assert.deepEqual(pannedClamped, [60_000, 120_000]);

  const model = new TimelineGanttModel({
    id: "ci-gantt",
    tracks: SAMPLE_TRACKS,
    items: SAMPLE_GANTT_ITEMS,
    milestones: SAMPLE_MILESTONES,
  });

  assert.equal(model.zoomLevel(), 1);
  model.zoomIn(0.5);
  assert.equal(model.zoomLevel(), 2);
  assert.deepEqual(model.window, [30_000, 90_000]);

  // Compile ends at 30_000 (on boundary), prod starts at 110_000 (clipped out!)
  const layoutZoomed = model.layout();
  const deployLane = layoutZoomed.lanes.find(l => l.id === "deploy");
  const canaryBar = deployLane.bars.find(b => b.id === "canary");
  const prodBar = deployLane.bars.find(b => b.id === "prod");
  assert.equal(canaryBar.geometry.visible, true);
  assert.equal(canaryBar.geometry.clippedRight, true);
  assert.equal(prodBar.geometry.visible, false);

  model.pan(-0.25);
  assert.equal(model.window[0] < 30_000, true);
  assert.equal(Math.round(model.window[1] - model.window[0]), 60_000);

  model.zoomOut(2);
  assert.equal(model.zoomLevel(), 1);
  model.zoomIn(0.4);
  model.fitAll();
  assert.deepEqual(model.window, [0, 120_000]);
  assert.equal(model.zoomLevel(), 1);
});

test("TimelineGantt: keyboard & hover item inspection, compact lane layout <=420px, and snapshot", () => {
  const model = new TimelineGanttModel({
    id: "run-gantt",
    tracks: SAMPLE_TRACKS,
    items: SAMPLE_GANTT_ITEMS,
    milestones: SAMPLE_MILESTONES,
    containerWidth: 360,
  });

  // Compact layout at 360px uses 3 ticks instead of 5
  const compactLayout = model.layout();
  assert.equal(compactLayout.compact, true);
  assert.equal(compactLayout.ticks.length, 3);

  model.setWidth(720);
  const wideLayout = model.layout();
  assert.equal(wideLayout.compact, false);
  assert.equal(wideLayout.ticks.length, 5);
  assert.equal(computeTimeTicks(0, 120_000, 5).length, 5);

  // Keyboard navigation across items and milestones
  const first = model.nextItem();
  assert.equal(first.id, "compile");
  const second = model.nextItem();
  assert.equal(second.id, "bundle");
  const back = model.prevItem();
  assert.equal(back.id, "compile");

  const sel = model.selectItem("ms-ship");
  assert.equal(sel.kind, "milestone");
  assert.equal(model.selectedId, "ms-ship");

  const keyRes = model.handleKey("Escape");
  assert.equal(keyRes.handled, true);
  assert.equal(model.selectedId, null);
  assert.equal(model.hoveredId, null);

  model.handleKey("ArrowRight");
  model.handleKey("Enter");
  const snap = model.snapshot();
  assert.equal(snap.id, "run-gantt");
  assert.equal(snap.lane_count, 3);
  assert.equal(snap.item_count, 6);
  assert.equal(snap.milestone_count, 2);
  assert.equal(snap.selected_id, "compile");
  assert.equal(snap.inspected_item.id, "compile");
});

// ============================================================================
// 3. StructuredForm Model Tests
// ============================================================================

const SAMPLE_FORM_SCHEMA = {
  id: "deploy-config",
  title: "Deployment Configuration",
  sections: [
    {
      id: "general",
      title: "General",
      fields: [
        {
          id: "service_name",
          type: "text",
          label: "Service Name",
          defaultValue: "api-gateway",
          rules: { required: true, minLength: 3, pattern: "^[a-z0-9-]+$" },
        },
        {
          id: "notes",
          type: "textarea",
          label: "Release Notes",
          defaultValue: "",
        },
        {
          id: "replicas",
          type: "number",
          label: "Replicas",
          defaultValue: 2,
          rules: { required: true, min: 1, max: 50 },
        },
        {
          id: "env",
          type: "select",
          label: "Environment",
          defaultValue: "staging",
          options: [
            { value: "staging", label: "Staging" },
            { value: "prod", label: "Production" },
          ],
          rules: { required: true, oneOf: ["staging", "prod"] },
        },
        {
          id: "regions",
          type: "multiselect",
          label: "Regions",
          defaultValue: ["eu-central-1"],
          options: [
            { value: "eu-central-1", label: "EU Central" },
            { value: "us-east-1", label: "US East" },
            { value: "ap-south-1", label: "AP South" },
          ],
          rules: { required: true, minLength: 1 },
        },
        {
          id: "strategy",
          type: "radio",
          label: "Rollout Strategy",
          defaultValue: "canary",
          options: ["canary", "blue-green", "rolling"],
        },
        {
          id: "release_date",
          type: "date",
          label: "Target Date",
          defaultValue: "2026-12-15",
          rules: { required: true },
        },
        {
          id: "enable_tracing",
          type: "boolean",
          label: "Enable OpenTelemetry",
          defaultValue: true,
        },
        {
          id: "extra_config",
          type: "json",
          label: "Extra JSON Config",
          defaultValue: '{"timeoutMs": 3000}',
        },
        {
          id: "api_token",
          type: "text",
          label: "Deploy Token",
          secret: true,
          defaultValue: "super-secret-value",
        },
      ],
    },
    {
      id: "prod_gate",
      title: "Production Gate",
      when: { field: "env", equals: "prod" },
      fields: [
        {
          id: "change_ticket",
          type: "text",
          label: "Change Ticket",
          rules: { required: "Change ticket required for prod", pattern: "^CHG-[0-9]+$" },
        },
        {
          id: "canary_override",
          type: "text",
          label: "Canary Override Reason",
          when: values => values.strategy !== "canary",
          rules: { required: true },
        },
      ],
    },
  ],
};

test("StructuredForm: schema normalization covers all 9 field types and date/json/number coercion", () => {
  assert.deepEqual(FIELD_TYPES, [
    "text", "textarea", "number", "boolean", "select", "multiselect", "radio", "date", "json",
  ]);
  const norm = normalizeSchema(SAMPLE_FORM_SCHEMA);
  assert.equal(norm.sections.length, 2);
  assert.equal(norm.fields.length, 12);

  // Date checks
  assert.equal(isValidIsoDate("2024-02-29"), true); // leap year
  assert.equal(isValidIsoDate("2026-02-29"), false); // non-leap year
  assert.equal(isValidIsoDate("2026-13-01"), false);
  assert.equal(isValidIsoDate("12/09/2026"), false);

  // Coercion checks
  assert.deepEqual(coerceFieldValue({ type: "number" }, "42.5"), { value: 42.5, parseError: "" });
  assert.ok(coerceFieldValue({ type: "number" }, "abc").parseError);
  assert.deepEqual(coerceFieldValue({ type: "json" }, '{"a":1}'), { value: { a: 1 }, parseError: "" });
  assert.ok(coerceFieldValue({ type: "json" }, "{bad").parseError);
  assert.deepEqual(coerceFieldValue({ type: "boolean" }, 1), { value: true, parseError: "" });
});

test("StructuredForm: conditional sections and fields (declarative rules + predicate functions)", () => {
  assert.equal(evaluateCondition({ field: "env", equals: "prod" }, { env: "prod" }), true);
  assert.equal(evaluateCondition({ field: "env", equals: "prod" }, { env: "staging" }), false);
  assert.equal(evaluateCondition({ field: "env", in: ["staging", "prod"] }, { env: "staging" }), true);
  assert.equal(evaluateCondition({ field: "notes", truthy: true }, { notes: "hello" }), true);
  assert.equal(evaluateCondition({ field: "notes", truthy: true }, { notes: "   " }), false);
  assert.equal(evaluateCondition({ all: [{ field: "a", equals: 1 }, { field: "b", truthy: true }] }, { a: 1, b: "ok" }), true);
  assert.equal(evaluateCondition(vals => vals.replicas > 5, { replicas: 10 }), true);

  const form = new StructuredFormModel({ id: "form-cond", schema: SAMPLE_FORM_SCHEMA });
  // Initially env === "staging" -> prod_gate section and change_ticket are hidden
  assert.equal(form.isSectionVisible("prod_gate"), false);
  assert.equal(form.isFieldVisible("change_ticket"), false);

  // Sync validate passes because hidden prod_gate required fields are ignored
  assert.equal(form.validate().valid, true);

  // Switch env -> prod: prod_gate & change_ticket become visible, canary_override still hidden because strategy === "canary"
  form.setValue("env", "prod");
  assert.equal(form.isSectionVisible("prod_gate"), true);
  assert.equal(form.isFieldVisible("change_ticket"), true);
  assert.equal(form.isFieldVisible("canary_override"), false);

  // Validation now catches missing change_ticket
  const v1 = form.validate();
  assert.equal(v1.valid, false);
  assert.equal(v1.errors.change_ticket, "Change ticket required for prod");

  // Switch strategy -> rolling: predicate function reveals canary_override
  form.setValue("strategy", "rolling");
  assert.equal(form.isFieldVisible("canary_override"), true);
  const v2 = form.validate();
  assert.equal(v2.valid, false);
  assert.ok(v2.errors.canary_override);
});

test("StructuredForm: sync & async validation including race-condition guard", async () => {
  let resolveSlow;
  let calls = 0;
  const schema = {
    id: "async-form",
    fields: [
      {
        id: "slug",
        type: "text",
        label: "Slug",
        defaultValue: "taken",
        rules: { required: true },
        asyncValidate: async value => {
          calls++;
          if (value === "slow") {
            return new Promise(resolve => {
              resolveSlow = () => resolve("Slow check rejected");
            });
          }
          await Promise.resolve();
          return value === "taken" ? "Slug is already taken" : null;
        },
      },
      {
        id: "payload",
        type: "json",
        label: "Payload",
        defaultValue: "{invalid",
      },
    ],
  };

  const form = new StructuredFormModel({ id: "f-async", schema });
  // Sync catches invalid JSON immediately
  const syncRes = form.validate();
  assert.equal(syncRes.valid, false);
  assert.equal(syncRes.errors.payload, "Must be valid JSON.");

  // Fix JSON; async validator catches "taken"
  form.setValue("payload", '{"ok":true}');
  const asyncRes1 = await form.validateAsync();
  assert.equal(asyncRes1.valid, false);
  assert.equal(asyncRes1.errors.slug, "Slug is already taken");

  // Race guard: start a slow validation, then change value and validate fast
  form.setValue("slug", "slow");
  const slowPromise = form.validateAsync();
  form.setValue("slug", "available-name");
  const fastResult = await form.validateAsync();
  assert.equal(fastResult.valid, true);
  assert.equal(fastResult.stale, false);

  // Now resolve the stale slow check -> must be marked stale and NOT overwrite errors
  resolveSlow();
  const slowResult = await slowPromise;
  assert.equal(slowResult.stale, true);
  assert.equal(form.getFieldError("slug"), "");
  assert.equal(calls, 3);
});

test("StructuredForm: lifecycle workflow states, dirty tracking, diff, toSubmissionJson, and secret masking", async () => {
  assert.deepEqual(WORKFLOW_STATES, ["clean", "dirty", "draft", "review", "approved", "submitted"]);
  assert.equal(canTransitionWorkflow("clean", "dirty"), true);
  assert.equal(canTransitionWorkflow("review", "approved"), true);
  assert.equal(canTransitionWorkflow("submitted", "approved"), false);

  const form = new StructuredFormModel({ id: "form-wf", schema: SAMPLE_FORM_SCHEMA });
  assert.equal(form.workflowState, "clean");
  assert.equal(form.isDirty(), false);
  assert.deepEqual(form.dirtyFields(), []);

  // Editing transitions clean -> dirty and records diff
  form.setValue("replicas", "8");
  form.toggleMultiSelectOption("regions", "us-east-1");
  assert.equal(form.workflowState, "dirty");
  assert.equal(form.isFieldDirty("replicas"), true);
  assert.equal(form.isFieldDirty("regions"), true);
  assert.equal(form.isFieldDirty("service_name"), false);
  assert.deepEqual(form.dirtyFields(), ["replicas", "regions"]);

  const diff = form.diff();
  assert.deepEqual(diff.replicas, { before: 2, after: "8" });
  assert.deepEqual(diff.regions, { before: ["eu-central-1"], after: ["eu-central-1", "us-east-1"] });

  // Save draft -> draft
  form.saveDraft();
  assert.equal(form.workflowState, "draft");

  // Request review -> review
  const rev = form.requestReview();
  assert.equal(rev.ok, true);
  assert.equal(form.workflowState, "review");

  // Approve -> approved
  const appr = form.approve();
  assert.equal(appr.ok, true);
  assert.equal(form.workflowState, "approved");

  // Submit -> submitted with coerced typed values in toSubmissionJson()
  const sub = await form.submitAsync(Date.UTC(2026, 11, 9, 15, 30, 0));
  assert.equal(sub.ok, true);
  assert.equal(form.workflowState, "submitted");

  const payload = form.toSubmissionJson();
  assert.equal(payload.form_id, "form-wf");
  assert.equal(payload.workflow_state, "submitted");
  assert.equal(payload.valid, true);
  assert.equal(payload.values.replicas, 8); // coerced from "8" to number 8
  assert.deepEqual(payload.values.extra_config, { timeoutMs: 3000 }); // parsed JSON object
  assert.deepEqual(payload.values.regions, ["eu-central-1", "us-east-1"]);
  assert.equal("change_ticket" in payload.values, false); // hidden conditional field omitted
  assert.equal(payload.submitted_at, "2026-12-09T15:30:00.000Z");

  // Snapshot masks secret field value
  const snap = form.snapshot();
  assert.deepEqual(snap.values.api_token, { masked: true, length: 18 });

  // Keyboard focus helpers
  const f1 = form.focusNextField();
  assert.ok(f1);
  assert.equal(form.handleKey("ArrowUp").handled, true);

  // Reset restores clean state and clears diff
  form.reset();
  assert.equal(form.workflowState, "clean");
  assert.equal(form.isDirty(), false);
  assert.deepEqual(computeDiff(form.initialValues, form.values, form.schema.fields).dirtyFields, []);
});

test("StructuredForm: validateTypedField enforces multiselect rules and custom validators", () => {
  const field = {
    id: "tags",
    type: "multiselect",
    rules: {
      required: true,
      minLength: 2,
      maxLength: 3,
      oneOf: ["a", "b", "c", "d"],
    },
  };
  assert.equal(validateTypedField(field, []).valid, false);
  assert.equal(validateTypedField(field, ["a"]).valid, false);
  assert.equal(validateTypedField(field, ["a", "b"]).valid, true);
  assert.equal(validateTypedField(field, ["a", "b", "c", "d"]).valid, false);
  assert.equal(validateTypedField(field, ["a", "z"]).valid, false);
});

// ============================================================================
// 4. Sandbox, Purity & Architecture Compliance Checks
// ============================================================================

const MODEL_FILES = [
  "tree-grid-model.js",
  "timeline-gantt-model.js",
  "structured-form-model.js",
];

const RENDERER_FILES = [
  "tree-grid.js",
  "timeline-gantt.js",
  "structured-form.js",
];

test("Architecture compliance: pure models have zero GPUI/herdr imports", () => {
  for (const file of MODEL_FILES) {
    const src = fs.readFileSync(path.join(UI_DIR, file), "utf8");
    assert.doesNotMatch(src, /from\s+["'](gpui-kit|gpui-base|herdr)["']/, `${file} must not import GPUI or herdr`);
  }
});

test("Architecture compliance: all 6 files have zero timers, zero /Users/ paths, zero cross-mod ../ imports, and zero hex colors", () => {
  for (const file of [...MODEL_FILES, ...RENDERER_FILES]) {
    const src = fs.readFileSync(path.join(UI_DIR, file), "utf8");
    assert.doesNotMatch(src, /\b(setTimeout|setInterval)\s*\(/, `${file} must not use JS timers`);
    assert.doesNotMatch(src, /\/Users\//, `${file} must not contain /Users/ paths`);
    assert.doesNotMatch(src, /from\s+["']\.\.\//, `${file} must not contain cross-mod ../ imports`);
    assert.doesNotMatch(src, /["']#[0-9a-fA-F]{3,8}["']/, `${file} must not hardcode hex colors`);
  }
});
