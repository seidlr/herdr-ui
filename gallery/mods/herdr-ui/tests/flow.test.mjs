import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerHooks } from "node:module";

import {
  FLOW_SCHEMA_VERSION,
  NODE,
  FlowController,
  screenPoint,
  nodeRect,
  port,
  flowTarget,
  hitEdge,
  computeAutoLayout,
  computeVisibleGraph,
  computeDependencies,
  computeCriticalPath,
  validateGraphJson,
  sampleFlow,
} from "../ui/flow-model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FLOW_MODEL_PATH = path.resolve(__dirname, "../ui/flow-model.js");
const FLOW_VIEW_PATH = path.resolve(__dirname, "../ui/flow.js");

function assertNoOverlaps(nodes) {
  for (let i = 0; i < nodes.length; i++) {
    const a = nodeRect(nodes[i]);
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodeRect(nodes[j]);
      const overlaps =
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;
      assert.equal(
        overlaps,
        false,
        `Nodes "${nodes[i].id}" and "${nodes[j].id}" overlap: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`,
      );
    }
  }
}

// ---- Architectural & Sandbox Constraint Checks ----

test("flow-model.js and flow.js respect Herdr sandbox constraints", () => {
  const modelSrc = fs.readFileSync(FLOW_MODEL_PATH, "utf8");
  const viewSrc = fs.readFileSync(FLOW_VIEW_PATH, "utf8");

  // flow-model.js must have zero imports (100% pure JS)
  assert.doesNotMatch(modelSrc, /\bimport\s+.*from\s+["']/);
  assert.doesNotMatch(modelSrc, /from\s+["'](gpui-kit|gpui-base|herdr)["']/);

  // No cross-mod ../ imports, no /Users/ paths, no JS timers, no hardcoded hex colors
  for (const [name, src] of [
    ["flow-model.js", modelSrc],
    ["flow.js", viewSrc],
  ]) {
    assert.doesNotMatch(src, /from\s+["']\.\.\//, `${name} must not use ../ cross-mod imports`);
    assert.doesNotMatch(src, /\/Users\//, `${name} must not contain /Users/ paths`);
    assert.doesNotMatch(src, /\b(setTimeout|setInterval)\s*\(/, `${name} must not use JS timers`);
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/, `${name} must not hardcode hex colors`);
  }
});

// ---- 1. Automatic Hierarchical & Layered Layout ----

test("autoLayout positions DAG cleanly in LR and TB directions without overlaps", () => {
  const nodes = [
    { id: "start", label: "Start", type: "source" },
    { id: "a", label: "Branch A", type: "action", width: 220, height: 100 },
    { id: "b", label: "Branch B", type: "action", width: 160, height: 70 },
    { id: "join", label: "Join", type: "decision" },
    { id: "end", label: "End", type: "output" },
  ];
  const edges = [
    { id: "e1", source: "start", target: "a" },
    { id: "e2", source: "start", target: "b" },
    { id: "e3", source: "a", target: "join" },
    { id: "e4", source: "b", target: "join" },
    { id: "e5", source: "join", target: "end" },
  ];

  const ctrl = new FlowController({ nodes, edges, layout: "layered", direction: "LR" });
  const lr = ctrl.autoLayout({ direction: "LR", nodeSpacing: 40, rankSpacing: 80 });
  assert.equal(lr.ok, true);
  assert.equal(lr.hasCycles, false);
  assert.equal(lr.layers.length, 4);
  assertNoOverlaps(ctrl.nodes);

  const byIdLR = Object.fromEntries(ctrl.nodes.map(n => [n.id, n]));
  assert.ok(byIdLR.start.x < byIdLR.a.x);
  assert.ok(byIdLR.start.x < byIdLR.b.x);
  assert.ok(byIdLR.a.x < byIdLR.join.x);
  assert.ok(byIdLR.join.x < byIdLR.end.x);
  assert.ok(Math.abs(byIdLR.a.y - byIdLR.b.y) >= 40);

  // Switch to TB (top-to-bottom hierarchical)
  const tb = ctrl.autoLayout({ direction: "TB", nodeSpacing: 36, rankSpacing: 72 });
  assert.equal(tb.ok, true);
  assert.equal(ctrl.direction, "TB");
  assertNoOverlaps(ctrl.nodes);

  const byIdTB = Object.fromEntries(ctrl.nodes.map(n => [n.id, n]));
  assert.ok(byIdTB.start.y < byIdTB.a.y);
  assert.ok(byIdTB.start.y < byIdTB.b.y);
  assert.ok(byIdTB.a.y < byIdTB.join.y);
  assert.ok(byIdTB.join.y < byIdTB.end.y);

  // Ports adapt to TB vs LR
  const outPortTB = port(byIdTB.start, "out", "TB");
  assert.equal(outPortTB.y, byIdTB.start.y + nodeRect(byIdTB.start).height);
});

test("autoLayout handles cycles gracefully without infinite loops or overlapping nodes", () => {
  const nodes = [
    { id: "entry", label: "Entry", type: "source" },
    { id: "step1", label: "Step 1", type: "action" },
    { id: "step2", label: "Step 2", type: "action" },
    { id: "step3", label: "Step 3", type: "action" },
    { id: "exit", label: "Exit", type: "output" },
  ];
  const edges = [
    { id: "e0", source: "entry", target: "step1" },
    { id: "e1", source: "step1", target: "step2" },
    { id: "e2", source: "step2", target: "step3" },
    { id: "e-cycle", source: "step3", target: "step1" },
    { id: "e3", source: "step3", target: "exit" },
  ];

  const res = computeAutoLayout(nodes, edges, { direction: "LR" });
  assert.equal(res.hasCycles, true);
  assert.equal(res.nodes.length, 5);
  for (const n of res.nodes) {
    assert.ok(Number.isFinite(n.x) && Number.isFinite(n.y));
  }
  assertNoOverlaps(res.nodes);

  // Pure cycle with no zero-in-degree roots
  const pureCycle = computeAutoLayout(
    [
      { id: "c1", label: "C1", type: "action" },
      { id: "c2", label: "C2", type: "action" },
    ],
    [
      { id: "ec1", source: "c1", target: "c2" },
      { id: "ec2", source: "c2", target: "c1" },
    ],
    { direction: "TB" },
  );
  assert.equal(pureCycle.hasCycles, true);
  assertNoOverlaps(pureCycle.nodes);
});

test("autoLayout barycenter ordering reduces edge crossings", () => {
  // Layer 0: [top, bot]. Layer 1 initially reversed: [targetBot, targetTop]
  const nodes = [
    { id: "top", label: "Top", type: "source" },
    { id: "bot", label: "Bot", type: "source" },
    { id: "targetBot", label: "Target Bot", type: "output" },
    { id: "targetTop", label: "Target Top", type: "output" },
  ];
  const edges = [
    { id: "e1", source: "top", target: "targetTop" },
    { id: "e2", source: "bot", target: "targetBot" },
  ];

  const res = computeAutoLayout(nodes, edges, { direction: "LR" });
  const map = Object.fromEntries(res.nodes.map(n => [n.id, n]));
  // top should be aligned above bot, and targetTop above targetBot (uncrossed)
  assert.equal(map.top.y < map.bot.y, map.targetTop.y < map.targetBot.y);
});

// ---- 2. Collapsible Groups & Nested Subgraphs ----

test("collapsible nested groups compute visible nodes, containers, and summarized proxy edges", () => {
  const ctrl = new FlowController({
    groups: [
      { id: "g-outer", label: "Outer Pipeline", parentId: null, collapsed: false },
      { id: "g-inner", label: "Inner Stage", parentId: "g-outer", collapsed: false },
    ],
    nodes: [
      { id: "entry", label: "Entry", type: "source", x: 0, y: 100 },
      { id: "a", label: "Node A", type: "action", parentId: "g-outer", x: 240, y: 40 },
      { id: "b", label: "Node B", type: "action", parentId: "g-inner", x: 480, y: 40, status: "running" },
      { id: "c", label: "Node C", type: "action", group_id: "g-inner", x: 480, y: 180, status: "blocked" },
      { id: "exit", label: "Exit", type: "output", x: 760, y: 100 },
    ],
    edges: [
      { id: "e1", source: "entry", target: "a", label: "in" },
      { id: "e2", source: "a", target: "b", label: "to-b" },
      { id: "e3", source: "b", target: "c", label: "internal" },
      { id: "e4", source: "c", target: "exit", label: "out-c" },
      { id: "e5", source: "a", target: "exit", label: "out-a" },
    ],
  });

  // State 1: both expanded
  const visOpen = ctrl.getVisibleGraph();
  assert.equal(visOpen.nodes.length, 5);
  assert.equal(visOpen.edges.length, 5);
  assert.equal(visOpen.groups.length, 2);
  assert.equal(visOpen.groups[0].id, "g-outer"); // outer behind inner
  assert.equal(visOpen.groups[1].id, "g-inner");
  assert.ok(visOpen.groups[0].x <= visOpen.groups[1].x);
  assert.ok(visOpen.groups[0].width >= visOpen.groups[1].width);

  // State 2: collapse inner group
  assert.equal(ctrl.collapseGroup("g-inner"), true);
  const visInnerCollapsed = ctrl.getVisibleGraph();
  const innerVisIds = new Set(visInnerCollapsed.nodes.map(n => n.id));
  assert.equal(innerVisIds.has("b"), false);
  assert.equal(innerVisIds.has("c"), false);
  assert.equal(innerVisIds.has("g-inner"), true);
  const innerProxy = visInnerCollapsed.nodes.find(n => n.id === "g-inner");
  assert.equal(innerProxy.isGroup, true);
  assert.equal(innerProxy.childCount, 2);
  assert.equal(innerProxy.status, "blocked"); // aggregated from running + blocked

  // Internal edge b -> c is hidden; a -> b becomes proxy a -> g-inner; c -> exit becomes proxy g-inner -> exit
  assert.equal(visInnerCollapsed.edges.some(e => e.id === "e3"), false);
  const proxyIn = visInnerCollapsed.edges.find(e => e.source === "a" && e.target === "g-inner");
  const proxyOut = visInnerCollapsed.edges.find(e => e.source === "g-inner" && e.target === "exit");
  assert.ok(proxyIn?.isProxy);
  assert.deepEqual(proxyIn.originalEdgeIds, ["e2"]);
  assert.ok(proxyOut?.isProxy);
  assert.deepEqual(proxyOut.originalEdgeIds, ["e4"]);

  // State 3: collapse outer group -> swallows inner group and summarizes multiple edges to exit
  assert.equal(ctrl.toggleGroup("g-outer"), true);
  const visOuterCollapsed = ctrl.getVisibleGraph();
  assert.deepEqual(
    visOuterCollapsed.nodes.map(n => n.id).sort(),
    ["entry", "exit", "g-outer"],
  );
  assert.equal(visOuterCollapsed.groups.length, 0);
  const outerProxy = visOuterCollapsed.nodes.find(n => n.id === "g-outer");
  assert.equal(outerProxy.childCount, 3); // a, b, c
  const summarizedExit = visOuterCollapsed.edges.find(
    e => e.source === "g-outer" && e.target === "exit",
  );
  assert.ok(summarizedExit?.isProxy);
  assert.equal(summarizedExit.count, 2);
  assert.deepEqual(summarizedExit.originalEdgeIds.sort(), ["e4", "e5"]);
  assert.equal(summarizedExit.label, "2 edges");

  // State 4: expand outer -> inner remains collapsed until explicitly expanded
  assert.equal(ctrl.expandGroup("g-outer"), true);
  assert.equal(ctrl.getGroup("g-inner").collapsed, true);
  assert.equal(ctrl.expandGroup("g-inner"), true);
  assert.equal(ctrl.getVisibleGraph().nodes.length, 5);
});

// ---- 3. Read-Only Graph Mode ----

test("readOnly mode blocks all mutations while preserving pan, zoom, search, focus, groups, and inspection", () => {
  const ctrl = new FlowController({
    ...sampleFlow(),
    readOnly: true,
  });

  const beforeJson = ctrl.exportGraphJson();
  const firstId = ctrl.nodes[0].id;
  const origPos = { x: ctrl.nodes[0].x, y: ctrl.nodes[0].y };
  const origSize = { width: ctrl.nodes[0].width, height: ctrl.nodes[0].height };

  // Mutations are blocked
  assert.equal(ctrl.addNode({ label: "Blocked" }), null);
  assert.equal(ctrl.moveNode(firstId, { x: 999, y: 999 }), false);
  assert.equal(ctrl.resizeNode(firstId, { width: 320, height: 150 }), null);
  assert.equal(ctrl.updateNode(firstId, { label: "Hacked" }), null);
  assert.equal(ctrl.removeNode(firstId), false);
  assert.equal(ctrl.addEdge("ingress", "respond").ok, false);
  assert.equal(ctrl.removeEdge(ctrl.edges[0].id), false);
  assert.equal(ctrl.autoLayout({ direction: "TB" }).ok, false);
  ctrl.selectNode(firstId);
  assert.equal(ctrl.moveSelectedNodes(40, 40), false);
  assert.equal(ctrl.deleteSelection(), false);
  assert.equal(ctrl.undo(), false);

  assert.equal(ctrl.nodes[0].x, origPos.x);
  assert.equal(ctrl.nodes[0].y, origPos.y);
  assert.equal(ctrl.nodes[0].width, origSize.width);
  assert.equal(ctrl.nodes[0].height, origSize.height);
  assert.equal(ctrl.exportGraphJson(), beforeJson);

  // Navigation, search, focus, group toggle, and analysis still work
  const panned = ctrl.panBy(25, -15);
  assert.equal(panned.x, 55);
  assert.equal(panned.y, 15);
  const zoomed = ctrl.zoom(1.2);
  assert.ok(zoomed.zoom > 1);

  const matches = ctrl.searchNodes("indexer");
  assert.deepEqual(matches.map(n => n.id), ["indexer"]);
  const focused = ctrl.focusNode("indexer", { width: 800, height: 600 });
  assert.ok(focused);
  assert.equal(ctrl.toggleGroup("grp-enrich"), true);
  assert.equal(ctrl.getGroup("grp-enrich").collapsed, true);

  const cp = ctrl.computeCriticalPath();
  assert.ok(cp.nodeIds.length >= 4);
  const deps = ctrl.getDependencies("router");
  assert.ok(deps.upstreamNodeIds.has("ingress"));
  assert.ok(deps.downstreamNodeIds.has("respond"));
});

test("readOnly mode with mode='readonly' and layout='layered' still auto-layouts missing coordinates on init", () => {
  const ctrl = new FlowController({
    mode: "readonly",
    layout: "layered",
    nodes: [
      { id: "n1", label: "One", type: "source" },
      { id: "n2", label: "Two", type: "output" },
    ],
    edges: [{ id: "e1", source: "n1", target: "n2" }],
  });
  assert.equal(ctrl.readOnly, true);
  assertNoOverlaps(ctrl.nodes);
  assert.ok(ctrl.getNode("n1").x < ctrl.getNode("n2").x);
});

// ---- 4. Multi-Node Selection & Node Resizing ----

test("multi-node selection supports additive select, selectNodes, selectInRect, clearSelection, and batch move", () => {
  const ctrl = new FlowController({
    nodes: [
      { id: "n1", label: "One", type: "source", x: 0, y: 0 },
      { id: "n2", label: "Two", type: "action", x: 240, y: 0 },
      { id: "n3", label: "Three", type: "output", x: 500, y: 200 },
    ],
    edges: [],
  });

  ctrl.selectNode("n1");
  assert.deepEqual([...ctrl.selectedNodeIds], ["n1"]);

  ctrl.selectNode("n2", { additive: true });
  assert.deepEqual([...ctrl.selectedNodeIds].sort(), ["n1", "n2"]);

  ctrl.selectNode("n1", { additive: true, toggle: true });
  assert.deepEqual([...ctrl.selectedNodeIds], ["n2"]);

  ctrl.selectNodes(["n1", "n3", "nonexistent"]);
  assert.deepEqual([...ctrl.selectedNodeIds].sort(), ["n1", "n3"]);

  // Marquee select with standard rect
  const inRect = ctrl.selectInRect({ x: -10, y: -10, width: 300, height: 120 });
  assert.deepEqual(inRect.sort(), ["n1", "n2"]);

  // Marquee select with negative width/height (dragged bottom-right -> top-left)
  const negRect = ctrl.selectInRect({ x: 700, y: 320, width: -250, height: -150 });
  assert.deepEqual(negRect, ["n3"]);

  // Batch move selected nodes + undo
  ctrl.selectNodes(["n1", "n2"]);
  assert.equal(ctrl.moveSelectedNodes(40, 60), true);
  assert.equal(ctrl.getNode("n1").x, 40);
  assert.equal(ctrl.getNode("n1").y, 60);
  assert.equal(ctrl.getNode("n2").x, 280);
  assert.equal(ctrl.getNode("n2").y, 60);
  assert.equal(ctrl.getNode("n3").x, 500); // untouched

  assert.equal(ctrl.undo(), true);
  assert.equal(ctrl.getNode("n1").x, 0);
  assert.equal(ctrl.getNode("n2").x, 240);

  ctrl.clearSelection();
  assert.equal(ctrl.selectedNodeIds.size, 0);
  assert.equal(ctrl.selected, null);
});

test("resizeNode clamps min/max dimensions, updates hitboxes, and supports undo/redo", () => {
  const ctrl = new FlowController({
    nodes: [{ id: "n1", label: "Resizable", type: "action", x: 100, y: 100 }],
    edges: [],
  });

  // Clamp below minimum
  const small = ctrl.resizeNode("n1", { width: 20, height: 10 });
  assert.deepEqual(small, { width: NODE.minWidth, height: NODE.minHeight });
  assert.equal(ctrl.getNode("n1").width, NODE.minWidth);
  assert.equal(ctrl.getNode("n1").height, NODE.minHeight);

  // Clamp above maximum
  const large = ctrl.resizeNode("n1", { width: 2000, height: 999 });
  assert.deepEqual(large, { width: NODE.maxWidth, height: NODE.maxHeight });

  // Normal resize
  const custom = ctrl.resizeNode("n1", { width: 260, height: 130 });
  assert.deepEqual(custom, { width: 260, height: 130 });

  // Resize handle hitbox responds to new size
  const vp = { x: 0, y: 0, zoom: 1 };
  const cornerHit = flowTarget(ctrl.nodes, vp, { x: 100 + 260, y: 100 + 130 }, false);
  assert.deepEqual(cornerHit, { kind: "resize", id: "n1" });

  // Read-only disables resize handle hitbox
  const roHit = flowTarget(ctrl.nodes, vp, { x: 100 + 260, y: 100 + 130 }, false, { readOnly: true });
  assert.deepEqual(roHit, { kind: "node", id: "n1" });

  assert.equal(ctrl.undo(), true);
  assert.equal(ctrl.getNode("n1").width, NODE.maxWidth);
  assert.equal(ctrl.redo(), true);
  assert.equal(ctrl.getNode("n1").width, 260);
});

// ---- 5. Search & Focus-on-Node ----

test("searchNodes finds matching nodes and focusNode centers viewport & expands collapsed groups", () => {
  const ctrl = new FlowController(sampleFlow());
  ctrl.collapseGroup("grp-core");
  assert.equal(ctrl.getVisibleGraph().hiddenNodeIds.has("indexer"), true);

  const matches = ctrl.searchNodes("vector");
  assert.deepEqual(matches.map(n => n.id), ["indexer"]);

  // Searching empty string yields no highlights
  assert.deepEqual(ctrl.searchNodes("   "), []);

  // Focusing a node inside a collapsed nested group expands its ancestors and centers it
  const vp = ctrl.focusNode("indexer", { width: 800, height: 600 });
  assert.ok(vp);
  assert.equal(ctrl.getGroup("grp-core").collapsed, false);
  assert.equal(ctrl.getGroup("grp-enrich").collapsed, false);

  const node = ctrl.getNode("indexer");
  const r = nodeRect(node);
  const centerOnScreen = screenPoint({ x: r.x + r.width / 2, y: r.y + r.height / 2 }, vp);
  assert.ok(Math.abs(centerOnScreen.x - 400) < 0.01);
  assert.ok(Math.abs(centerOnScreen.y - 300) < 0.01);
  assert.ok(ctrl.selectedNodeIds.has("indexer"));
});

// ---- 6. Portable JSON Graph Import / Export ----

test("exportGraphJson and importGraphJson round-trip losslessly", () => {
  const original = new FlowController(sampleFlow());
  original.resizeNode("indexer", { width: 240, height: 112 });
  original.collapseGroup("grp-enrich");

  const json = original.exportGraphJson();
  const parsed = JSON.parse(json);
  assert.equal(parsed.schema_version, FLOW_SCHEMA_VERSION);
  assert.equal(parsed.type, "flow");
  assert.equal(parsed.nodes.length, 6);
  assert.equal(parsed.edges.length, 6);
  assert.equal(parsed.groups.length, 2);

  const restored = new FlowController();
  const res = restored.importGraphJson(json);
  assert.equal(res.ok, true);
  assert.deepEqual(res.errors, []);
  assert.equal(restored.nodes.length, 6);
  assert.equal(restored.edges.length, 6);
  assert.equal(restored.groups.length, 2);
  assert.equal(restored.getNode("indexer").width, 240);
  assert.equal(restored.getNode("indexer").height, 112);
  assert.equal(restored.getNode("indexer").duration, 95);
  assert.equal(restored.getNode("indexer").parentId, "grp-enrich");
  assert.equal(restored.getGroup("grp-enrich").collapsed, true);
});

test("importGraphJson rejects malformed, unsafe, or invalid graphs without corrupting state", () => {
  const ctrl = new FlowController(sampleFlow());
  const baseline = ctrl.exportGraphJson();

  // 1. Malformed JSON
  const badJson = ctrl.importGraphJson("{not valid json");
  assert.equal(badJson.ok, false);
  assert.equal(badJson.errors[0].code, "INVALID_JSON");

  // 2. Prototype pollution via raw JSON string
  const protoJson = ctrl.importGraphJson('{"__proto__":{"polluted":true},"nodes":[],"edges":[]}');
  assert.equal(protoJson.ok, false);
  assert.equal(protoJson.errors[0].code, "RESERVED_KEY");

  // 3. Unsupported schema_version
  const badVer = validateGraphJson({ schema_version: 99, nodes: [], edges: [] });
  assert.equal(badVer.ok, false);
  assert.equal(badVer.errors[0].code, "UNSUPPORTED_SCHEMA_VERSION");

  // 4. Self-loop & invalid edge into source
  const badEdges = validateGraphJson({
    nodes: [
      { id: "s", label: "S", type: "source", x: 0, y: 0 },
      { id: "a", label: "A", type: "action", x: 200, y: 0 },
    ],
    edges: [
      { id: "e1", source: "a", target: "a" },
      { id: "e2", source: "a", target: "s" },
    ],
  });
  assert.equal(badEdges.ok, false);
  assert.equal(badEdges.errors.length, 2);
  assert.ok(badEdges.errors.every(e => e.code === "INVALID_EDGE"));

  // 5. Missing group ref & cyclic group parentId
  const badGroups = validateGraphJson({
    groups: [
      { id: "g1", label: "G1", parentId: "g2" },
      { id: "g2", label: "G2", parentId: "g1" },
    ],
    nodes: [{ id: "n1", label: "N1", type: "action", parentId: "missing-group", x: 0, y: 0 }],
    edges: [],
  });
  assert.equal(badGroups.ok, false);
  assert.ok(badGroups.errors.some(e => e.code === "GROUP_CYCLE"));
  assert.ok(badGroups.errors.some(e => e.code === "INVALID_GROUP_REF"));

  // 6. Manual layout missing coords
  const badManual = validateGraphJson({
    layout: "manual",
    nodes: [{ id: "n1", label: "No Coords", type: "action" }],
    edges: [],
  });
  assert.equal(badManual.ok, false);
  assert.equal(badManual.errors[0].code, "INVALID_FIELD");

  // Existing state was untouched by all rejected imports
  assert.equal(ctrl.exportGraphJson(), baseline);
});

// ---- 7. Dependency & Critical-Path Highlighting ----

test("getDependencies computes upstream and downstream nodes/edges cleanly (including cycles)", () => {
  const ctrl = new FlowController(sampleFlow());
  const deps = ctrl.getDependencies("router");

  assert.deepEqual([...deps.upstreamNodeIds].sort(), ["auth", "ingress"]);
  assert.deepEqual([...deps.downstreamNodeIds].sort(), ["cache", "indexer", "respond"]);
  assert.deepEqual([...deps.upstreamEdgeIds].sort(), ["e-auth-router", "e-ingress-auth"]);
  assert.deepEqual(
    [...deps.downstreamEdgeIds].sort(),
    ["e-cache-respond", "e-indexer-respond", "e-router-cache", "e-router-indexer"],
  );

  // Cycle safety
  const cyclicDeps = computeDependencies(
    [
      { id: "a", type: "action" },
      { id: "b", type: "action" },
      { id: "c", type: "action" },
    ],
    [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "b", target: "c" },
      { id: "e3", source: "c", target: "a" },
    ],
    "b",
  );
  assert.deepEqual([...cyclicDeps.upstreamNodeIds].sort(), ["a", "c"]);
  assert.deepEqual([...cyclicDeps.downstreamNodeIds].sort(), ["a", "c"]);
});

test("computeCriticalPath identifies longest path via duration, weight, or hop count and toggles highlight mode", () => {
  // Duration-based critical path in sampleFlow:
  // ingress(12) -> auth(18) -> router(8) -> indexer(95) -> respond(10) = 143
  // vs cache branch: 12 + 18 + 8 + 6 + 10 = 54
  const ctrl = new FlowController(sampleFlow());
  const cp = ctrl.computeCriticalPath();
  assert.equal(cp.metric, "duration");
  assert.equal(cp.totalWeight, 143);
  assert.deepEqual(cp.nodeIds, ["ingress", "auth", "router", "indexer", "respond"]);
  assert.deepEqual(cp.edgeIds, [
    "e-ingress-auth",
    "e-auth-router",
    "e-router-indexer",
    "e-indexer-respond",
  ]);
  assert.equal(cp.hasCycles, false);

  // Weight-based critical path
  const weighted = computeCriticalPath(
    [
      { id: "s", weight: 2 },
      { id: "fast", weight: 3 },
      { id: "slow", weight: 20 },
      { id: "e", weight: 5 },
    ],
    [
      { id: "e1", source: "s", target: "fast" },
      { id: "e2", source: "fast", target: "e" },
      { id: "e3", source: "s", target: "slow" },
      { id: "e4", source: "slow", target: "e" },
    ],
  );
  assert.equal(weighted.metric, "weight");
  assert.equal(weighted.totalWeight, 27);
  assert.deepEqual(weighted.nodeIds, ["s", "slow", "e"]);

  // Unweighted hop-count critical path
  const hops = computeCriticalPath(
    [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }],
    [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "b", target: "c" },
      { id: "e3", source: "c", target: "d" },
      { id: "e4", source: "a", target: "d" },
    ],
  );
  assert.equal(hops.metric, "hops");
  assert.equal(hops.totalWeight, 4);
  assert.deepEqual(hops.nodeIds, ["a", "b", "c", "d"]);

  // Toggleable highlight modes on FlowController
  assert.equal(ctrl.highlightMode, "none");
  ctrl.toggleCriticalPath();
  assert.equal(ctrl.highlightMode, "critical-path");
  const cpState = ctrl.getHighlightState();
  assert.equal(cpState.active, true);
  assert.equal(cpState.criticalNodeIds.has("indexer"), true);
  assert.equal(cpState.criticalNodeIds.has("cache"), false);

  ctrl.selectNode("router");
  ctrl.toggleDependencyHighlight();
  assert.equal(ctrl.highlightMode, "dependencies");
  const depState = ctrl.getHighlightState();
  assert.equal(depState.upstreamNodeIds.has("auth"), true);
  assert.equal(depState.downstreamNodeIds.has("indexer"), true);

  ctrl.toggleDependencyHighlight();
  assert.equal(ctrl.highlightMode, "none");
  assert.equal(ctrl.getHighlightState().active, false);
});

test("hitEdge detects clicks along both LR and TB bezier curves", () => {
  const nodes = [
    { id: "a", type: "source", x: 0, y: 0 },
    { id: "b", type: "output", x: 0, y: 240 },
  ];
  const edges = [{ id: "e1", source: "a", target: "b" }];
  const vp = { x: 0, y: 0, zoom: 1 };
  // Midpoint between bottom of a (90, 86) and top of b (90, 240) is (90, 163)
  assert.equal(hitEdge(nodes, edges, vp, { x: 90, y: 163 }, 10, "TB"), "e1");
  assert.equal(hitEdge(nodes, edges, vp, { x: 300, y: 300 }, 10, "TB"), null);
});

// ---- 8. GPUI FlowGraphController & FlowGraph Render Smoke Test ----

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

globalThis.__FLOW_TEST_ENV__ = mockEnv;

function makeNode(tag, initialId = null) {
  const node = { __tag: tag, __id: initialId, __children: [], __attrs: {}, __handlers: {} };
  const proxy = new Proxy(node, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "id") return v => { target.__id = v; return proxy; };
      if (prop === "child") return c => { if (c != null) target.__children.push(c); return proxy; };
      if (prop === "children") return list => { if (Array.isArray(list)) for (const c of list) if (c != null) target.__children.push(c); return proxy; };
      if (prop === "when") return (cond, fn) => (cond ? fn(proxy) : proxy);
      if (typeof prop === "string" && prop.startsWith("on_")) {
        return (...args) => { target.__handlers[prop] = args[args.length - 1]; return proxy; };
      }
      return (...args) => { target.__attrs[prop] = args.length <= 1 ? args[0] : args; return proxy; };
    },
  });
  return proxy;
}

globalThis.__FLOW_MAKE_NODE__ = makeNode;
globalThis.window = {
  paint_path: (pathData, color) => makeNode("paint_path", null),
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (["gpui-kit", "gpui-base", "herdr"].includes(specifier)) {
      return { url: `virtual-flow:${specifier}`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "virtual-flow:gpui-kit") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          const mk = globalThis.__FLOW_MAKE_NODE__;
          export class View {}
          export const div = () => mk("div");
          export const svg = p => mk("svg", p);
          export class PathBuilder {
            static stroke() { return new PathBuilder(); }
            static fill() { return new PathBuilder(); }
            move_to() { return this; }
            line_to() { return this; }
            cubic_bezier_to() { return this; }
            dash_array() { return this; }
            close() { return this; }
            build() { return { built: true }; }
          }
        `,
      };
    }
    if (url === "virtual-flow:gpui-base") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          const mk = globalThis.__FLOW_MAKE_NODE__;
          export const h_flex = () => mk("h_flex");
          export const v_flex = () => mk("v_flex");
          export const Button = { new: id => mk("button", id) };
          export const Input = { new: state => mk("input", state?.id ?? null) };
          export const Progress = { new: id => mk("progress", id) };
          export const ProgressTrack = { new: () => mk("progress-track") };
          export const ProgressIndicator = { new: () => mk("progress-indicator") };
          export class InputState {
            static new(opts) { return new InputState(opts); }
            constructor(opts = {}) { this._v = ""; this._h = {}; this.released = false; this.opts = opts; }
            on(e, fn) { this._h[e] = fn; }
            value() { return this._v; }
            set_value(v) { this._v = String(v ?? ""); }
            focus() {}
            release() { this.released = true; }
          }
        `,
      };
    }
    if (url === "virtual-flow:herdr") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          const env = globalThis.__FLOW_TEST_ENV__;
          export const theme = () => env.theme;
          export const settings = () => ({ zoom: env.zoom });
          export const checking = () => env.checking;
          export const shared = key => env.sharedStore.get(key);
          export const setShared = (key, val) => env.sharedStore.set(key, val);
        `,
      };
    }
    return nextLoad(url, context);
  },
});

function collectIds(el, out = new Set()) {
  if (!el || typeof el !== "object") return out;
  if (el.__id) out.add(el.__id);
  for (const c of el.__children ?? []) collectIds(c, out);
  return out;
}

test("FlowGraphController renders interactive vs read-only chrome, opt-in scopeUI, and disposes handles on close", async () => {
  const { FlowGraphController, FlowGraph } = await import("../ui/flow.js");
  assert.equal(typeof FlowGraph, "function");

  const released = [];
  const fakeCx = {
    notify() {},
    stop_propagation() {},
    focus_handle() {
      return { focus() {}, release() { released.push("focus"); } };
    },
  };

  // Interactive instance (expose: false by default)
  mockEnv.sharedStore.clear();
  const editCtrl = new FlowGraphController();
  editCtrl.init({ id: "pipe-edit", ...sampleFlow() }, fakeCx);
  const editTree = editCtrl.render(fakeCx);
  const editIds = collectIds(editTree);
  assert.ok(editIds.has("pipe-edit-canvas"));
  assert.ok(editIds.has("pipe-edit-add-action"));
  assert.ok(editIds.has("pipe-edit-layout-lr"));
  assert.ok(editIds.has("pipe-edit-layout-tb"));
  assert.ok(editIds.has("pipe-edit-critical"));
  assert.ok(editIds.has("pipe-edit-deps"));
  assert.equal(mockEnv.sharedStore.size, 0); // opt-in scopeUI is off by default

  // Read-only instance with opt-in expose: true
  const roCtrl = new FlowGraphController();
  roCtrl.init({ id: "pipe-ro", ...sampleFlow(), mode: "readonly", expose: true }, fakeCx);
  const roTree = roCtrl.render(fakeCx);
  const roIds = collectIds(roTree);
  assert.ok(roIds.has("pipe-ro-canvas"));
  assert.ok(roIds.has("pipe-ro-critical"));
  assert.ok(roIds.has("pipe-ro-deps"));
  assert.equal(roIds.has("pipe-ro-add-action"), false);
  assert.equal(roIds.has("pipe-ro-layout-lr"), false);
  assert.equal(roIds.has("pipe-ro-undo"), false);

  const published = mockEnv.sharedStore.get("workbench.ui.herdr-ui.flow.pipe-ro");
  assert.ok(published);
  assert.equal(published.state.mounted, true);
  assert.equal(published.state.read_only, true);
  assert.equal(published.state.node_count, 6);

  // Close disposes retained handles and marks unmounted
  roCtrl.close();
  assert.equal(released.length, 1);
  assert.equal(roCtrl.searchInput.released, true);
  assert.equal(roCtrl.labelInput.released, true);
  assert.equal(
    mockEnv.sharedStore.get("workbench.ui.herdr-ui.flow.pipe-ro").state.mounted,
    false,
  );
  editCtrl.close();
});

test("computeCriticalPath handles cycles safely without hanging", () => {
  const cp = computeCriticalPath(
    [
      { id: "a", duration: 10 },
      { id: "b", duration: 25 },
      { id: "c", duration: 15 },
    ],
    [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "b", target: "c" },
      { id: "e3", source: "c", target: "a" },
    ],
  );
  assert.equal(cp.hasCycles, true);
  assert.equal(cp.metric, "duration");
  assert.equal(cp.totalWeight, 50);
  assert.deepEqual(cp.nodeIds, ["a", "b", "c"]);
});

test("FlowGraphController responsive width & keyboard shortcuts respect readOnly mode", async () => {
  const { FlowGraphController } = await import("../ui/flow.js");
  const fakeCx = {
    notify() {},
    stop_propagation() {},
    focus_handle() {
      return { focus() {}, release() {} };
    },
  };

  const ctrl = new FlowGraphController();
  ctrl.init({ id: "resp-flow", ...sampleFlow(), readOnly: true }, fakeCx);

  // At 360px logical width, minimap auto-hides so canvas stays unobstructed
  ctrl.containerWidth = 360;
  let ids = collectIds(ctrl.render(fakeCx));
  assert.equal(ids.has("resp-flow-minimap"), false);

  // At 680px logical width, minimap renders
  ctrl.containerWidth = 680;
  ids = collectIds(ctrl.render(fakeCx));
  assert.ok(ids.has("resp-flow-minimap"));

  // Keyboard 'c' toggles critical path, 'n' & 'delete' do not mutate in readOnly mode
  const initialCount = ctrl.model.nodes.length;
  ctrl.key({ key: "c", modifiers: {} }, fakeCx);
  assert.equal(ctrl.model.highlightMode, "critical-path");
  ctrl.key({ key: "n", modifiers: {} }, fakeCx);
  assert.equal(ctrl.model.nodes.length, initialCount);
  ctrl.model.selectNode("ingress");
  ctrl.key({ key: "delete", modifiers: {} }, fakeCx);
  assert.equal(ctrl.model.nodes.length, initialCount);

  // Arrow keys pan canvas in readOnly mode instead of moving selected node
  const origNodeX = ctrl.model.getNode("ingress").x;
  const origVpX = ctrl.model.viewport.x;
  ctrl.key({ key: "right", modifiers: {} }, fakeCx);
  assert.equal(ctrl.model.getNode("ingress").x, origNodeX);
  assert.ok(ctrl.model.viewport.x > origVpX);

  ctrl.close();
});
