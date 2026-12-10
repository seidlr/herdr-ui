import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

import {
  ARTIFACT_SCHEMA_VERSION,
  ALLOWLISTED_BLOCK_TYPES,
  ArtifactValidationError,
  ArtifactController,
  validateArtifact,
  validateArtifactDocument,
  parseArtifact,
  resolveResponsiveTier,
  resolveMetricsColumns,
  resolveMasterDetailMode,
  resolveDashboardLayout,
  parseMarkdownBlocks,
  parseMarkdownInline,
  evaluateVisibleWhen,
} from "../ui/artifact-model.js";

function perfReportDoc() {
  return {
    schema_version: 1,
    id: "perf-pooling-analysis",
    title: "Connection Pooling Performance Analysis",
    subtitle: "Before/after rollout across eu-central-1 services",
    kind: "report",
    updated_at: "2026-12-09T15:00:00Z",
    author: { name: "Perf Investigator", role: "agent" },
    source: {
      mode: "snapshot",
      label: "Prometheus 15m window",
      updated_at: "2026-12-09T15:00:00Z",
    },
    datasets: {
      services: [
        {
          id: "svc-gateway",
          name: "Edge Gateway",
          status: "healthy",
          p95_ms: 42,
          delta: "-31%",
          trend: [64, 61, 55, 48, 44, 42],
        },
        {
          id: "svc-indexer",
          name: "Search Indexer",
          status: "degraded",
          p95_ms: 142,
          delta: "-18%",
          trend: [174, 170, 162, 155, 146, 142],
        },
        {
          id: "svc-billing",
          name: "Billing Worker",
          status: "healthy",
          p95_ms: 68,
          delta: "-24%",
          trend: [90, 88, 82, 74, 70, 68],
        },
      ],
    },
    links: [
      {
        id: "table-highlights-flow",
        source_block: "svc-table",
        event: "select_row",
        target_block: "request-flow",
        action: "select",
        field_map: { id: "id" },
      },
      {
        id: "table-filters-chart",
        source_block: "svc-table",
        event: "select_row",
        target_block: "latency-chart",
        action: "filter",
        field_map: { id: "id" },
      },
    ],
    blocks: [
      {
        id: "summary",
        type: "markdown",
        content:
          "Enabling HTTP/2 keep-alive pooling cut **P95 latency by 23%** across core services. `Search Indexer` remains elevated.",
      },
      {
        id: "headline-kpis",
        type: "metrics",
        columns: 2,
        items: [
          {
            id: "kpi-p95",
            title: "Fleet P95 Latency",
            value: "142 ms",
            comparison: "-23%",
            tone: "success",
            badge: "Improved",
          },
          {
            id: "kpi-err",
            title: "Error Rate",
            value: "0.08%",
            comparison: "-0.04%",
            tone: "info",
            badge: "Within SLO",
          },
        ],
      },
      {
        id: "latency-chart",
        type: "chart",
        title: "Latency Breakdown by Service",
        kind: "plot",
        chart_type: "horizontal",
        dataset: "services",
        x_key: "name",
        series: [{ id: "p95_ms", name: "P95 Latency", color: "ansi4" }],
        unit: " ms",
        reference_lines: [{ value: 120, label: "SLO Budget", color: "ansi3" }],
        height: 220,
      },
      {
        id: "svc-table",
        type: "table",
        title: "Service Breakdown",
        dataset: "services",
        columns: [
          { key: "name", label: "Service", width: 150 },
          { key: "status", label: "Status", type: "status", width: 95 },
          { key: "p95_ms", label: "P95 (ms)", type: "number", width: 80, aggregate: "avg" },
          {
            key: "trend",
            label: "Trend",
            type: "sparkline",
            width: 100,
            sparkline: { type: "area" },
          },
        ],
        status_filters: ["all", "healthy", "degraded"],
        selectable: true,
        exportable: true,
      },
      {
        id: "request-flow",
        type: "flow",
        title: "Request Path",
        mode: "readonly",
        layout: "layered",
        nodes: [
          { id: "svc-gateway", label: "Edge Gateway", type: "source", status: "done" },
          { id: "svc-indexer", label: "Search Indexer", type: "action", status: "blocked" },
          { id: "svc-billing", label: "Billing Worker", type: "output", status: "done" },
        ],
        edges: [
          { id: "e-gw-idx", source: "svc-gateway", target: "svc-indexer", label: "142 ms" },
          { id: "e-gw-bill", source: "svc-gateway", target: "svc-billing", label: "68 ms" },
        ],
        highlight_path: ["svc-gateway", "svc-indexer"],
      },
    ],
  };
}

function councilApprovalDoc() {
  return {
    schema_version: 1,
    id: "council-chart-engine-review",
    title: "Council Review: Shared Chart Engine",
    kind: "comparison",
    updated_at: "2026-12-09T15:10:00Z",
    source: { mode: "snapshot", label: "Small Council Round 2" },
    blocks: [
      {
        id: "decision-tabs",
        type: "tabs",
        variant: "pill",
        default_tab: "compare",
        tabs: [
          {
            id: "compare",
            label: "Comparison",
            icon: "layers",
            blocks: [
              {
                id: "engine-comparison",
                type: "comparison",
                title: "Chart Implementation Strategy",
                recommended_option_id: "shared-engine",
                highlight_disagreements: true,
                options: [
                  { id: "shared-engine", label: "Extend Shared Plot Engine" },
                  { id: "per-chart", label: "Separate Widget Per Chart" },
                ],
                criteria: [
                  { id: "consistency", label: "Shared Inspection & Theme" },
                  { id: "maintenance", label: "Maintenance Cost" },
                ],
                cells: [
                  {
                    option_id: "shared-engine",
                    criterion_id: "consistency",
                    value: "High",
                    score: 96,
                    tone: "success",
                    evidence: "Unified axis, tooltip, keyboard nav, and Widget API.",
                  },
                  {
                    option_id: "per-chart",
                    criterion_id: "consistency",
                    value: "Low",
                    score: 45,
                    tone: "error",
                  },
                  {
                    option_id: "shared-engine",
                    criterion_id: "maintenance",
                    value: "Low",
                    score: 90,
                    tone: "success",
                  },
                  {
                    option_id: "per-chart",
                    criterion_id: "maintenance",
                    value: "High",
                    score: 40,
                    tone: "warning",
                  },
                ],
              },
            ],
          },
          {
            id: "signoff",
            label: "Approval",
            icon: "check",
            blocks: [
              {
                id: "prereq-checklist",
                type: "checklist",
                title: "Readiness Checklist",
                items: [
                  { id: "chk-tests", label: "Pure-JS plot-model unit tests pass", checked: true },
                  { id: "chk-width", label: "Verified at 340 px right-panel width", checked: false },
                ],
              },
              {
                id: "approval-form",
                type: "form",
                title: "Sign-Off Decision",
                mode: "review",
                submit_label: "Record Decision",
                fields: [
                  {
                    id: "target_env",
                    type: "select",
                    label: "Target Environment",
                    value: "staging",
                    options: [
                      { value: "staging", label: "Staging" },
                      { value: "prod", label: "Production" },
                    ],
                    rules: { required: true, oneOf: ["staging", "prod"] },
                  },
                  {
                    id: "change_ticket",
                    type: "text",
                    label: "Change Ticket",
                    placeholder: "CHG-1234",
                    visible_when: { field: "target_env", equals: "prod" },
                    rules: { required: "Ticket required for production.", pattern: "^CHG-[0-9]+$" },
                  },
                  {
                    id: "confirmed",
                    type: "checkbox",
                    label: "I reviewed the benchmark deltas",
                    value: false,
                    rules: { required: "Confirmation is required." },
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// 1. Constants & Valid Schema Examples
// ---------------------------------------------------------------------------

test("exports schema version 1 and all 13 allowlisted block types", () => {
  assert.equal(ARTIFACT_SCHEMA_VERSION, 1);
  assert.deepEqual([...ALLOWLISTED_BLOCK_TYPES], [
    "markdown",
    "image",
    "metrics",
    "table",
    "tree_grid",
    "chart",
    "comparison",
    "flow",
    "checklist",
    "form",
    "tabs",
    "master_detail",
    "dashboard",
  ]);
});

test("validates both full docs/SCHEMA.md examples cleanly", () => {
  const r1 = validateArtifactDocument(perfReportDoc());
  assert.equal(r1.ok, true);
  assert.equal(r1.valid, true);
  assert.equal(r1.errors.length, 0);
  assert.equal(r1.warnings.length, 0);
  assert.ok(r1.artifact && r1.normalized === r1.artifact);

  const r2 = validateArtifact(JSON.stringify(councilApprovalDoc()));
  assert.equal(r2.ok, true);
  assert.equal(r2.errors.length, 0);
  assert.equal(r2.warnings.length, 0);
});

test("validates remaining block types: image, tree_grid, time_series, sparkline, master_detail, dashboard", () => {
  const doc = {
    schema_version: 1,
    id: "full-catalog",
    title: "Full Block Catalog",
    blocks: [
      {
        id: "main-dash",
        type: "dashboard",
        preset: "kpi_top",
        gap: 12,
        blocks: [
          {
            id: "shot",
            type: "image",
            src: "artifacts/assets/flamegraph-p95.png",
            alt: "CPU flamegraph",
            caption: "2m capture",
            max_height: 280,
            span: 2,
          },
          {
            id: "agent-tree",
            type: "tree_grid",
            title: "Execution Tree",
            columns: [
              { key: "name", label: "Agent", width: 160 },
              { key: "status", label: "Status", type: "status", width: 90 },
            ],
            nodes: [
              {
                id: "coord",
                cells: { name: "coordinator", status: "running" },
                expanded: true,
                children: [{ id: "docs", cells: { name: "docs", status: "done" } }],
              },
            ],
          },
          {
            id: "ts-chart",
            type: "chart",
            kind: "time_series",
            default_mode: "area",
            ranges: [5, 15, 60],
            default_range: 15,
            series: [{ id: "p95", name: "P95", color: "ansi4" }],
            data: [
              { time: 1765295100000, p95: 184 },
              { time: 1765295400000, p95: 142 },
            ],
          },
          {
            id: "spark-chart",
            type: "chart",
            kind: "sparkline",
            chart_type: "area",
            values: [10, 14, 12, 18],
            height: 44,
          },
          {
            id: "md-panel",
            type: "master_detail",
            split_ratio: 0.55,
            master_block_id: "agent-tree",
            detail: {
              title_field: "name",
              status_field: "status",
              fields: [{ key: "status", label: "Status" }],
            },
          },
        ],
      },
    ],
  };

  const res = validateArtifact(doc);
  assert.equal(res.ok, true, JSON.stringify(res.errors));
  assert.equal(res.errors.length, 0);
});

// ---------------------------------------------------------------------------
// 2. Security Invariants (Prototype Pollution, Executable Code, Unsafe Paths)
// ---------------------------------------------------------------------------

test("rejects prototype pollution keys (__proto__, constructor, prototype)", () => {
  const poisonedJson = JSON.stringify({
    schema_version: 1,
    id: "bad-proto",
    title: "Poisoned",
    blocks: [{ id: "m1", type: "markdown", content: "hello" }],
    metadata: { ok: true },
  }).replace('"ok":true', '"__proto__":{"polluted":true}');

  const r1 = validateArtifact(poisonedJson);
  assert.equal(r1.ok, false);
  assert.ok(r1.errors.some(e => e.code === "RESERVED_KEY" && e.path === "#/metadata/__proto__"));

  const r2 = validateArtifact({
    schema_version: 1,
    id: "bad-ctor",
    title: "Poisoned",
    blocks: [{ id: "m1", type: "markdown", content: "hi" }],
    metadata: { constructor: { prototype: {} } },
  });
  assert.equal(r2.ok, false);
  assert.ok(r2.errors.some(e => e.code === "RESERVED_KEY"));
});

test("rejects functions, event handlers, script tags, and javascript: URIs", () => {
  // Function in document
  const rFn = validateArtifact({
    schema_version: 1,
    id: "fn-doc",
    title: "Fn Doc",
    blocks: [{ id: "m1", type: "markdown", content: "hi" }],
    metadata: { run: () => "boom" },
  });
  assert.equal(rFn.ok, false);
  assert.ok(rFn.errors.some(e => e.code === "UNSAFE_SCRIPT"));

  // Disallowed event handler property on block
  const rHandler = validateArtifact({
    schema_version: 1,
    id: "handler-doc",
    title: "Handler",
    blocks: [{ id: "m1", type: "markdown", content: "ok", onClick: "alert(1)" }],
  });
  assert.equal(rHandler.ok, false);
  assert.ok(rHandler.errors.some(e => e.code === "UNSAFE_SCRIPT" && e.path === "#/blocks/0/onClick"));

  // Raw <script> tag and javascript: link in markdown
  const rScript = validateArtifact({
    schema_version: 1,
    id: "xss-doc",
    title: "XSS",
    blocks: [{ id: "m1", type: "markdown", content: "Hello <script>alert(1)</script>" }],
  });
  assert.equal(rScript.ok, false);
  assert.ok(rScript.errors.some(e => e.code === "UNSAFE_SCRIPT"));

  const rJsLink = validateArtifact({
    schema_version: 1,
    id: "js-link",
    title: "JS Link",
    blocks: [{ id: "m1", type: "markdown", content: "Click [here](javascript:alert(1))" }],
  });
  assert.equal(rJsLink.ok, false);
  assert.ok(rJsLink.errors.some(e => e.code === "UNSAFE_SCRIPT"));

  // Fenced code blocks discussing <script> remain allowed
  const rSafeCode = validateArtifact({
    schema_version: 1,
    id: "safe-code",
    title: "Safe Code",
    blocks: [
      {
        id: "m1",
        type: "markdown",
        content: "Example:\n```html\n<script>console.log('example')</script>\n```",
      },
    ],
  });
  assert.equal(rSafeCode.ok, true, JSON.stringify(rSafeCode.errors));
});

test("rejects unsafe image paths (traversal, absolute, file://, http://, javascript:)", () => {
  const badPaths = [
    "../secret.png",
    "assets/../../etc/passwd",
    "/etc/passwd",
    "file:///tmp/a.png",
    "https://evil.example/x.png",
    "javascript:alert(1)",
  ];
  for (const src of badPaths) {
    const res = validateArtifact({
      schema_version: 1,
      id: "img-test",
      title: "Img",
      blocks: [{ id: "img1", type: "image", src, alt: "desc" }],
    });
    assert.equal(res.ok, false, `Expected ${src} to fail`);
    assert.ok(
      res.errors.some(e => e.code === "UNSAFE_ASSET_PATH" || e.code === "UNSAFE_SCRIPT"),
      `Unexpected error codes for ${src}: ${JSON.stringify(res.errors)}`,
    );
  }

  // Explicit allowRemoteImageUrls allows https:// only
  const allowedRemote = validateArtifact(
    {
      schema_version: 1,
      id: "img-remote",
      title: "Img",
      blocks: [{ id: "img1", type: "image", src: "https://cdn.example/a.png", alt: "ok" }],
    },
    { allowRemoteImageUrls: true },
  );
  assert.equal(allowedRemote.ok, true);
});

// ---------------------------------------------------------------------------
// 3. Structural Validation, Unknown Block Fallbacks & Cycle Detection
// ---------------------------------------------------------------------------

test("handles unknown block types with safe fallback in default mode and rejects in strict mode", () => {
  const doc = {
    schema_version: 1,
    id: "future-artifact",
    title: "Future Widget",
    blocks: [
      {
        id: "future-1",
        type: "quantum_3d_canvas",
        title: "Future Block",
        fallback_text: "Upgrade herdr-ui to view 3D canvas.",
        qubits: 42,
      },
    ],
  };

  const safe = validateArtifact(doc, { allowUnknownBlocks: true });
  assert.equal(safe.ok, true);
  assert.equal(safe.warnings.length, 1);
  assert.equal(safe.warnings[0].code, "UNKNOWN_BLOCK_TYPE");
  assert.equal(safe.warnings[0].severity, "warning");
  assert.equal(safe.normalized.blocks[0].kind, "unknown_block_fallback");
  assert.equal(safe.normalized.blocks[0].original_type, "quantum_3d_canvas");
  assert.equal(safe.normalized.blocks[0].raw.qubits, 42);

  const strict = validateArtifact(doc, { strict: true });
  assert.equal(strict.ok, false);
  assert.equal(strict.errors[0].code, "UNKNOWN_BLOCK_TYPE");
  assert.equal(strict.errors[0].path, "#/blocks/0/type");

  assert.throws(() => parseArtifact(doc, { strict: true }), ArtifactValidationError);
});

test("rejects unsupported schema version, duplicate IDs, missing dataset, nesting depth, and size limits", () => {
  // Unsupported schema version
  const badVer = validateArtifact({
    schema_version: 2,
    id: "v2",
    title: "V2",
    blocks: [{ id: "b1", type: "markdown", content: "x" }],
  });
  assert.ok(badVer.errors.some(e => e.code === "UNSUPPORTED_SCHEMA_VERSION"));

  // Duplicate block ID across nested containers
  const dupId = validateArtifact({
    schema_version: 1,
    id: "dup",
    title: "Dup",
    blocks: [
      { id: "same", type: "markdown", content: "a" },
      {
        id: "dash",
        type: "dashboard",
        blocks: [{ id: "same", type: "markdown", content: "b" }],
      },
    ],
  });
  assert.ok(dupId.errors.some(e => e.code === "DUPLICATE_BLOCK_ID" && e.path === "#/blocks/1/blocks/0/id"));

  // Missing dataset ref
  const badDs = validateArtifact({
    schema_version: 1,
    id: "ds",
    title: "Missing DS",
    blocks: [
      {
        id: "t1",
        type: "table",
        dataset: "does_not_exist",
        columns: [{ key: "name", label: "Name" }],
      },
    ],
  });
  assert.ok(badDs.errors.some(e => e.code === "INVALID_DATASET_REF"));

  // Nesting depth exceeded
  const deep = validateArtifact(
    {
      schema_version: 1,
      id: "deep",
      title: "Deep",
      blocks: [
        {
          id: "d1",
          type: "dashboard",
          blocks: [
            {
              id: "d2",
              type: "dashboard",
              blocks: [{ id: "m1", type: "markdown", content: "too deep" }],
            },
          ],
        },
      ],
    },
    { maxDepth: 2 },
  );
  assert.ok(deep.errors.some(e => e.code === "NESTING_DEPTH_EXCEEDED"));

  // Plot record size limit (> 400)
  const bigPlot = validateArtifact({
    schema_version: 1,
    id: "big-plot",
    title: "Big Plot",
    blocks: [
      {
        id: "p1",
        type: "chart",
        kind: "plot",
        chart_type: "bar",
        data: Array.from({ length: 401 }, (_, i) => ({ x: `k${i}`, y: i })),
      },
    ],
  });
  assert.ok(bigPlot.errors.some(e => e.code === "SIZE_LIMIT_EXCEEDED"));
});

test("validates flow edge rules and rejects cyclic cross-block links", () => {
  const badFlow = validateArtifact({
    schema_version: 1,
    id: "bad-flow",
    title: "Bad Flow",
    blocks: [
      {
        id: "f1",
        type: "flow",
        layout: "manual",
        nodes: [
          { id: "src", label: "Source", type: "source" }, // missing x, y for manual!
          { id: "out", label: "Output", type: "output", x: 10, y: 20 },
        ],
        edges: [
          { id: "e1", source: "out", target: "src" }, // out of output & into source!
          { id: "e2", source: "out", target: "out" }, // self-loop!
        ],
      },
    ],
  });
  assert.equal(badFlow.ok, false);
  assert.ok(badFlow.errors.length >= 3);

  // Cyclic links: A -> B -> A
  const cyclic = validateArtifact({
    schema_version: 1,
    id: "cyclic-links",
    title: "Cyclic",
    datasets: { rows: [{ id: "r1", name: "Row 1" }] },
    links: [
      { id: "l1", source_block: "t1", event: "select_row", target_block: "t2", action: "select" },
      { id: "l2", source_block: "t2", event: "select_row", target_block: "t1", action: "select" },
    ],
    blocks: [
      { id: "t1", type: "table", dataset: "rows", columns: [{ key: "name", label: "Name" }] },
      { id: "t2", type: "table", dataset: "rows", columns: [{ key: "name", label: "Name" }] },
    ],
  });
  assert.equal(cyclic.ok, false);
  assert.ok(cyclic.errors.some(e => e.code === "INVALID_LINK_TARGET" && e.message.includes("cycle")));
});

// ---------------------------------------------------------------------------
// 4. ArtifactController: Links, Checklist, Tabs, Form, MasterDetail, Async States
// ---------------------------------------------------------------------------

test("ArtifactController propagates cross-block links and supports clearing filters", () => {
  const ctrl = new ArtifactController({ id: "perf-1", document: perfReportDoc() });
  assert.equal(ctrl.validation.ok, true);
  assert.equal(ctrl.getFilteredRows("latency-chart").length, 3);

  const sel = ctrl.selectBlockItems("svc-table", ["svc-indexer"]);
  assert.equal(sel.ok, true);
  assert.equal(sel.propagated.length, 2);

  // Flow received selection
  assert.deepEqual(ctrl.getBlockState("request-flow").selected_node_ids, ["svc-indexer"]);
  // Chart received filter
  const filteredChart = ctrl.getFilteredRows("latency-chart");
  assert.equal(filteredChart.length, 1);
  assert.equal(filteredChart[0].id, "svc-indexer");
  assert.equal(ctrl.getActiveLinksForBlock("latency-chart").length, 1);

  // Clear single link
  ctrl.clearLinks("table-filters-chart");
  assert.equal(ctrl.getFilteredRows("latency-chart").length, 3);
  assert.equal(ctrl.getActiveLinksForBlock("latency-chart").length, 0);
  assert.equal(ctrl.activeLinks.size, 1);

  // Clear all links
  ctrl.clearLinks();
  assert.equal(ctrl.activeLinks.size, 0);
});

test("ArtifactController supports checklist toggles, tab switching, and form validation/approval", () => {
  const ctrl = new ArtifactController({ document: councilApprovalDoc() });

  // Tabs
  assert.equal(ctrl.getBlockState("decision-tabs").active_tab, "compare");
  const tabRes = ctrl.setActiveTab("decision-tabs", "signoff");
  assert.equal(tabRes.ok, true);
  assert.equal(ctrl.getBlockState("decision-tabs").active_tab, "signoff");

  // Checklist
  assert.deepEqual(ctrl.getBlockState("prereq-checklist").checked_ids, ["chk-tests"]);
  const chkRes = ctrl.toggleChecklistItem("prereq-checklist", "chk-width");
  assert.equal(chkRes.ok, true);
  assert.equal(chkRes.checked, true);
  assert.deepEqual(ctrl.getBlockState("prereq-checklist").checked_ids, ["chk-tests", "chk-width"]);

  // Conditional form visibility (`visible_when`)
  assert.deepEqual(
    ctrl.getVisibleFormFields("approval-form").map(f => f.id),
    ["target_env", "confirmed"],
  );

  // Switch to prod -> change_ticket becomes visible & required
  ctrl.setFormValues("approval-form", { target_env: "prod" });
  assert.deepEqual(
    ctrl.getVisibleFormFields("approval-form").map(f => f.id),
    ["target_env", "change_ticket", "confirmed"],
  );

  // Submit fails with field_errors
  const badSubmit = ctrl.submitForm("approval-form");
  assert.equal(badSubmit.ok, false);
  assert.ok(badSubmit.field_errors.change_ticket);
  assert.ok(badSubmit.field_errors.confirmed);

  // Invalid ticket pattern fails
  ctrl.setFormValues("approval-form", { change_ticket: "BAD", confirmed: true });
  const badPattern = ctrl.submitForm("approval-form");
  assert.equal(badPattern.ok, false);
  assert.ok(badPattern.field_errors.change_ticket);

  // Valid values pass & transition review -> approved
  ctrl.setFormValues("approval-form", { change_ticket: "CHG-4242", confirmed: true });
  const okSubmit = ctrl.submitForm("approval-form", 1765296000000);
  assert.equal(okSubmit.ok, true);
  assert.equal(okSubmit.mode, "approved");
  assert.equal(ctrl.getBlockState("approval-form").mode, "approved");

  // Approved form rejects subsequent edits
  const editAfterApprove = ctrl.setFormValues("approval-form", { change_ticket: "CHG-9999" });
  assert.equal(editAfterApprove.ok, false);
});

test("ArtifactController syncs master_detail bindings and async block states", () => {
  const doc = {
    schema_version: 1,
    id: "md-test",
    title: "Master Detail Test",
    blocks: [
      {
        id: "svc-table",
        type: "table",
        rows: [
          { id: "s1", name: "Auth", status: "healthy", region: "eu-central-1", version: "2.4.1" },
          { id: "s2", name: "Search", status: "degraded", region: "us-east-1", version: "2.3.9" },
        ],
        columns: [
          { key: "name", label: "Name" },
          { key: "status", label: "Status", type: "status" },
        ],
      },
      {
        id: "inspector",
        type: "master_detail",
        master_block_id: "svc-table",
        detail: {
          title_field: "name",
          subtitle_field: "region",
          status_field: "status",
          fields: [{ key: "version", label: "Version", mono: true }],
        },
      },
    ],
  };

  const ctrl = new ArtifactController({ document: doc });
  assert.equal(ctrl.getMasterDetailRecord("inspector"), null);

  ctrl.selectBlockItems("svc-table", ["s2"]);
  const rec = ctrl.getMasterDetailRecord("inspector");
  assert.equal(rec.title, "Search");
  assert.equal(rec.subtitle, "us-east-1");
  assert.equal(rec.status, "degraded");
  assert.equal(rec.fields[0].value, "2.3.9");
  assert.equal(rec.fields[0].mono, true);

  // Async state lookup across statuses
  assert.equal(ctrl.getBlockAsyncState("svc-table").status, "ready");
  ctrl.setBlockAsyncState("svc-table", {
    status: "warming-up",
    source: "live",
    message: "Collecting initial samples...",
    samples_needed: 3,
  });
  const warm = ctrl.getBlockAsyncState("svc-table");
  assert.equal(warm.status, "warming-up");
  assert.equal(warm.source, "live");
  assert.equal(warm.samples_needed, 3);

  ctrl.setBlockAsyncState("svc-table", { status: "stale", message: "Refresh failed" });
  assert.equal(ctrl.getBlockAsyncState("svc-table").status, "stale");
});

// ---------------------------------------------------------------------------
// 5. Widget API `dispatchAction`: Revisions, Conflicts, Idempotency & Actions
// ---------------------------------------------------------------------------

test("ArtifactController dispatchAction enforces if_revision, CONFLICT, INVALID_ACTION, and 16-receipt cache", () => {
  const ctrl = new ArtifactController({
    id: "api-demo",
    document: councilApprovalDoc(),
    context: { space: "space-main" },
  });

  const initial = ctrl.read();
  assert.equal(initial.target, "artifact.api-demo");
  assert.equal(initial.revision, 1);

  // Missing if_revision -> REVISION_REQUIRED
  const noRev = ctrl.dispatchAction({ action: "checklist.toggle", args: { block_id: "prereq-checklist", item_id: "chk-width" } });
  assert.equal(noRev.ok, false);
  assert.equal(noRev.error.code, "REVISION_REQUIRED");

  // Stale if_revision -> CONFLICT
  const staleRev = ctrl.dispatchAction({
    action: "checklist.toggle",
    if_revision: 999,
    args: { block_id: "prereq-checklist", item_id: "chk-width" },
  });
  assert.equal(staleRev.ok, false);
  assert.equal(staleRev.error.code, "CONFLICT");

  // Context mismatch -> CONTEXT_CHANGED
  const wrongSpace = ctrl.dispatchAction({
    action: "checklist.toggle",
    if_revision: 1,
    context: { space: "other-space" },
    args: { block_id: "prereq-checklist", item_id: "chk-width" },
  });
  assert.equal(wrongSpace.ok, false);
  assert.equal(wrongSpace.error.code, "CONTEXT_CHANGED");

  // Busy guard -> BUSY
  ctrl.setBusy("dragging");
  const busyRes = ctrl.dispatchAction({
    action: "checklist.toggle",
    if_revision: 1,
    args: { block_id: "prereq-checklist", item_id: "chk-width" },
  });
  assert.equal(busyRes.ok, false);
  assert.equal(busyRes.error.code, "BUSY");
  ctrl.setBusy(null);

  // Unknown action -> INVALID_ACTION
  const unknownAct = ctrl.dispatchAction({
    action: "shell.exec",
    if_revision: 1,
    args: { cmd: "rm -rf /" },
  });
  assert.equal(unknownAct.ok, false);
  assert.equal(unknownAct.error.code, "INVALID_ACTION");

  // Valid mutation with idempotent receipt
  const req = {
    id: "req-1",
    action: "checklist.toggle",
    if_revision: 1,
    args: { block_id: "prereq-checklist", item_id: "chk-width", checked: true },
  };
  const r1 = ctrl.dispatchAction(req);
  assert.equal(r1.ok, true);
  assert.equal(r1.revision, 2);

  // Exact replay returns cached receipt without double-mutation
  const r1Replay = ctrl.dispatchAction(req);
  assert.equal(r1Replay.ok, true);
  assert.equal(r1Replay.cached, true);
  assert.equal(r1Replay.revision, 2);
  assert.equal(ctrl.revision, 2);

  // Same request ID with different payload -> ID_REUSED
  const reused = ctrl.dispatchAction({
    id: "req-1",
    action: "view.set",
    if_revision: 2,
    args: { block_id: "decision-tabs", view: { active_tab: "signoff" } },
  });
  assert.equal(reused.ok, false);
  assert.equal(reused.error.code, "ID_REUSED");

  // block.patch updates one block without resetting unrelated tab state
  ctrl.dispatchAction({
    id: "req-2",
    action: "view.set",
    if_revision: ctrl.revision,
    args: { block_id: "decision-tabs", view: { active_tab: "signoff" } },
  });
  const patchRes = ctrl.dispatchAction({
    id: "req-3",
    action: "block.patch",
    if_revision: ctrl.revision,
    args: {
      block_id: "prereq-checklist",
      patch: { title: "Updated Readiness", state: { status: "stale", message: "Needs recheck" } },
    },
  });
  assert.equal(patchRes.ok, true);
  assert.equal(ctrl.getBlock("prereq-checklist").title, "Updated Readiness");
  assert.equal(ctrl.getBlockState("decision-tabs").active_tab, "signoff");

  // 16-receipt FIFO cap
  for (let i = 0; i < 18; i++) {
    ctrl.dispatchAction({
      id: `cap-${i}`,
      action: "view.set",
      if_revision: ctrl.revision,
      args: { block_id: "decision-tabs", view: { active_tab: i % 2 === 0 ? "compare" : "signoff" } },
    });
  }
  assert.equal(ctrl.getReceipts().length, 16);
  assert.equal(ctrl.getReceipt("req-1"), null);
  assert.ok(ctrl.getReceipt("cap-17"));
});

// ---------------------------------------------------------------------------
// 6. Responsive Layout Resolver & Markdown Parser & Snapshots
// ---------------------------------------------------------------------------

test("responsive layout resolver adapts 340px -> 480px -> 640px -> 900px+", () => {
  assert.equal(resolveResponsiveTier(340), "compact");
  assert.equal(resolveResponsiveTier(420), "compact");
  assert.equal(resolveResponsiveTier(520), "medium");
  assert.equal(resolveResponsiveTier(700), "wide");
  assert.equal(resolveResponsiveTier(960), "expanded");

  assert.equal(resolveMetricsColumns(4, 380), 1);
  assert.equal(resolveMetricsColumns(4, 520), 2);
  assert.equal(resolveMetricsColumns(4, 800), 4);

  assert.equal(resolveMasterDetailMode(420), "stacked");
  assert.equal(resolveMasterDetailMode(640), "stacked");
  assert.equal(resolveMasterDetailMode(680), "split");

  const dash = {
    type: "dashboard",
    preset: "kpi_top",
    gap: 12,
    columns: 3,
    blocks: [
      { id: "kpis", type: "metrics" },
      { id: "b1", type: "markdown" },
      { id: "b2", type: "markdown" },
      { id: "b3", type: "markdown" },
    ],
  };

  const compact = resolveDashboardLayout(dash, 420);
  assert.equal(compact.columns, 1);
  assert.equal(compact.rows.length, 4);

  const wide = resolveDashboardLayout(dash, 680);
  assert.equal(wide.columns, 2);
  assert.equal(wide.rows[0].length, 1);
  assert.equal(wide.rows[0][0].span, 2); // KPI banner spans full row
  assert.equal(wide.rows[1].length, 2);

  const expanded = resolveDashboardLayout(dash, 960);
  assert.equal(expanded.columns, 3);
  assert.equal(expanded.rows[0][0].span, 3);
  assert.equal(expanded.rows[1].length, 3);

  const sidebar = resolveDashboardLayout(
    {
      type: "dashboard",
      preset: "sidebar_detail",
      blocks: [
        { id: "nav", type: "checklist" },
        { id: "main", type: "markdown" },
      ],
    },
    920,
  );
  assert.equal(sidebar.columns, 2);
  assert.deepEqual(sidebar.columnFractions, [0.34, 0.66]);
});

test("markdown parser handles CommonMark subset cleanly without raw HTML", () => {
  const md = [
    "# Title",
    "",
    "Latency dropped **23%** with `HTTP/2` *pooling*.",
    "",
    "> Measured in eu-central-1",
    "",
    "- First item",
    "- Second item",
    "",
    "1. Step one",
    "2. Step two",
    "",
    "---",
    "",
    "```json",
    '{"ok": true}',
    "```",
  ].join("\n");

  const ast = parseMarkdownBlocks(md);
  assert.equal(ast[0].type, "heading");
  assert.equal(ast[0].level, 1);
  assert.equal(ast[1].type, "paragraph");
  assert.ok(ast[1].runs.some(r => r.type === "bold" && r.text === "23%"));
  assert.ok(ast[1].runs.some(r => r.type === "code" && r.text === "HTTP/2"));
  assert.ok(ast[1].runs.some(r => r.type === "italic" && r.text === "pooling"));
  assert.equal(ast[2].type, "blockquote");
  assert.equal(ast[3].type, "list");
  assert.equal(ast[3].ordered, false);
  assert.equal(ast[3].items.length, 2);
  assert.equal(ast[4].type, "list");
  assert.equal(ast[4].ordered, true);
  assert.equal(ast[5].type, "hr");
  assert.equal(ast[6].type, "code");
  assert.equal(ast[6].language, "json");

  assert.deepEqual(parseMarkdownInline("plain"), [{ type: "text", text: "plain" }]);
  assert.equal(evaluateVisibleWhen({ field: "env", in: ["staging", "prod"] }, { env: "prod" }), true);
  assert.equal(evaluateVisibleWhen({ field: "env", not_equals: "prod" }, { env: "prod" }), false);
});

test("snapshot() produces deterministic state for scopeUI and close() marks unmounted", () => {
  const ctrl = new ArtifactController({ id: "snap-1", document: perfReportDoc() });
  const s1 = ctrl.snapshot();
  assert.equal(s1.mounted, true);
  assert.equal(s1.id, "snap-1");
  assert.equal(s1.schema_version, 1);
  assert.equal(s1.blocks["svc-table"].filtered_count, 3);

  ctrl.close();
  assert.equal(ctrl.snapshot().mounted, false);
});

// ---------------------------------------------------------------------------
// 7. Native GPUI Renderer Wiring & Architecture Hygiene Checks
// ---------------------------------------------------------------------------

test("static hygiene: artifact-model.js and artifact.js respect all Herdr sandbox constraints", () => {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const modelSrc = fs.readFileSync(path.join(dir, "../ui/artifact-model.js"), "utf8");
  const viewSrc = fs.readFileSync(path.join(dir, "../ui/artifact.js"), "utf8");

  for (const [name, src] of [
    ["artifact-model.js", modelSrc],
    ["artifact.js", viewSrc],
  ]) {
    assert.ok(!src.includes("/Users/"), `${name} must not contain /Users/ paths`);
    assert.ok(!/\bsetTimeout\s*\(/.test(src), `${name} must not use setTimeout`);
    assert.ok(!/\bsetInterval\s*\(/.test(src), `${name} must not use setInterval`);
    assert.ok(!/from\s+["']\.\.\//.test(src), `${name} must not use cross-mod ../ imports`);
  }

  // artifact-model.js must have zero GPUI or Herdr host imports
  assert.ok(!/from\s+["'](gpui-kit|gpui-base|herdr)["']/.test(modelSrc));
  // artifact.js must not hardcode hex colors
  assert.ok(!/["']#[0-9a-fA-F]{3,8}["']/.test(viewSrc), "artifact.js must use theme() tokens, not hex colors");
});

test("ArtifactHost & ArtifactView render all 13 block types, fallbacks, async states, and scopeUI lifecycle", async () => {
  const sharedStore = new Map();
  globalThis.__artifactTestShared = sharedStore;

  const hooks = registerHooks({
    resolve(specifier, context, nextResolve) {
      if (["gpui-kit", "gpui-base", "herdr"].includes(specifier)) {
        return { url: `mock://artifact-test/${specifier}`, shortCircuit: true };
      }
      return nextResolve(specifier, context);
    },
    load(url, context, nextLoad) {
      if (url === "mock://artifact-test/gpui-kit") {
        return {
          format: "module",
          shortCircuit: true,
          source: `
            function makeEl(kind, meta = {}) {
              const node = { kind, meta, idVal: null, kids: [] };
              const proxy = new Proxy(node, {
                get(target, prop) {
                  if (prop in target) return target[prop];
                  if (prop === "id") return v => { target.idVal = v; return proxy; };
                  if (prop === "child") return c => { if (c != null) target.kids.push(c); return proxy; };
                  if (prop === "children") return arr => { if (Array.isArray(arr)) target.kids.push(...arr); return proxy; };
                  if (prop === "when") return (cond, fn) => (cond ? fn(proxy) : proxy);
                  if (prop === "hover" || prop === "focus") return fn => { fn(proxy); return proxy; };
                  return () => proxy;
                },
              });
              return proxy;
            }
            export class View {}
            export const div = () => makeEl("div");
            export const svg = src => makeEl("svg", { src });
            export const img = src => makeEl("img", { src });
            export const PathBuilder = {
              stroke: () => ({ move_to() { return this; }, line_to() { return this; }, curve_to() { return this; }, close() { return this; }, build() { return {}; } }),
              fill: () => ({ move_to() { return this; }, line_to() { return this; }, curve_to() { return this; }, close() { return this; }, build() { return {}; } }),
            };
            export const Background = { solid: c => ({ color: c, opacity() { return this; } }) };
          `,
        };
      }
      if (url === "mock://artifact-test/gpui-base") {
        return {
          format: "module",
          shortCircuit: true,
          source: `
            import { div } from "gpui-kit";
            const factory = () => ({ new: () => div() });
            function makeState(init = {}) {
              let val = init.value ?? "";
              return {
                value: () => val,
                set_value: v => { val = String(v ?? ""); },
                on: () => {},
                release: () => {},
              };
            }
            export const Button = factory();
            export const Checkbox = factory();
            export const Input = factory();
            export const Textarea = factory();
            export const Switch = factory();
            export const Radio = factory();
            export const RadioGroup = factory();
            export const Popover = factory();
            export const Popup = factory();
            export const Progress = factory();
            export const ProgressTrack = factory();
            export const ProgressIndicator = factory();
            export const Tab = factory();
            export const Tabs = factory();
            export const Table = factory();
            export const TableBody = factory();
            export const TableCell = factory();
            export const TableHead = factory();
            export const TableHeader = factory();
            export const TableRow = factory();
            export const InputState = { new: makeState };
            export const TextareaState = { new: makeState };
            export const ScrollHandle = { new: () => ({ release: () => {}, scroll_to_item: () => {} }) };
            export const h_flex = () => div();
            export const v_flex = () => div();
          `,
        };
      }
      if (url === "mock://artifact-test/herdr") {
        return {
          format: "module",
          shortCircuit: true,
          source: `
            const THEME = {
              background: "bg", surface: "sf", raised: "rs", popover: "pv",
              foreground: "fg", muted: "mt", dim: "dm",
              accent_foreground: "afg", solid_foreground: "sfg",
              border: "bd", input: "in", hover: "hv", selected: "sl", selection: "sn",
              accent: "ac", solid: "sd",
              ansi1: "a1", ansi2: "a2", ansi3: "a3", ansi4: "a4", ansi5: "a5", ansi6: "a6",
              working: "wk", blocked: "bk", done: "dn",
            };
            export const theme = () => THEME;
            export const settings = () => ({ zoom: 1 });
            export const checking = () => false;
            export const shared = key => globalThis.__artifactTestShared.get(key) ?? null;
            export const setShared = (key, val) => globalThis.__artifactTestShared.set(key, val);
          `,
        };
      }
      return nextLoad(url, context);
    },
  });

  // Mock global window.paint_path used by charts/sparklines/flow
  const prevWindow = globalThis.window;
  globalThis.window = {
    paint_path: () => ({
      absolute() { return this; },
      inset_0() { return this; },
    }),
  };

  try {
    const mod = await import("../ui/artifact.js");
    const { ArtifactHost, ArtifactView, DEFAULT_BLOCK_RENDERERS } = mod;

    // All 13 allowlisted block types are registered
    for (const type of ALLOWLISTED_BLOCK_TYPES) {
      assert.equal(typeof DEFAULT_BLOCK_RENDERERS[type], "function", `Missing renderer for ${type}`);
    }

    const cx = {
      focus_handle: () => ({ focus() {}, release() {} }),
      notify() {},
      stop_propagation() {},
      write_to_clipboard() {},
      spawn() {},
    };

    // Document exercising all 13 allowlisted block types + 1 unknown future block
    const allBlocksDoc = {
      schema_version: 1,
      id: "all-13-blocks",
      title: "Comprehensive Interactive Artifact",
      subtitle: "Covers all 13 block types and fallback",
      kind: "dashboard",
      source: { mode: "snapshot", label: "Test Harness", updated_at: "2026-12-09T15:30:00Z" },
      datasets: perfReportDoc().datasets,
      links: perfReportDoc().links,
      blocks: [
        ...perfReportDoc().blocks,
        {
          id: "img-block",
          type: "image",
          src: "assets/chart.png",
          alt: "Latency chart snapshot",
          caption: "Captured at 15:30Z",
        },
        {
          id: "tree-block",
          type: "tree_grid",
          title: "Agent Tree",
          columns: [
            { key: "name", label: "Agent", width: 160 },
            { key: "status", label: "Status", type: "status", width: 90 },
          ],
          nodes: [
            {
              id: "n1",
              cells: { name: "coordinator", status: "running" },
              expanded: true,
              children: [{ id: "n2", cells: { name: "artifact", status: "done" } }],
            },
          ],
        },
        {
          id: "ts-block",
          type: "chart",
          title: "Time Series",
          kind: "time_series",
          series: [{ id: "p95", name: "P95", color: "ansi4" }],
          data: [
            { time: 1765295100000, p95: 180 },
            { time: 1765295400000, p95: 142 },
          ],
        },
        {
          id: "spark-block",
          type: "chart",
          title: "Sparkline",
          kind: "sparkline",
          chart_type: "area",
          values: [12, 18, 15, 22],
        },
        councilApprovalDoc().blocks[0], // tabs containing comparison + checklist + form
        {
          id: "md-block",
          type: "master_detail",
          master_block_id: "svc-table",
          detail: {
            title_field: "name",
            status_field: "status",
            fields: [{ key: "p95_ms", label: "P95 (ms)", mono: true }],
          },
        },
        {
          id: "dash-block",
          type: "dashboard",
          preset: "split_2",
          blocks: [
            { id: "dash-a", type: "markdown", content: "Left pane" },
            { id: "dash-b", type: "markdown", content: "Right pane" },
          ],
        },
        {
          id: "future-block",
          type: "future_hologram",
          fallback_text: "Upgrade to view hologram.",
          data: { version: 9 },
        },
      ],
    };

    const view = new ArtifactView();
    view.init(
      {
        id: "art-e2e",
        document: allBlocksDoc,
        width: 340,
        expose: true,
      },
      cx,
    );

    // Render at compact 340px
    const compactTree = view.render(cx);
    assert.ok(compactTree);
    const snapKey = "workbench.ui.herdr-ui.artifact.art-e2e";
    assert.equal(sharedStore.get(snapKey)?.state?.mounted, true);

    // Fire cross-block linked selection & async state wrapping + re-render at 920px
    const selReply = view.host.dispatchAction(
      {
        id: "sel-1",
        action: "block.select",
        if_revision: view.host.controller.revision,
        args: { block_id: "svc-table", ids: ["svc-indexer"] },
      },
      cx,
    );
    assert.equal(selReply.ok, true);
    view.host.controller.setBlockAsyncState("ts-block", {
      status: "stale",
      source: "live",
      message: "Using cached window",
    });
    view.update({ width: 920 }, cx);
    const wideTree = view.render(cx);
    assert.ok(wideTree);

    // Invalid document renders error banner cleanly without throwing
    const badHost = new ArtifactHost();
    badHost.init({ id: "art-bad", document: { schema_version: 99 } }, cx);
    const errTree = badHost.render(cx);
    assert.ok(errTree);
    badHost.close();

    // Custom renderer injection works cleanly
    let customCalled = false;
    const customHost = new ArtifactHost();
    customHost.init(
      {
        id: "art-custom",
        document: {
          schema_version: 1,
          id: "custom-doc",
          title: "Custom",
          blocks: [{ id: "m1", type: "markdown", content: "hello" }],
        },
        renderers: {
          markdown: () => {
            customCalled = true;
            return { kind: "custom-markdown" };
          },
        },
      },
      cx,
    );
    customHost.render(cx);
    assert.equal(customCalled, true);
    customHost.close();

    // Herdr refuses cx.focus_handle() during render. Stateful block controllers
    // first needed while rendering are created in a task, never in render.
    const treeText = node => {
      if (typeof node === "string") return node;
      return (node?.kids ?? []).map(treeText).join(" ");
    };
    const tasks = [];
    let notified = 0;
    const renderCx = {
      ...cx,
      focus_handle() {
        throw new Error("cx.focus_handle() cannot run during render");
      },
      spawn(body) {
        tasks.push(body);
      },
    };
    const taskCx = { ...cx, sleep: async () => {}, notify: () => notified++ };
    const tabbedDoc = {
      ...allBlocksDoc,
      id: "render-phase",
      blocks: [
        {
          id: "pages",
          type: "tabs",
          tabs: [
            { id: "all", label: "All", blocks: structuredClone(allBlocksDoc.blocks) },
            { id: "table-only", label: "Table", blocks: [{ ...structuredClone(allBlocksDoc.blocks.find(b => b.type === "table")), id: "svc-table-2" }] },
          ],
        },
      ],
    };
    const lazyHost = new ArtifactHost();
    lazyHost.init({ id: "art-render-phase", document: tabbedDoc, allowUnknownBlocks: true }, cx);
    assert.equal(lazyHost.controller.validation.ok, true, JSON.stringify(lazyHost.controller.validation.errors));
    let tree = lazyHost.render(renderCx);
    assert.doesNotMatch(treeText(tree), /cannot run during render/);
    assert.ok(tasks.length > 0, "first render schedules child creation");
    for (let round = 0; round < 8 && tasks.length > 0; round++) {
      const batch = tasks.splice(0);
      for (const body of batch) await body(taskCx);
      tree = lazyHost.render(renderCx);
      assert.doesNotMatch(treeText(tree), /cannot run during render/);
    }
    assert.equal(tasks.length, 0, "every child is created within a few frames");
    assert.ok(notified > 0, "created children request a repaint");
    assert.ok(lazyHost.childControllers.size > 5);

    // Switching tabs (an event handler) also creates the new tab's children outside render.
    lazyHost.controller.setActiveTab("pages", "table-only");
    tree = lazyHost.render(renderCx);
    assert.equal(tasks.length, 1);
    await tasks.splice(0)[0](taskCx);
    tree = lazyHost.render(renderCx);
    assert.doesNotMatch(treeText(tree), /cannot run during render/);
    assert.equal(tasks.length, 0);

    // A document swap drops creations still in flight.
    lazyHost.setDocument({ ...tabbedDoc, id: "render-phase-2" });
    lazyHost.render(renderCx);
    const stale = tasks.splice(0);
    lazyHost.setDocument({ ...tabbedDoc, id: "render-phase-3" });
    for (const body of stale) await body(taskCx);
    assert.equal(lazyHost.childControllers.size, 0);
    lazyHost.close();

    // Close publishes mounted: false
    view.close();
    assert.equal(sharedStore.get(snapKey)?.state?.mounted, false);
  } finally {
    hooks.deregister();
    globalThis.window = prevWindow;
    delete globalThis.__artifactTestShared;
  }
});
