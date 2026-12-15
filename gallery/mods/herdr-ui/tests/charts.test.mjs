import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import {
  CHART_TYPES,
  CHART_PALETTE,
  computeNiceTicks,
  computeLinearScale,
  formatChartValue,
  resolveResponsiveLayout,
  normalizeChartType,
  normalizeChartConfig,
  computeBarGeometry,
  computeHeatmapGeometry,
  computeScatterGeometry,
  computeHistogramBins,
  computeWaterfallGeometry,
  computeTreemapGeometry,
  computeBoxPlotStats,
  computeBoxPlotGeometry,
  computeLineAreaGeometry,
  computeChartGeometry,
  hitChart,
  exportChartData,
  ChartController,
} from "../ui/charts-model.js";

// ---- 1. Scale, Ticks, Formatter & Responsive Layout ----

test("CHART_TYPES includes all 9 unified chart types and semantic theme palette", () => {
  for (const kind of ["bar", "heatmap", "scatter", "histogram", "waterfall", "treemap", "boxplot", "line", "area"]) {
    assert.ok(CHART_TYPES.includes(kind), `Expected CHART_TYPES to include ${kind}`);
  }
  assert.ok(CHART_PALETTE.length >= 6);
  for (const token of CHART_PALETTE) {
    assert.ok(!token.startsWith("#"), `Palette token ${token} must be a theme token, not hardcoded hex`);
  }
});

test("computeNiceTicks produces clean evenly spaced ticks across positive, signed, and degenerate ranges", () => {
  const pos = computeNiceTicks(3, 97, 5);
  assert.ok(pos.min <= 3 && pos.max >= 97);
  assert.ok(pos.ticks.length >= 3);
  for (let i = 1; i < pos.ticks.length; i++) {
    assert.ok(Math.abs(pos.ticks[i] - pos.ticks[i - 1] - pos.step) < 1e-9);
  }

  const signed = computeNiceTicks(-14, 28, 5);
  assert.ok(signed.min <= -14 && signed.max >= 28);
  assert.ok(signed.ticks.includes(0));

  const flat = computeNiceTicks(42, 42, 5);
  assert.ok(flat.min < 42 && flat.max > 42);

  const reversed = computeNiceTicks(100, 10, 5);
  assert.ok(reversed.min <= 10 && reversed.max >= 100);
});

test("computeLinearScale maps domain to [0..1] with invert round-trip and includeZero", () => {
  const scale = computeLinearScale([25, 75], { includeZero: true });
  assert.equal(scale.min, 0);
  assert.ok(scale.max >= 75);
  assert.equal(scale.scale(0), 0);
  assert.equal(scale.yPos(0), 1);
  assert.ok(Math.abs(scale.invert(scale.scale(50)) - 50) < 1e-9);

  const explicit = computeLinearScale([10, 20], { domain: [0, 100], tickCount: 5 });
  assert.deepEqual(explicit.ticks, [0, 25, 50, 75, 100]);
  assert.equal(explicit.scale(50), 0.5);
  assert.equal(explicit.yPos(50), 0.5);

  const empty = computeLinearScale([]);
  assert.equal(empty.min, 0);
  assert.ok(empty.max > 0);
});

test("formatChartValue handles number, percent, duration, compact, currency, bytes, and non-finite", () => {
  assert.equal(formatChartValue(42), "42");
  assert.equal(formatChartValue(42.567, { decimals: 1, unit: " ms" }), "42.6 ms");
  assert.equal(formatChartValue(85.5, { format: "percent" }), "85.5%");
  assert.equal(formatChartValue(0.25, { format: "duration" }), "250ms");
  assert.equal(formatChartValue(45, { format: "duration" }), "45s");
  assert.equal(formatChartValue(135, { format: "duration" }), "2m 15s");
  assert.equal(formatChartValue(3665, { format: "duration" }), "1h 1m");
  assert.equal(formatChartValue(1500, { format: "compact" }), "1.5k");
  assert.equal(formatChartValue(2400000, { format: "compact" }), "2.4M");
  assert.equal(formatChartValue(-19.5, { format: "currency" }), "-$19.50");
  assert.equal(formatChartValue(2048, { format: "bytes" }), "2.0 KB");
  assert.equal(formatChartValue(NaN), "—");
  assert.equal(formatChartValue(10, { formatter: v => `v=${v}` }), "v=10");
});

test("resolveResponsiveLayout adapts across 340-900 logical px tiers", () => {
  const narrow = resolveResponsiveLayout(340);
  const defaultPanel = resolveResponsiveLayout(420);
  const medium = resolveResponsiveLayout(540);
  const wide = resolveResponsiveLayout(860);

  assert.equal(narrow.tier, "compact");
  assert.equal(defaultPanel.tier, "compact");
  assert.equal(narrow.compactLegend, true);
  assert.ok(narrow.maxXTicks <= 4);

  assert.equal(medium.tier, "medium");
  assert.equal(medium.compactLegend, false);

  assert.equal(wide.tier, "wide");
  assert.ok(wide.maxXTicks > narrow.maxXTicks);
  assert.ok(wide.tooltipWidth > narrow.tooltipWidth);
});

test("normalizeChartType and normalizeChartConfig support docs/SCHEMA.md aliases", () => {
  assert.deepEqual(normalizeChartType("stacked"), { type: "bar", mode: "stacked", orientation: "vertical" });
  assert.deepEqual(normalizeChartType("horizontal"), { type: "bar", mode: "grouped", orientation: "horizontal" });
  assert.equal(normalizeChartType("box_plot").type, "boxplot");
  assert.equal(normalizeChartType("time_series", { default_mode: "line" }).type, "line");

  const cfg = normalizeChartConfig({
    id: "schema-chart",
    chart_type: "horizontal",
    x_key: "name",
    value_key: "p95_ms",
    value_format: "duration",
    reference_lines: [{ value: 120, label: "SLO" }],
    reference_band: { from: 40, to: 80, label: "Target" },
  });
  assert.equal(cfg.type, "bar");
  assert.equal(cfg.orientation, "horizontal");
  assert.equal(cfg.xKey, "name");
  assert.equal(cfg.valueKey, "p95_ms");
  assert.equal(cfg.valueFormat, "duration");
  assert.equal(cfg.referenceLines.length, 1);
  assert.equal(cfg.referenceBand.from, 40);
});

// ---- 2. Bar Geometry (Grouped, Stacked Signed, Horizontal) ----

test("computeBarGeometry supports grouped, signed stacked, and horizontal orientations", () => {
  const grouped = computeBarGeometry({
    id: "bars",
    mode: "grouped",
    data: [
      { label: "Mon", api: 20, worker: 10 },
      { label: "Tue", api: 40, worker: 30 },
    ],
    series: [
      { id: "api", name: "API", color: "ansi4" },
      { id: "worker", name: "Worker", color: "ansi6" },
    ],
    referenceLines: [{ value: 35, label: "Target" }],
  });

  assert.equal(grouped.marks.length, 4);
  assert.equal(grouped.mode, "grouped");
  assert.equal(grouped.orientation, "vertical");
  assert.equal(grouped.referenceLines.length, 1);
  assert.equal(grouped.referenceLines[0].inBounds, true);
  // Bars in same category should sit side-by-side (non-overlapping x)
  const monApi = grouped.marks.find(m => m.category === "Mon" && m.seriesId === "api");
  const monWorker = grouped.marks.find(m => m.category === "Mon" && m.seriesId === "worker");
  assert.ok(monApi.x + monApi.w <= monWorker.x + 1e-9);
  assert.ok(monApi.h > monWorker.h);

  // Signed stacked bars
  const stacked = computeBarGeometry({
    id: "signed-stack",
    mode: "stacked",
    data: [{ label: "Q1", gain: 20, bonus: 15, loss: -10, tax: -5 }],
    series: [
      { id: "gain", name: "Gain" },
      { id: "bonus", name: "Bonus" },
      { id: "loss", name: "Loss" },
      { id: "tax", name: "Tax" },
    ],
  });
  const gain = stacked.marks.find(m => m.seriesId === "gain");
  const bonus = stacked.marks.find(m => m.seriesId === "bonus");
  const loss = stacked.marks.find(m => m.seriesId === "loss");
  const tax = stacked.marks.find(m => m.seriesId === "tax");
  assert.equal(gain.base, 0);
  assert.equal(gain.top, 20);
  assert.equal(bonus.base, 20);
  assert.equal(bonus.top, 35);
  assert.equal(loss.base, 0);
  assert.equal(loss.top, -10);
  assert.equal(tax.base, -10);
  assert.equal(tax.top, -15);
  assert.ok(bonus.y < gain.y); // higher on screen (smaller y)
  assert.ok(tax.y > loss.y); // lower on screen (larger y)

  // Horizontal orientation
  const horiz = computeBarGeometry({
    id: "horiz",
    orientation: "horizontal",
    data: [
      { label: "Build", value: 100 },
      { label: "Deploy", value: 50 },
    ],
  });
  assert.equal(horiz.orientation, "horizontal");
  assert.ok(horiz.marks[0].w > horiz.marks[1].w);
  assert.ok(horiz.marks[0].y < horiz.marks[1].y);
});

// ---- 3. Heatmap Geometry ----

test("computeHeatmapGeometry computes normalized [0..1] intensity and matrix cells", () => {
  const heat = computeHeatmapGeometry({
    id: "hm",
    data: [
      { x: "Mon", y: "09:00", value: 0 },
      { x: "Tue", y: "09:00", value: 50 },
      { x: "Mon", y: "12:00", value: 100 },
    ],
  });
  assert.deepEqual(heat.xLabels, ["Mon", "Tue"]);
  assert.deepEqual(heat.yLabels, ["09:00", "12:00"]);
  assert.equal(heat.min, 0);
  assert.equal(heat.max, 100);
  assert.equal(heat.marks.length, 3);
  assert.equal(heat.marks[0].intensity, 0);
  assert.equal(heat.marks[1].intensity, 0.5);
  assert.equal(heat.marks[2].intensity, 1);
  assert.equal(heat.marks[0].w, 0.5);
  assert.equal(heat.marks[0].h, 0.5);

  // Matrix shorthand
  const matrixHeat = computeHeatmapGeometry({
    id: "hm-matrix",
    xLabels: ["A", "B"],
    yLabels: ["R1", "R2"],
    matrix: [
      [10, 20],
      [null, 30],
    ],
  });
  assert.equal(matrixHeat.marks.length, 3);
  assert.equal(matrixHeat.min, 10);
  assert.equal(matrixHeat.max, 30);
});

// ---- 4. Scatter Geometry + Trend Stats ----

test("computeScatterGeometry calculates bubble sizes, groups, and OLS linear trend stats", () => {
  const scatter = computeScatterGeometry({
    id: "sc",
    data: [
      { label: "A", x: 1, y: 3, r: 10, group: "fast" },
      { label: "B", x: 2, y: 5, r: 40, group: "fast" },
      { label: "C", x: 3, y: 7, r: 90, group: "slow" },
      { label: "D", x: 4, y: 9, r: 160, group: "slow" },
    ],
  });
  assert.equal(scatter.marks.length, 4);
  assert.equal(scatter.allSeries.length, 2);
  assert.equal(scatter.stats.count, 4);
  assert.equal(scatter.stats.meanX, 2.5);
  assert.equal(scatter.stats.meanY, 6);
  assert.equal(scatter.stats.slope, 2);
  assert.equal(scatter.stats.intercept, 1);
  assert.equal(scatter.stats.correlation, 1);
  assert.equal(scatter.stats.rSquared, 1);
  assert.equal(scatter.trendLine.length, 2);
  // Larger r produces larger bubble radius
  assert.ok(scatter.marks[3].radius > scatter.marks[0].radius);

  // Gallery plot-model style multi-column scatter
  const galleryScatter = computeScatterGeometry({
    id: "sc-gallery",
    xKey: "duration",
    sizeKey: "memory",
    data: [
      { label: "API", duration: 52, cpu: 38, memory: 220 },
      { label: "Build", duration: 166, cpu: 85, memory: 840 },
    ],
    series: [{ id: "cpu", name: "CPU", color: "ansi5" }],
  });
  assert.equal(galleryScatter.marks.length, 2);
  assert.equal(galleryScatter.marks[0].xValue, 52);
  assert.equal(galleryScatter.marks[0].yValue, 38);
  assert.ok(galleryScatter.marks[1].radius > galleryScatter.marks[0].radius);
});

// ---- 5. Histogram Binning ----

test("computeHistogramBins supports Freedman-Diaconis, Sturges, explicit binCount, and edge cases", () => {
  const samples = [10, 12, 13, 14, 15, 16, 18, 19, 20, 22, 25, 28, 30, 35, 40];

  const fd = computeHistogramBins(samples);
  assert.equal(fd.method, "freedman-diaconis");
  assert.equal(fd.totalSamples, samples.length);
  const sumCounts = fd.bins.reduce((s, b) => s + b.count, 0);
  assert.equal(sumCounts, samples.length);
  const sumFreq = fd.bins.reduce((s, b) => s + b.frequency, 0);
  assert.ok(Math.abs(sumFreq - 1) < 1e-6);

  const sturges = computeHistogramBins(samples, { binMethod: "sturges" });
  assert.equal(sturges.method, "sturges");
  assert.equal(sturges.binCount, Math.ceil(Math.log2(samples.length) + 1));

  const explicit = computeHistogramBins(samples, { binCount: 5 });
  assert.equal(explicit.method, "explicit");
  assert.equal(explicit.binCount, 5);
  assert.equal(explicit.bins.reduce((s, b) => s + b.count, 0), samples.length);

  // Edge cases: empty and all-identical samples
  const empty = computeHistogramBins([]);
  assert.equal(empty.isEmpty, true);
  assert.equal(empty.bins.length, 0);

  const identical = computeHistogramBins([7, 7, 7, 7]);
  assert.equal(identical.method, "single-value");
  assert.equal(identical.binCount, 1);
  assert.equal(identical.bins[0].count, 4);
});

// ---- 6. Waterfall Geometry ----

test("computeWaterfallGeometry computes cumulative bridge geometry, roles, and connectors", () => {
  const wf = computeWaterfallGeometry({
    id: "cost-bridge",
    data: [
      { label: "Base", value: 100, type: "total" },
      { label: "Caching", value: -35 },
      { label: "Sub-total", type: "subtotal" },
      { label: "Retries", value: 20 },
      { label: "Final", type: "total" },
    ],
  });

  assert.equal(wf.marks.length, 5);
  assert.equal(wf.marks[0].role, "total");
  assert.equal(wf.marks[0].start, 0);
  assert.equal(wf.marks[0].end, 100);

  assert.equal(wf.marks[1].role, "negative");
  assert.equal(wf.marks[1].start, 100);
  assert.equal(wf.marks[1].end, 65);
  assert.equal(wf.marks[1].color, "ansi1");

  assert.equal(wf.marks[2].role, "subtotal");
  assert.equal(wf.marks[2].start, 0);
  assert.equal(wf.marks[2].end, 65);
  assert.equal(wf.marks[2].color, "ansi6");

  assert.equal(wf.marks[3].role, "positive");
  assert.equal(wf.marks[3].start, 65);
  assert.equal(wf.marks[3].end, 85);
  assert.equal(wf.marks[3].color, "ansi2");

  assert.equal(wf.marks[4].role, "total");
  assert.equal(wf.marks[4].start, 0);
  assert.equal(wf.marks[4].end, 85);
  assert.equal(wf.finalTotal, 85);

  assert.equal(wf.connectors.length, 4);
  assert.equal(wf.connectors[0].value, 100);
  assert.equal(wf.connectors[1].value, 65);
});

// ---- 7. Treemap Geometry (Squarified & Hierarchical) ----

test("computeTreemapGeometry tiles [0..1] space with exact area conservation and zero overlaps", () => {
  const tree = computeTreemapGeometry({
    id: "repo-size",
    data: [
      {
        label: "ui",
        children: [
          { label: "charts.js", value: 40 },
          { label: "composites.js", value: 30 },
        ],
      },
      {
        label: "tests",
        children: [
          { label: "charts.test.mjs", value: 20 },
          { label: "core.test.mjs", value: 10 },
        ],
      },
    ],
  });

  assert.equal(tree.marks.length, 4);
  assert.equal(tree.total, 100);
  assert.equal(tree.allSeries.length, 2);

  let areaSum = 0;
  for (const m of tree.marks) {
    assert.ok(m.x >= -1e-9 && m.y >= -1e-9, `Tile ${m.label} negative origin`);
    assert.ok(m.w > 0 && m.h > 0, `Tile ${m.label} must have positive size`);
    assert.ok(m.x + m.w <= 1 + 1e-6, `Tile ${m.label} exceeds right bound`);
    assert.ok(m.y + m.h <= 1 + 1e-6, `Tile ${m.label} exceeds bottom bound`);
    const area = m.w * m.h;
    assert.ok(Math.abs(area - m.share) < 1e-4, `Tile ${m.label} area ${area} should match share ${m.share}`);
    areaSum += area;
  }
  assert.ok(Math.abs(areaSum - 1) < 1e-4, `Total area ${areaSum} should equal 1`);

  // Pairwise non-overlap check
  for (let i = 0; i < tree.marks.length; i++) {
    for (let j = i + 1; j < tree.marks.length; j++) {
      const a = tree.marks[i];
      const b = tree.marks[j];
      const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      assert.ok(
        overlapX <= 1e-5 || overlapY <= 1e-5,
        `Tiles ${a.label} and ${b.label} overlap (${overlapX} x ${overlapY})`,
      );
    }
  }

  // Slice-and-dice layout + non-positive filtering
  const sad = computeTreemapGeometry({
    id: "sad",
    layout: "slice-and-dice",
    data: [
      { label: "A", value: 60 },
      { label: "B", value: 40 },
      { label: "Zero", value: 0 },
      { label: "Neg", value: -5 },
    ],
  });
  assert.equal(sad.marks.length, 2);
  assert.ok(Math.abs(sad.marks[0].w - 0.6) < 1e-6);
  assert.ok(Math.abs(sad.marks[1].w - 0.4) < 1e-6);

  // Hiding a group re-normalizes remaining tiles to full [0..1] area
  const filtered = computeTreemapGeometry(
    {
      id: "tree-hidden",
      data: [
        { label: "ui", children: [{ label: "a.js", value: 30 }, { label: "b.js", value: 20 }] },
        { label: "tests", children: [{ label: "t.mjs", value: 50 }] },
      ],
    },
    new Set(["tests"]),
  );
  assert.equal(filtered.marks.length, 2);
  const filteredArea = filtered.marks.reduce((s, m) => s + m.w * m.h, 0);
  assert.ok(Math.abs(filteredArea - 1) < 1e-4);
});

// ---- 8. BoxPlot Stats & Geometry ----

test("computeBoxPlotStats computes Tukey quantiles, IQR whiskers, outliers, and accepts precomputed objects", () => {
  const stats = computeBoxPlotStats([10, 12, 13, 14, 15, 16, 17, 18, 55]);
  assert.equal(stats.count, 9);
  assert.equal(stats.min, 10);
  assert.equal(stats.max, 55);
  assert.equal(stats.q1, 13);
  assert.equal(stats.median, 15);
  assert.equal(stats.q3, 17);
  assert.equal(stats.iqr, 4);
  assert.equal(stats.whiskerLow, 10);
  assert.equal(stats.whiskerHigh, 18);
  assert.deepEqual(stats.outliers, [55]);

  const pre = computeBoxPlotStats({ min: 2, q1: 10, median: 15, q3: 22, max: 40, outliers: [40] });
  assert.equal(pre.iqr, 12);
  assert.equal(pre.median, 15);
  assert.deepEqual(pre.outliers, [40]);

  assert.equal(computeBoxPlotStats([]), null);

  const geom = computeBoxPlotGeometry({
    id: "bp",
    data: [
      { label: "API", values: [10, 12, 14, 15, 18, 45] },
      { label: "Worker", min: 8, q1: 12, median: 16, q3: 24, max: 30 },
    ],
  });
  assert.equal(geom.marks.length, 2);
  const apiMark = geom.marks[0];
  // Vertical screen coords: smaller y is higher value
  assert.ok(apiMark.whiskerHighPos <= apiMark.q3Pos + 1e-9);
  assert.ok(apiMark.q3Pos <= apiMark.medianPos + 1e-9);
  assert.ok(apiMark.medianPos <= apiMark.q1Pos + 1e-9);
  assert.ok(apiMark.q1Pos <= apiMark.whiskerLowPos + 1e-9);
  assert.equal(apiMark.outlierPositions.length, 1);

  // Horizontal box plot orientation
  const hGeom = computeBoxPlotGeometry({
    id: "bp-h",
    orientation: "horizontal",
    data: [{ label: "API", values: [10, 12, 14, 15, 18, 45] }],
  });
  const hm = hGeom.marks[0];
  assert.ok(hm.whiskerLowPos <= hm.q1Pos + 1e-9);
  assert.ok(hm.q1Pos <= hm.medianPos + 1e-9);
  assert.ok(hm.medianPos <= hm.q3Pos + 1e-9);
  assert.ok(hm.q3Pos <= hm.whiskerHighPos + 1e-9);
});

// ---- 9. Line & Area Geometry ----

test("computeLineAreaGeometry splits null gaps and supports stacked area and numeric time axes", () => {
  const line = computeLineAreaGeometry({
    id: "line-gaps",
    type: "line",
    data: [
      { label: "T1", a: 10, b: 20 },
      { label: "T2", a: 25, b: null },
      { label: "T3", a: null, b: 30 },
      { label: "T4", a: 40, b: 35 },
    ],
    series: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ],
  });
  assert.equal(line.lines.length, 2);
  assert.equal(line.lines[0].segments.length, 2); // [T1,T2] and [T4]
  assert.equal(line.lines[1].segments.length, 2); // [T1] and [T3,T4]

  const area = computeLineAreaGeometry({
    id: "stacked-area",
    type: "area",
    mode: "stacked",
    data: [
      { time: 1700000000000, a: 10, b: 20 },
      { time: 1700000060000, a: 15, b: 25 },
    ],
    series: [
      { id: "a", name: "A" },
      { id: "b", name: "B" },
    ],
  });
  assert.equal(area.numericX, true);
  assert.equal(area.mode, "stacked");
  const bAt0 = area.marks.find(m => m.seriesId === "b" && m.rowIndex === 0);
  assert.equal(bAt0.stackedBase, 10);
  assert.equal(bAt0.stackedTop, 30);
});

// ---- 10. Unified ChartController: Series Toggling, Keyboard Inspection, HitTest, Snapshot ----

test("ChartController supports series toggling, keyboard inspection, hit testing, and multi-instance IDs", () => {
  const c1 = new ChartController({
    id: "chart-alpha",
    type: "bar",
    title: "Throughput",
    data: [
      { label: "Mon", api: 24, worker: 16 },
      { label: "Tue", api: 32, worker: 22 },
    ],
    series: [
      { id: "api", name: "API" },
      { id: "worker", name: "Worker" },
    ],
  });

  const c2 = new ChartController({
    id: "chart-beta",
    type: "bar",
    data: [{ label: "Mon", api: 10 }],
    series: [{ id: "api", name: "API" }],
  });

  assert.notEqual(c1.computeGeometry().marks[0].id, c2.computeGeometry().marks[0].id);
  assert.ok(c1.computeGeometry().marks[0].id.startsWith("chart-alpha-"));
  assert.ok(c2.computeGeometry().marks[0].id.startsWith("chart-beta-"));

  // Keyboard inspection
  assert.equal(c1.activeIndex, null);
  const m0 = c1.nextMark();
  assert.equal(m0.index, 0);
  const m1 = c1.nextMark();
  assert.equal(m1.index, 1);
  const mBack = c1.prevMark();
  assert.equal(mBack.index, 0);
  const mLast = c1.lastMark();
  assert.equal(mLast.index, 3);
  const mFirst = c1.firstMark();
  assert.equal(mFirst.index, 0);

  // Select & clear
  c1.selectMark(2);
  assert.equal(c1.selectedIndex, 2);
  assert.equal(c1.getSelectedMark().index, 2);
  c1.blur();
  assert.equal(c1.hoveredIndex, null);
  assert.equal(c1.activeIndex, 2); // pinned mark remains active

  // handleKey
  assert.equal(c1.handleKey("Escape"), true);
  assert.equal(c1.selectedIndex, null);
  assert.equal(c1.hoveredIndex, null);
  assert.equal(c1.handleKey("ArrowRight"), true);
  assert.equal(c1.hoveredIndex, 0);
  assert.equal(c1.handleKey("Enter"), true);
  assert.equal(c1.selectedIndex, 0);
  assert.equal(c1.handleKey("unknown-key"), false);

  // Legend series toggling
  assert.equal(c1.computeGeometry().marks.length, 4);
  assert.equal(c1.toggleSeries("worker"), false);
  assert.equal(c1.computeGeometry().marks.length, 2);
  assert.equal(c1.isSeriesVisible("worker"), false);
  assert.equal(c1.toggleSeries("api"), false);
  assert.equal(c1.computeGeometry().isEmpty, true);
  c1.showAllSeries();
  assert.equal(c1.computeGeometry().marks.length, 4);

  // Responsive width & snapshot
  assert.equal(c1.setWidth(360), true);
  const snap = c1.snapshot();
  assert.equal(snap.id, "chart-alpha");
  assert.equal(snap.layout_tier, "compact");
  assert.equal(snap.mark_count, 4);

  // Hit test
  const mark = c1.computeGeometry().marks[0];
  const hit = c1.hitTest(mark.x + mark.w / 2, mark.y + mark.h / 2, 400, 220);
  assert.equal(hit, mark.index);

  // Tooltip data
  const tip = c1.getTooltipData(0);
  assert.equal(tip.title, "Mon");
  assert.ok(tip.rows.length >= 1);
});

test("hitChart locates marks across heatmap, treemap, scatter, boxplot, and line", () => {
  const hm = computeChartGeometry({
    type: "heatmap",
    data: [
      { x: "A", y: "1", value: 10 },
      { x: "B", y: "1", value: 20 },
    ],
  });
  assert.equal(hitChart(hm, 0.25, 0.5), 0);
  assert.equal(hitChart(hm, 0.75, 0.5), 1);

  const tm = computeChartGeometry({
    type: "treemap",
    data: [
      { label: "Big", value: 75 },
      { label: "Small", value: 25 },
    ],
  });
  const m0 = tm.marks[0];
  assert.equal(hitChart(tm, m0.x + m0.w / 2, m0.y + m0.h / 2), 0);

  const sc = computeChartGeometry({
    type: "scatter",
    data: [
      { label: "P1", x: 0, y: 0 },
      { label: "P2", x: 100, y: 100 },
    ],
  });
  assert.equal(hitChart(sc, sc.marks[1].x, sc.marks[1].y, 300, 200), 1);
  assert.equal(hitChart(sc, -0.1, 0.5), null);
});

// ---- 11. CSV & JSON Export ----

test("exportChartData outputs RFC-4180 CSV and valid JSON across all chart types", () => {
  const ctrl = new ChartController({
    id: "export-bar",
    type: "bar",
    title: "Latency, \"P95\"",
    data: [
      { label: 'Edge, "EU"', api: 42, worker: 18 },
      { label: "Search\nIndexer", api: 142, worker: 64 },
    ],
    series: [
      { id: "api", name: "API" },
      { id: "worker", name: "Worker" },
    ],
  });

  // Hide worker and verify CSV respects hidden series
  ctrl.toggleSeries("worker");
  const csvFiltered = ctrl.exportChartData("csv");
  const lines = csvFiltered.split("\n");
  assert.equal(lines[0], "label,api");
  assert.ok(csvFiltered.includes('"Edge, ""EU"""'));
  assert.ok(csvFiltered.includes('"Search\nIndexer"'));

  // includeHidden restores hidden series
  const csvAll = ctrl.exportChartData("csv", { includeHidden: true });
  assert.equal(csvAll.split("\n")[0], "label,api,worker");

  // JSON export
  const json = JSON.parse(ctrl.exportChartData("json"));
  assert.equal(json.id, "export-bar");
  assert.equal(json.type, "bar");
  assert.equal(json.rows.length, 2);
  assert.deepEqual(json.columns, ["label", "api"]);

  // Other chart types export cleanly
  for (const cfg of [
    { id: "e-hm", type: "heatmap", data: [{ x: "A", y: "1", value: 5 }] },
    { id: "e-sc", type: "scatter", data: [{ label: "P1", x: 1, y: 2, r: 5 }] },
    { id: "e-hist", type: "histogram", data: [1, 2, 3, 4, 5] },
    { id: "e-wf", type: "waterfall", data: [{ label: "Start", value: 10, type: "total" }] },
    { id: "e-tm", type: "treemap", data: [{ label: "A", value: 50 }, { label: "B", value: 50 }] },
    { id: "e-bp", type: "boxplot", data: [{ label: "G1", values: [1, 2, 3, 4, 5] }] },
    { id: "e-ln", type: "line", data: [{ label: "T1", value: 10 }, { label: "T2", value: 20 }] },
  ]) {
    const c = exportChartData(cfg, "csv");
    const j = JSON.parse(exportChartData(cfg, "json"));
    assert.ok(c.includes("\n"), `CSV for ${cfg.type} should have header and data row`);
    assert.equal(j.type, cfg.type);
    assert.ok(j.rows.length >= 1);
  }

  assert.throws(() => exportChartData(ctrl, "xml"), /Unsupported export format/);
});

// ---- 12. Native GPUI Renderer (charts.js) Smoke & Multi-Instance / scopeUI Tests ----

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

function makeNode(tag, initialId = null, extra = {}) {
  const node = { __tag: tag, __id: initialId, __children: [], __attrs: { ...extra }, __handlers: {} };
  const proxy = new Proxy(node, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === "id") return value => { target.__id = value; return proxy; };
      if (prop === "child" || prop === "content" || prop === "trigger") {
        return child => { if (child != null) target.__children.push(child); return proxy; };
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
  for (const child of node.__children ?? []) collectIds(child, out);
  return out;
}

globalThis.__CHARTS_TEST_ENV__ = mockEnv;
globalThis.__CHARTS_MAKE_NODE__ = makeNode;
globalThis.window = {
  paint_path(path, paint) {
    return makeNode("paint_path", null, { path, paint });
  },
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "herdr" || specifier === "gpui-kit" || specifier === "gpui-base") {
      return { shortCircuit: true, url: `mock-charts://${specifier}` };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock-charts://herdr") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const env = globalThis.__CHARTS_TEST_ENV__;
          export const theme = () => env.theme;
          export const settings = () => ({ zoom: env.zoom });
          export const checking = () => env.checking;
          export const shared = key => env.sharedStore.get(key);
          export const setShared = (key, value) => env.sharedStore.set(key, value);
        `,
      };
    }
    if (url === "mock-charts://gpui-kit") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const make = globalThis.__CHARTS_MAKE_NODE__;
          export class View {}
          export const div = () => make("div");
          export const svg = path => make("svg", null, { path });
          export const Background = {
            solid(color) {
              return { color, opacity(v) { return { color, opacity: v }; } };
            },
          };
          export const PathBuilder = {
            stroke(width) {
              const ops = [];
              const b = {
                move_to(x, y) { ops.push(["M", x, y]); return b; },
                line_to(x, y) { ops.push(["L", x, y]); return b; },
                close() { ops.push(["Z"]); return b; },
                build() { return { kind: "stroke", width, ops }; },
              };
              return b;
            },
            fill() {
              const ops = [];
              const b = {
                move_to(x, y) { ops.push(["M", x, y]); return b; },
                line_to(x, y) { ops.push(["L", x, y]); return b; },
                close() { ops.push(["Z"]); return b; },
                build() { return { kind: "fill", ops }; },
              };
              return b;
            },
          };
        `,
      };
    }
    if (url === "mock-charts://gpui-base") {
      return {
        shortCircuit: true,
        format: "module",
        source: `
          const make = globalThis.__CHARTS_MAKE_NODE__;
          export const h_flex = () => make("h_flex");
          export const v_flex = () => make("v_flex");
          export const Button = { new: id => make("Button", id) };
          export const Popup = { new: (id, trigger) => make("Popup", id).child(trigger) };
          export const Progress = { new: id => make("Progress", id) };
          export const ProgressTrack = { new: () => make("ProgressTrack") };
          export const ProgressIndicator = { new: () => make("ProgressIndicator") };
        `,
      };
    }
    return nextLoad(url, context);
  },
});

function makeMockCx() {
  let released = 0;
  let notified = 0;
  return {
    get released() { return released; },
    get notified() { return notified; },
    notify() { notified++; },
    stop_propagation() {},
    write_to_clipboard(text) { this.clipboard = text; },
    focus_handle() {
      return {
        focus() {},
        release() { released++; },
      };
    },
  };
}

test("GPUI charts.js renders all 9 chart types, prefixes all IDs, and manages scopeUI lifecycle", async () => {
  const chartsMod = await import("../ui/charts.js");
  const { ChartController: GpuiChartController, AnalyticalChart } = chartsMod;
  assert.equal(typeof AnalyticalChart, "function");

  const configs = [
    { id: "g-bar", type: "bar", mode: "stacked", title: "Stacked Bar", data: [{ label: "A", s1: 10, s2: 20 }], series: [{ id: "s1", name: "S1" }, { id: "s2", name: "S2" }] },
    { id: "g-hbar", type: "bar", orientation: "horizontal", title: "Horiz Bar", data: [{ label: "A", value: 42 }] },
    { id: "g-hm", type: "heatmap", title: "Heat", data: [{ x: "M", y: "9", value: 12 }, { x: "T", y: "9", value: 30 }] },
    { id: "g-sc", type: "scatter", title: "Scatter", data: [{ label: "P1", x: 1, y: 2, r: 10 }, { label: "P2", x: 4, y: 8, r: 30 }] },
    { id: "g-hist", type: "histogram", title: "Hist", data: [1, 2, 2, 3, 4, 5, 8, 9] },
    { id: "g-wf", type: "waterfall", title: "Bridge", data: [{ label: "Base", value: 50, type: "total" }, { label: "Delta", value: -15 }, { label: "End", type: "total" }] },
    { id: "g-tm", type: "treemap", title: "Tree", data: [{ label: "Core", value: 60 }, { label: "Tests", value: 40 }] },
    { id: "g-bp", type: "boxplot", title: "Box", data: [{ label: "API", values: [10, 12, 14, 16, 18, 40] }] },
    { id: "g-line", type: "line", title: "Line", data: [{ label: "T1", v: 10 }, { label: "T2", v: 25 }], series: [{ id: "v", name: "V" }] },
    { id: "g-area", type: "area", title: "Area", data: [{ label: "T1", v: 10 }, { label: "T2", v: 25 }], series: [{ id: "v", name: "V" }] },
    { id: "g-empty", type: "bar", title: "Empty", data: [] },
  ];

  mockEnv.sharedStore.clear();

  for (const cfg of configs) {
    const cx = makeMockCx();
    const ctrl = new GpuiChartController();
    ctrl.init({ ...cfg, expose: true, width: 380 }, cx);
    if (!ctrl.computeGeometry().isEmpty) {
      ctrl.nextMark();
    }
    const tree = ctrl.render(cx);
    const ids = collectIds(tree);
    assert.ok(ids.length > 0, `Chart ${cfg.id} should render IDs`);
    for (const elementId of ids) {
      assert.ok(elementId.startsWith(cfg.id), `Element ID "${elementId}" must be prefixed with "${cfg.id}"`);
    }

    const scopeKey = [...mockEnv.sharedStore.keys()].find(k => k.endsWith(`.chart.${cfg.id}`));
    assert.ok(scopeKey, `Expected scopeUI snapshot for ${cfg.id}`);
    assert.equal(mockEnv.sharedStore.get(scopeKey).state.mounted, true);

    ctrl.close();
    assert.equal(cx.released, 1);
    assert.equal(mockEnv.sharedStore.get(scopeKey).state.mounted, false);
  }

  // Verify AnalyticalChart View lifecycle, keyboard handler, and CSV export handler
  const findById = (node, targetId) => {
    if (!node || typeof node !== "object") return null;
    if (node.__id === targetId) return node;
    for (const c of node.__children ?? []) {
      const hit = findById(c, targetId);
      if (hit) return hit;
    }
    return null;
  };

  const viewCx = makeMockCx();
  const view = new AnalyticalChart();
  view.init(
    {
      id: "view-chart",
      type: "bar",
      title: "View Test",
      data: [{ label: "Q1", a: 10, b: 20 }],
      series: [{ id: "a", name: "A" }, { id: "b", name: "B" }],
    },
    viewCx,
  );
  const rendered = view.render(viewCx);
  const csvBtn = findById(rendered, "view-chart-export-csv");
  assert.ok(csvBtn, "Expected CSV export button");
  csvBtn.__handlers.on_click({}, viewCx);
  assert.equal(viewCx.clipboard, "label,a,b\nQ1,10,20");

  assert.equal(view.controller.key({ key: "right" }, viewCx), true);
  assert.equal(view.controller.hoveredIndex, 0);
  view.update({ title: "Updated Title" });
  assert.equal(view.controller.config.title, "Updated Title");
  view.close();
  assert.equal(viewCx.released, 1);
});
