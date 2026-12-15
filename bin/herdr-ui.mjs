#!/usr/bin/env node
/**
 * herdr-ui — shadcn-style component installer for Herdr native GPUI mods.
 * Zero external dependencies (Node built-ins only).
 *
 * Commands:
 *   herdr-ui list
 *   herdr-ui init <mod-name> [--home <dir>] [--force]
 *   herdr-ui add <mod-name> <component...> [--home <dir>] [--force]
 *   herdr-ui diff <mod-name> [--home <dir>]
 *   herdr-ui update <mod-name> [--home <dir>] [--force]
 *   herdr-ui skill install [--agent agents|claude|codex|cursor|gemini|all] [--scope global|project] [--dir <path>] [--force] [--dry-run]
 *   herdr-ui skill print
 *   herdr-ui skill path
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installGallery, openGallery, removeGallery } from "./gallery.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REGISTRY_ROOT = path.resolve(SCRIPT_DIR, "..", "gallery", "mods", "herdr-ui", "ui");
export const DEFAULT_SKILL_ROOT = path.resolve(SCRIPT_DIR, "..", "skills", "herdr-ui");
export const SKILL_NAME = "herdr-ui";
export const SKILL_AGENT_DIRS = Object.freeze({
  agents: path.join(".agents", "skills"),
  claude: path.join(".claude", "skills"),
  codex: path.join(".codex", "skills"),
  cursor: path.join(".cursor", "skills"),
  gemini: path.join(".gemini", "skills"),
});

export const BARREL_MODULES = [
  { file: "config.js", exportDefaultAs: null },
  { file: "ui-state-model.js", exportDefaultAs: null },
  { file: "lifecycle.js", exportDefaultAs: null },
  { file: "core.js", exportDefaultAs: null },
  { file: "data-model.js", exportDefaultAs: null },
  { file: "data.js", exportDefaultAs: null },
  { file: "forms-model.js", exportDefaultAs: null, named: ["isOptionDisabled", "normalizeOption"] },
  { file: "forms.js", exportDefaultAs: null },
  { file: "sparkline-model.js", exportDefaultAs: null },
  { file: "sparkline.js", exportDefaultAs: "Sparkline" },
  { file: "toasts.js", exportDefaultAs: null },
  { file: "model.js", exportDefaultAs: null },
  { file: "composites.js", exportDefaultAs: null },
  { file: "tree-grid.js", exportDefaultAs: null },
  {
    file: "timeline-gantt.js",
    exportDefaultAs: null,
    named: [
      "TimelineGanttController",
      "TimelineGantt",
      "TIMELINE_STATUSES",
      "TimelineGanttModel",
      "computeBarGeometry as computeTimelineBarGeometry",
      "computeMilestoneGeometry",
      "computeTimeBounds",
      "computeTimeTicks",
      "formatTimelineDuration",
      "formatTimelineTick",
      "getTimelineStatusMeta",
      "normalizeMilestone",
      "normalizeTimelineItem",
      "normalizeTimelineKey",
      "panWindow",
      "toEpochMs",
      "zoomWindow",
    ],
  },
  { file: "structured-form.js", exportDefaultAs: null },
  {
    file: "master-detail-model.js",
    exportDefaultAs: null,
    named: [
      "DEFAULT_SPLIT_BREAKPOINT",
      "DEFAULT_SPLIT_RATIO",
      "MIN_SPLIT_RATIO",
      "MAX_SPLIT_RATIO",
      "DETAIL_FIELD_TYPES",
      "normalizeKey",
      "getFieldValue",
      "normalizeDetailFields",
      "projectDetail",
      "filterSortMasterRecords",
    ],
  },
  {
    file: "master-detail.js",
    exportDefaultAs: null,
    named: [
      "MasterDetailController",
      "MasterDetail",
      "MasterDetailModel",
      "resolveLayoutMode",
      "resolveSplitLayout",
    ],
  },
  {
    file: "comparison-matrix-model.js",
    exportDefaultAs: null,
    named: [
      "COMPACT_MATRIX_BREAKPOINT",
      "DEFAULT_DISAGREEMENT_SPREAD",
      "DEFAULT_EVALUATOR_SPREAD",
      "COMPARISON_CELL_TYPES",
      "cellKey",
      "normalizeOptions",
      "normalizeCriteria",
      "inferCellType",
      "normalizeCells",
      "extractNumericScore",
      "resolveRecommendation",
    ],
  },
  {
    file: "comparison-matrix.js",
    exportDefaultAs: null,
    named: [
      "ComparisonMatrixController",
      "ComparisonMatrix",
      "ComparisonMatrixModel",
      "computeTotals",
      "detectDisagreements",
      "resolveMatrixLayoutMode",
    ],
  },
  { file: "charts-model.js", exportDefaultAs: null, named: ["ChartController as ChartModelController"] },
  {
    file: "charts.js",
    exportDefaultAs: null,
    named: [
      "renderAnalyticalChart",
      "ChartController",
      "AnalyticalChart",
      "CHART_TYPES",
      "CHART_PALETTE",
      "resolveResponsiveLayout",
      "computeNiceTicks",
      "computeLinearScale",
      "formatChartValue",
      "normalizeChartType",
      "normalizeChartConfig",
      "computeBarGeometry",
      "computeHeatmapGeometry",
      "computeScatterGeometry",
      "computeHistogramBins",
      "computeWaterfallGeometry",
      "computeTreemapGeometry",
      "computeBoxPlotStats",
      "computeBoxPlotGeometry",
      "computeLineAreaGeometry",
      "computeChartGeometry",
      "hitChart",
      "exportChartData",
    ],
  },
  {
    file: "flow-model.js",
    exportDefaultAs: null,
    named: [
      "LAYOUT_DIRECTIONS",
      "LAYOUT_MODES",
      "HIGHLIGHT_MODES",
      "GROUP_PADDING",
      "COLLAPSED_GROUP_SIZE",
      "FLOW_LIMITS",
    ],
  },
  {
    file: "flow.js",
    exportDefaultAs: null,
    named: [
      "FlowGraphController",
      "FlowGraph",
      "FLOW_SCHEMA_VERSION",
      "NODE",
      "NODE_TYPES",
      "NODE_STATUSES",
      "FlowController",
      "clamp as flowClamp",
      "clone",
      "nodeWidth",
      "nodeHeight",
      "nodeRect",
      "screenPoint",
      "worldPoint",
      "zoomAt",
      "graphBounds",
      "fitGraph",
      "port",
      "flowTarget",
      "edgeCurve",
      "curvePoint",
      "hitEdge",
      "connectionError",
      "moveNode",
      "moveNodes",
      "removeSelection",
      "restoreFlow",
      "validateGraphJson",
      "computeAutoLayout",
      "computeVisibleGraph",
      "computeDependencies",
      "computeCriticalPath",
      "searchGraphNodes",
      "sampleFlow",
    ],
  },
  {
    file: "artifact-model.js",
    exportDefaultAs: null,
    named: [
      "ALLOWLISTED_SOURCE_MODES",
      "ALLOWLISTED_TONES",
      "ALLOWLISTED_LINK_EVENTS",
      "ALLOWLISTED_LINK_ACTIONS",
      "ALLOWLISTED_SPARKLINE_TYPES",
      "ALLOWLISTED_PLOT_CHART_TYPES",
      "ALLOWLISTED_FORM_FIELD_TYPES",
      "ALLOWLISTED_FORM_MODES",
      "ALLOWLISTED_FLOW_NODE_TYPES",
      "ALLOWLISTED_FLOW_NODE_STATUSES",
      "RESERVED_KEYS",
    ],
  },
  {
    file: "artifact.js",
    exportDefaultAs: null,
    named: [
      "renderUnknownBlockFallback",
      "DEFAULT_BLOCK_RENDERERS",
      "ArtifactHost",
      "ArtifactView",
      "ARTIFACT_SCHEMA_VERSION",
      "ALLOWLISTED_BLOCK_TYPES",
      "ALLOWLISTED_DOCUMENT_KINDS",
      "ALLOWLISTED_ASYNC_STATUSES",
      "ALLOWLISTED_DASHBOARD_PRESETS",
      "ArtifactValidationError",
      "validateArtifact",
      "validateArtifactDocument",
      "parseArtifact",
      "resolveResponsiveTier",
      "resolveMetricsColumns",
      "resolveMasterDetailMode",
      "resolveDashboardLayout",
      "parseMarkdownInline",
      "parseMarkdownBlocks",
      "evaluateVisibleWhen",
      "ArtifactController",
    ],
  },
];

export const BASE_ICONS = [
  "activity.svg",
  "alert.svg",
  "check.svg",
  "chevron-down.svg",
  "chevron-right.svg",
  "circle.svg",
  "clock.svg",
  "close.svg",
  "down.svg",
  "edit.svg",
  "filter.svg",
  "inspect.svg",
  "layers.svg",
  "left.svg",
  "more.svg",
  "plus.svg",
  "right.svg",
  "search.svg",
  "settings.svg",
  "spinner.svg",
  "undo.svg",
];

export const REGISTRY = {
  core: {
    description:
      "Primitives (Button, IconButton, Badge, Card, Section, Divider, Alert, EmptyState, Spinner, Skeleton, ProgressBar, StatCard, KeyValue, CodeBlock, CopyButton, Kbd, Breadcrumb, Steps), config & UIHost lifecycle",
    deps: [],
    files: ["config.js", "ui-state-model.js", "lifecycle.js", "core.js"],
    icons: BASE_ICONS,
  },
  data: {
    description:
      "Async DataStateView, FreshnessBadge, DataSourceController, LinkBus, WidgetApiController, ViewStateStore & NotificationInbox",
    deps: ["core"],
    files: ["data-model.js", "data.js"],
    icons: ["activity.svg", "check.svg", "clock.svg", "close.svg"],
  },
  forms: {
    description:
      "FormField, StyledInput, StyledTextarea, StyledCheckbox, StyledSwitch, StyledRadioGroup, SegmentedControl, SelectController, ComboboxController, DropdownMenuController, FilterBarController, openConfirmDialog & openDrawer",
    deps: ["core"],
    files: ["forms-model.js", "forms.js"],
    icons: ["check.svg", "close.svg", "search.svg", "filter.svg", "chevron-down.svg", "chevron-right.svg", "more.svg"],
  },
  sparkline: {
    description: "SparklineController & Sparkline micro-charts (10 chart types)",
    deps: ["core"],
    files: ["sparkline-model.js", "sparkline.js"],
    icons: [],
  },
  toasts: {
    description: "Scoped ToastCenter & createToastTransport / createWorkbenchToastTransport adapter",
    deps: ["core"],
    files: ["toasts.js"],
    icons: [],
  },
  table: {
    description: "Multi-instance DataTableController with column filters, grouping, aggregates, CSV/JSON export, sorting, pagination, expandable details & inline sparklines",
    deps: ["core", "sparkline"],
    files: ["model.js", "composites.js"],
    icons: ["chevron-down.svg", "chevron-right.svg", "search.svg", "close.svg", "check.svg", "filter.svg"],
  },
  chart: {
    description: "Multi-instance TimeSeriesController with hover, keyboard inspection & drag-to-zoom",
    deps: ["core", "sparkline"],
    files: ["model.js", "composites.js"],
    icons: ["activity.svg", "close.svg"],
  },
  tabs: {
    description: "Keyboard-accessible TabStripController (pill & underline variants)",
    deps: ["core", "sparkline"],
    files: ["model.js", "composites.js"],
    icons: ["layers.svg"],
  },
  "command-palette": {
    description: "Standalone searchable CommandPaletteController with keyboard navigation",
    deps: ["core", "sparkline"],
    files: ["model.js", "composites.js"],
    icons: ["search.svg", "close.svg", "chevron-right.svg"],
  },
  "tree-grid": {
    description: "Hierarchical TreeGridController / TreeGrid with expand/collapse, search, sorting, responsive columns & keyboard navigation",
    deps: ["core"],
    files: ["tree-grid-model.js", "tree-grid.js"],
    icons: ["check.svg", "chevron-down.svg", "chevron-right.svg", "layers.svg", "search.svg"],
  },
  gantt: {
    description: "TimelineGanttController / TimelineGantt execution timeline with bars, milestones, zoom/pan & detail inspection",
    deps: ["core"],
    files: ["timeline-gantt-model.js", "timeline-gantt.js"],
    icons: ["clock.svg", "chevron-down.svg", "chevron-right.svg"],
  },
  "timeline-gantt": {
    preset: true,
    description: "Alias for gantt (TimelineGanttController / TimelineGantt)",
    deps: ["gantt"],
    files: [],
    icons: [],
  },
  "structured-form": {
    description: "Schema-driven StructuredFormController / StructuredForm with conditional fields, validation, diff & draft/review/submit workflow",
    deps: ["core", "forms"],
    files: ["structured-form-model.js", "structured-form.js"],
    icons: ["check.svg", "alert.svg", "undo.svg"],
  },
  "master-detail": {
    description: "Responsive MasterDetailController / MasterDetail split-pane or stacked inspector with keyboard navigation",
    deps: ["core"],
    files: ["master-detail-model.js", "master-detail.js"],
    icons: ["chevron-right.svg", "inspect.svg", "left.svg", "right.svg", "search.svg"],
  },
  comparison: {
    description: "ComparisonMatrixController / ComparisonMatrix weighted option scoring, disagreement highlights & recommendation summary",
    deps: ["core"],
    files: ["comparison-matrix-model.js", "comparison-matrix.js"],
    icons: ["alert.svg", "check.svg", "close.svg", "filter.svg", "inspect.svg", "layers.svg"],
  },
  "comparison-matrix": {
    preset: true,
    description: "Alias for comparison (ComparisonMatrixController / ComparisonMatrix)",
    deps: ["comparison"],
    files: [],
    icons: [],
  },
  charts: {
    description: "Unified AnalyticalChart / ChartController engine (bar, heatmap, scatter, histogram, waterfall, treemap, boxplot, line, area) with CSV/JSON export",
    deps: ["core"],
    files: ["charts-model.js", "charts.js"],
    icons: ["activity.svg", "layers.svg"],
  },
  flow: {
    description: "FlowGraphController / FlowGraph DAG/workflow canvas with auto-layout, collapsible groups, read-only mode, search/focus & critical-path highlighting",
    deps: ["core"],
    files: ["flow-model.js", "flow.js"],
    icons: ["activity.svg", "branch.svg", "chevron-down.svg", "chevron-right.svg", "close.svg", "inspect.svg", "layers.svg", "left.svg", "right.svg", "search.svg", "undo.svg"],
  },
  artifact: {
    description: "Allowlisted declarative ArtifactHost / ArtifactView / ArtifactController (13 block types, safe fallbacks, link bus & Widget API)",
    deps: [
      "core",
      "data",
      "forms",
      "sparkline",
      "table",
      "chart",
      "tabs",
      "tree-grid",
      "structured-form",
      "master-detail",
      "comparison",
      "charts",
      "flow",
    ],
    files: ["artifact-model.js", "artifact.js"],
    icons: ["filter.svg", "inspect.svg", "layers.svg"],
  },
  all: {
    preset: true,
    description: "Install all Herdr UI components and icons",
    deps: [
      "core",
      "data",
      "forms",
      "sparkline",
      "toasts",
      "table",
      "chart",
      "tabs",
      "command-palette",
      "tree-grid",
      "gantt",
      "structured-form",
      "master-detail",
      "comparison",
      "charts",
      "flow",
      "artifact",
    ],
    files: [],
    icons: ["*"],
  },
};

export function sha256(bufOrString) {
  return crypto.createHash("sha256").update(bufOrString).digest("hex");
}

export function resolveHerdrHome(explicitHome = null) {
  if (explicitHome) return path.resolve(explicitHome);
  if (process.env.HERDR_APP_HOME) return path.resolve(process.env.HERDR_APP_HOME);
  return path.join(os.homedir(), ".config", "herdr-app");
}

export function validateModName(modName) {
  if (!modName || typeof modName !== "string") {
    throw new Error("Missing <mod-name>. Example: herdr-ui init my-mod");
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(modName) || modName.includes("..")) {
    throw new Error(`Invalid mod name "${modName}". Use letters, numbers, '.', '_' or '-' (no path separators).`);
  }
}

export function resolveClosure(names) {
  const visited = new Set();
  const ordered = [];

  function visit(name) {
    if (!Object.prototype.hasOwnProperty.call(REGISTRY, name)) {
      const valid = Object.keys(REGISTRY).join(", ");
      throw new Error(`Unknown component "${name}". Available: ${valid}`);
    }
    if (visited.has(name)) return;
    visited.add(name);
    const entry = REGISTRY[name];
    for (const dep of entry.deps) visit(dep);
    if (!entry.preset) ordered.push(name);
  }

  for (const name of names) visit(name);
  return ordered;
}

export function listRegistryIcons(registryRoot) {
  const iconsDir = path.join(registryRoot, "icons");
  if (!fs.existsSync(iconsDir)) return [];
  return fs
    .readdirSync(iconsDir)
    .filter((f) => f.endsWith(".svg"))
    .sort();
}

export function collectAssets(components, registryRoot, includeAllIcons = false) {
  const files = new Set();
  const icons = new Set();
  const availableIcons = new Set(listRegistryIcons(registryRoot));

  for (const comp of components) {
    const entry = REGISTRY[comp];
    if (!entry) continue;
    for (const f of entry.files) files.add(f);
    for (const icon of entry.icons) {
      if (icon === "*") {
        for (const avail of availableIcons) icons.add(avail);
      } else if (availableIcons.has(icon)) {
        icons.add(icon);
      }
    }
  }

  if (includeAllIcons) {
    for (const avail of availableIcons) icons.add(avail);
  }

  return {
    files: [...files],
    icons: [...icons].sort(),
  };
}

export function stampConfigSource(sourceText, modName) {
  const targetIconPrefix = `mods/${modName}/ui/icons`;
  let stamped = sourceText
    .replace(/mods\/herdr-ui\/ui\/icons/g, targetIconPrefix)
    .replace(/(modName\s*:\s*)(["'])herdr-ui\2/g, `$1$2${modName}$2`)
    .replace(/(modName\s*=\s*)(["'])herdr-ui\2/g, `$1$2${modName}$2`);

  // Verify stamp took effect even if config.js formatting evolves.
  if (!stamped.includes(targetIconPrefix)) {
    throw new Error(`Failed to stamp iconPrefix "${targetIconPrefix}" into config.js`);
  }
  return stamped;
}

export function getRegistryFileBuffer(relPath, modName, registryRoot) {
  const fullPath = path.join(registryRoot, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Registry file missing: ${fullPath}`);
  }
  if (relPath === "config.js") {
    const raw = fs.readFileSync(fullPath, "utf8");
    return Buffer.from(stampConfigSource(raw, modName), "utf8");
  }
  return fs.readFileSync(fullPath);
}

export function generateIndexJs(installedFilesSet) {
  const lines = [
    "// Auto-generated by herdr-ui. Re-run `herdr-ui add` or `herdr-ui update` to refresh.",
    "",
  ];
  for (const mod of BARREL_MODULES) {
    if (!installedFilesSet.has(mod.file)) continue;
    if (Array.isArray(mod.named) && mod.named.length > 0) {
      lines.push(`export {\n  ${mod.named.join(",\n  ")},\n} from "./${mod.file}";`);
    } else {
      lines.push(`export * from "./${mod.file}";`);
    }
    if (mod.exportDefaultAs) {
      lines.push(`export { default as ${mod.exportDefaultAs} } from "./${mod.file}";`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

function readManifest(uiDir) {
  const manifestPath = path.join(uiDir, "manifest.json");
  if (!fs.existsSync(manifestPath)) return null;
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

function writeManifest(uiDir, manifest) {
  const manifestPath = path.join(uiDir, "manifest.json");
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

function writeFileEnsuringDir(filePath, buffer) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buffer);
}

function installComponents({ modName, requestedComponents, homeDir, registryRoot, force = false, isInit = false }) {
  validateModName(modName);
  const modDir = path.join(homeDir, "mods", modName);
  const uiDir = path.join(modDir, "ui");
  fs.mkdirSync(uiDir, { recursive: true });

  const existingManifest = readManifest(uiDir);
  const includeAllIcons = requestedComponents.includes("all");
  const priorComponents = existingManifest?.components ?? [];
  const mergedRequested = isInit
    ? ["core", ...priorComponents]
    : ["core", ...priorComponents, ...requestedComponents];
  const resolvedComponents = resolveClosure(mergedRequested);

  const { files, icons } = collectAssets(resolvedComponents, registryRoot, includeAllIcons);
  const allRelPaths = [...files, ...icons.map((i) => `icons/${i}`)];

  const manifestFiles = { ...(existingManifest?.files ?? {}) };
  const results = {
    modName,
    uiDir,
    components: resolvedComponents,
    written: [],
    skippedModified: [],
    unchanged: [],
  };

  for (const relPath of allRelPaths) {
    const destPath = path.join(uiDir, relPath);
    const registryBuf = getRegistryFileBuffer(relPath, modName, registryRoot);
    const registryHash = sha256(registryBuf);
    const prevEntry = manifestFiles[relPath];

    if (fs.existsSync(destPath)) {
      const currentBuf = fs.readFileSync(destPath);
      const currentHash = sha256(currentBuf);

      if (currentHash === registryHash) {
        manifestFiles[relPath] = { sha256: registryHash };
        results.unchanged.push(relPath);
        continue;
      }

      const locallyModified = prevEntry ? currentHash !== prevEntry.sha256 : true;
      if (locallyModified && !force) {
        results.skippedModified.push(relPath);
        continue;
      }
    }

    writeFileEnsuringDir(destPath, registryBuf);
    manifestFiles[relPath] = { sha256: registryHash };
    results.written.push(relPath);
  }

  const installedTopLevelFiles = new Set(
    Object.keys(manifestFiles).filter((rel) => !rel.includes("/") && fs.existsSync(path.join(uiDir, rel)))
  );
  const indexContent = generateIndexJs(installedTopLevelFiles);
  fs.writeFileSync(path.join(uiDir, "index.js"), indexContent, "utf8");

  const nextManifest = {
    schemaVersion: 1,
    modName,
    iconPrefix: `mods/${modName}/ui/icons`,
    components: resolvedComponents,
    files: Object.fromEntries(Object.entries(manifestFiles).sort(([a], [b]) => a.localeCompare(b))),
    updatedAt: new Date().toISOString(),
  };
  writeManifest(uiDir, nextManifest);

  return results;
}

export function cmdList() {
  const lines = ["Herdr UI Registry Components:", ""];
  for (const [name, entry] of Object.entries(REGISTRY)) {
    const tag = entry.preset ? " [preset]" : entry.deps.length ? ` (deps: ${entry.deps.join(", ")})` : "";
    lines.push(`  ${name.padEnd(18)} ${entry.description}${tag}`);
  }
  lines.push("");
  lines.push("Examples:");
  lines.push("  herdr-ui init my-mod");
  lines.push("  herdr-ui add my-mod forms table chart toasts");
  lines.push("  herdr-ui diff my-mod");
  lines.push("  herdr-ui update my-mod");
  return lines.join("\n");
}

export function cmdInit({ modName, homeDir, registryRoot, force = false }) {
  return installComponents({
    modName,
    requestedComponents: ["core"],
    homeDir,
    registryRoot,
    force,
    isInit: true,
  });
}

export function cmdAdd({ modName, components, homeDir, registryRoot, force = false }) {
  if (!components || components.length === 0) {
    throw new Error("Specify at least one component to add. Run `herdr-ui list` to see available components.");
  }
  return installComponents({
    modName,
    requestedComponents: components,
    homeDir,
    registryRoot,
    force,
    isInit: false,
  });
}

export function cmdDiff({ modName, homeDir, registryRoot }) {
  validateModName(modName);
  const uiDir = path.join(homeDir, "mods", modName, "ui");
  const manifest = readManifest(uiDir);
  if (!manifest) {
    throw new Error(`No ui/manifest.json found for mod "${modName}" in ${uiDir}. Run \`herdr-ui init ${modName}\` first.`);
  }

  const entries = [];
  for (const [relPath, meta] of Object.entries(manifest.files ?? {})) {
    const destPath = path.join(uiDir, relPath);
    const registryFullPath = path.join(registryRoot, relPath);
    const registryExists = fs.existsSync(registryFullPath);
    const registryHash = registryExists ? sha256(getRegistryFileBuffer(relPath, modName, registryRoot)) : null;

    if (!fs.existsSync(destPath)) {
      entries.push({ file: relPath, status: "missing" });
      continue;
    }

    const currentHash = sha256(fs.readFileSync(destPath));
    const manifestHash = meta?.sha256 ?? null;

    if (registryHash && currentHash === registryHash) {
      entries.push({ file: relPath, status: "clean" });
    } else if (manifestHash && currentHash === manifestHash && registryHash && manifestHash !== registryHash) {
      entries.push({ file: relPath, status: "outdated" });
    } else if (manifestHash && currentHash !== manifestHash && (!registryHash || manifestHash === registryHash)) {
      entries.push({ file: relPath, status: "modified" });
    } else {
      entries.push({ file: relPath, status: "modified+outdated" });
    }
  }

  const summary = {
    clean: entries.filter((e) => e.status === "clean").length,
    modified: entries.filter((e) => e.status === "modified").length,
    outdated: entries.filter((e) => e.status === "outdated").length,
    "modified+outdated": entries.filter((e) => e.status === "modified+outdated").length,
    missing: entries.filter((e) => e.status === "missing").length,
  };

  return { modName, uiDir, entries, summary };
}

export function cmdUpdate({ modName, homeDir, registryRoot, force = false }) {
  const diff = cmdDiff({ modName, homeDir, registryRoot });
  const uiDir = diff.uiDir;
  const manifest = readManifest(uiDir);

  const updated = [];
  const skippedModified = [];
  const clean = [];

  for (const item of diff.entries) {
    if (item.status === "clean") {
      clean.push(item.file);
      continue;
    }
    if ((item.status === "modified" || item.status === "modified+outdated") && !force) {
      skippedModified.push(item.file);
      continue;
    }
    // outdated, missing, or --force on modified
    const registryFullPath = path.join(registryRoot, item.file);
    if (!fs.existsSync(registryFullPath)) continue;
    const registryBuf = getRegistryFileBuffer(item.file, modName, registryRoot);
    writeFileEnsuringDir(path.join(uiDir, item.file), registryBuf);
    manifest.files[item.file] = { sha256: sha256(registryBuf) };
    updated.push(item.file);
  }

  const installedTopLevelFiles = new Set(
    Object.keys(manifest.files ?? {}).filter((rel) => !rel.includes("/") && fs.existsSync(path.join(uiDir, rel)))
  );
  fs.writeFileSync(path.join(uiDir, "index.js"), generateIndexJs(installedTopLevelFiles), "utf8");

  manifest.updatedAt = new Date().toISOString();
  writeManifest(uiDir, manifest);

  return { modName, uiDir, updated, skippedModified, clean };
}

export function resolveSkillFile(skillRoot = DEFAULT_SKILL_ROOT) {
  const skillFile = path.join(path.resolve(skillRoot), "SKILL.md");
  if (!fs.existsSync(skillFile)) {
    throw new Error(`Bundled skill file not found: ${skillFile}`);
  }
  return skillFile;
}

export function resolveSkillTargets({ agent = "agents", scope = "global", dir = null, cwd = process.cwd(), homeDir = os.homedir() } = {}) {
  if (dir) {
    const resolved = path.resolve(dir);
    const dest = path.basename(resolved) === SKILL_NAME ? resolved : path.join(resolved, SKILL_NAME);
    return [{ agent: "custom", scope: "custom", dest }];
  }

  if (scope !== "global" && scope !== "project") {
    throw new Error(`Invalid --scope "${scope}". Use "global" or "project".`);
  }

  const validAgents = [...Object.keys(SKILL_AGENT_DIRS), "all"];
  if (!validAgents.includes(agent)) {
    throw new Error(`Invalid --agent "${agent}". Available: ${validAgents.join(", ")}.`);
  }

  const baseDir = scope === "global" ? path.resolve(homeDir) : path.resolve(cwd);
  const selectedAgents = agent === "all" ? Object.keys(SKILL_AGENT_DIRS) : [agent];
  return selectedAgents.map((agentKey) => ({
    agent: agentKey,
    scope,
    dest: path.join(baseDir, SKILL_AGENT_DIRS[agentKey], SKILL_NAME),
  }));
}

export function cmdSkillPath({ skillRoot = DEFAULT_SKILL_ROOT } = {}) {
  return resolveSkillFile(skillRoot);
}

export function cmdSkillPrint({ skillRoot = DEFAULT_SKILL_ROOT } = {}) {
  const skillFile = resolveSkillFile(skillRoot);
  return fs.readFileSync(skillFile, "utf8");
}

export function cmdSkillInstall({
  agent = "agents",
  scope = "global",
  dir = null,
  force = false,
  dryRun = false,
  skillRoot = DEFAULT_SKILL_ROOT,
  cwd = process.cwd(),
  homeDir = os.homedir(),
} = {}) {
  const resolvedSourceDir = path.dirname(resolveSkillFile(skillRoot));
  const targets = resolveSkillTargets({ agent, scope, dir, cwd, homeDir });

  const installed = [];
  const skipped = [];
  const planned = [];

  for (const target of targets) {
    const exists = fs.existsSync(target.dest);
    if (exists && !force) {
      skipped.push({ ...target, reason: "already exists (pass --force to overwrite)" });
      continue;
    }

    if (dryRun) {
      planned.push({ ...target, action: exists ? "overwrite" : "install" });
      continue;
    }

    fs.mkdirSync(path.dirname(target.dest), { recursive: true });
    fs.cpSync(resolvedSourceDir, target.dest, { recursive: true, force: true });
    installed.push({ ...target, overwritten: exists });
  }

  return {
    skill: SKILL_NAME,
    source: resolvedSourceDir,
    dryRun,
    force,
    installed,
    skipped,
    planned,
  };
}

function parseArgs(argv) {
  const positional = [];
  const flags = {
    home: null,
    registry: null,
    agent: "agents",
    scope: "global",
    dir: null,
    force: false,
    dryRun: false,
    json: false,
    help: false,
    app: null,
    noOpen: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--force" || arg === "-f") {
      flags.force = true;
    } else if (arg === "--no-open") {
      flags.noOpen = true;
    } else if (arg === "--app") {
      flags.app = argv[++i];
      if (!flags.app) throw new Error("--app requires an executable path");
    } else if (arg === "--dry-run") {
      flags.dryRun = true;
    } else if (arg === "--json") {
      flags.json = true;
    } else if (arg === "--help" || arg === "-h") {
      flags.help = true;
    } else if (arg === "--home") {
      flags.home = argv[++i];
      if (!flags.home) throw new Error("--home requires a directory path");
    } else if (arg.startsWith("--home=")) {
      flags.home = arg.slice("--home=".length);
    } else if (arg === "--registry") {
      flags.registry = argv[++i];
      if (!flags.registry) throw new Error("--registry requires a directory path");
    } else if (arg.startsWith("--registry=")) {
      flags.registry = arg.slice("--registry=".length);
    } else if (arg === "--agent") {
      flags.agent = argv[++i];
      if (!flags.agent) throw new Error("--agent requires one of: agents, claude, codex, cursor, gemini, all");
    } else if (arg.startsWith("--agent=")) {
      flags.agent = arg.slice("--agent=".length);
    } else if (arg === "--scope") {
      flags.scope = argv[++i];
      if (!flags.scope) throw new Error("--scope requires global or project");
    } else if (arg.startsWith("--scope=")) {
      flags.scope = arg.slice("--scope=".length);
    } else if (arg === "--dir") {
      flags.dir = argv[++i];
      if (!flags.dir) throw new Error("--dir requires a directory path");
    } else if (arg.startsWith("--dir=")) {
      flags.dir = arg.slice("--dir=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown flag "${arg}"`);
    } else {
      positional.push(arg);
    }
  }

  return { command: positional[0] ?? null, args: positional.slice(1), flags };
}

function printUsage() {
  console.log(`Usage:
  herdr-ui install [--home <dir>] [--app <path>] [--no-open] [--dry-run]
  herdr-ui open [--home <dir>]
  herdr-ui update                     update the installed gallery
  herdr-ui remove [--home <dir>] [--dry-run]
  herdr-ui list
  herdr-ui init <mod-name> [--home <dir>] [--force]
  herdr-ui add <mod-name> <component...> [--home <dir>] [--force]
  herdr-ui diff <mod-name> [--home <dir>]
  herdr-ui update <mod-name> [--home <dir>] [--force]
  herdr-ui skill install [--agent agents|claude|codex|cursor|gemini|all] [--scope global|project] [--dir <path>] [--force] [--dry-run]
  herdr-ui skill print
  herdr-ui skill path

Options:
  --app <path>       Herdr desktop executable (otherwise detected automatically)
  --no-open          Install and validate the gallery without changing the layout
  --home <dir>       Target Herdr app home (default: $HERDR_APP_HOME or ~/.config/herdr-app)
  --registry <dir>   Override registry ui/ directory
  --agent <name>     Skill target agent: agents (default), claude, codex, cursor, gemini, all
  --scope <scope>    Skill install scope: global (default) or project
  --dir <path>       Custom skills directory (installs to <path>/herdr-ui)
  --dry-run          Preview installation/removal without writing files
  --force, -f        Overwrite locally modified files or existing skill directories
  --json             Print machine-readable JSON output
  --help, -h         Show this help message`);
}

export function runCli(argv = process.argv.slice(2)) {
  const { command, args, flags } = parseArgs(argv);
  if (flags.help || !command) {
    printUsage();
    return 0;
  }

  const homeDir = resolveHerdrHome(flags.home);
  const registryRoot = flags.registry ? path.resolve(flags.registry) : DEFAULT_REGISTRY_ROOT;

  if (["install", "open", "remove"].includes(command) || (command === "update" && !args.length)) {
    const operation = command === "open" ? openGallery : command === "remove" ? removeGallery : installGallery;
    const result = operation({ homeDir, app: flags.app, force: flags.force, noOpen: flags.noOpen, dryRun: flags.dryRun });
    if (flags.json) console.log(JSON.stringify(result, null, 2));
    else {
      const plannedLabel = command === "remove" ? "removal" : command === "update" ? "update" : "installation";
      console.log(result.message ?? `Gallery ${plannedLabel} planned: ${result.fileCount} files in ${homeDir}`);
      if (result.checks) console.log(`Validated ${result.checks.length} native views, including all six gallery sections.`);
      if (result.layout) console.log(`Layout: ${result.layout}`);
      if (result.backup) console.log(`Backup: ${result.backup}`);
      for (const example of result.commands ?? []) console.log(`  npx herdr-ui ${example.replace(/^herdr-ui /, "")}`);
    }
    return 0;
  }

  if (command === "list") {
    if (flags.json) {
      console.log(JSON.stringify(REGISTRY, null, 2));
    } else {
      console.log(cmdList());
    }
    return 0;
  }

  if (command === "init") {
    const [modName] = args;
    const res = cmdInit({ modName, homeDir, registryRoot, force: flags.force });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Initialized Herdr UI in ${res.uiDir}`);
      console.log(`  components: ${res.components.join(", ")}`);
      console.log(`  written: ${res.written.length}, unchanged: ${res.unchanged.length}, skipped(modified): ${res.skippedModified.length}`);
      if (res.skippedModified.length) {
        console.log(`  skipped locally modified: ${res.skippedModified.join(", ")} (pass --force to overwrite)`);
      }
    }
    return 0;
  }

  if (command === "add") {
    const [modName, ...components] = args;
    const res = cmdAdd({ modName, components, homeDir, registryRoot, force: flags.force });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Updated Herdr UI in ${res.uiDir}`);
      console.log(`  components: ${res.components.join(", ")}`);
      console.log(`  written: ${res.written.length}, unchanged: ${res.unchanged.length}, skipped(modified): ${res.skippedModified.length}`);
      if (res.skippedModified.length) {
        console.log(`  skipped locally modified: ${res.skippedModified.join(", ")} (pass --force to overwrite)`);
      }
    }
    return 0;
  }

  if (command === "diff") {
    const [modName] = args;
    const res = cmdDiff({ modName, homeDir, registryRoot });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Diff for ${res.modName} (${res.uiDir}):`);
      for (const entry of res.entries) {
        console.log(`  [${entry.status.padEnd(17)}] ${entry.file}`);
      }
      console.log(
        `Summary: ${res.summary.clean} clean, ${res.summary.modified} modified, ${res.summary.outdated} outdated, ${res.summary["modified+outdated"]} modified+outdated, ${res.summary.missing} missing`
      );
    }
    return 0;
  }

  if (command === "update") {
    const [modName] = args;
    const res = cmdUpdate({ modName, homeDir, registryRoot, force: flags.force });
    if (flags.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log(`Updated ${res.modName} (${res.uiDir}):`);
      console.log(`  updated: ${res.updated.length}, clean: ${res.clean.length}, skipped(modified): ${res.skippedModified.length}`);
      if (res.skippedModified.length) {
        console.log(`  preserved locally modified: ${res.skippedModified.join(", ")} (pass --force to overwrite)`);
      }
    }
    return 0;
  }

  if (command === "skill") {
    const [subcommand] = args;
    if (subcommand === "path") {
      const skillPath = cmdSkillPath();
      if (flags.json) {
        console.log(JSON.stringify({ path: skillPath }, null, 2));
      } else {
        console.log(skillPath);
      }
      return 0;
    }

    if (subcommand === "print") {
      const content = cmdSkillPrint();
      if (flags.json) {
        console.log(JSON.stringify({ path: cmdSkillPath(), content }, null, 2));
      } else {
        process.stdout.write(content);
      }
      return 0;
    }

    if (subcommand === "install") {
      const res = cmdSkillInstall({
        agent: flags.agent,
        scope: flags.scope,
        dir: flags.dir,
        force: flags.force,
        dryRun: flags.dryRun,
      });
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else if (res.dryRun) {
        console.log(`Dry run for skill "${res.skill}" (source: ${res.source}):`);
        for (const item of res.planned) {
          console.log(`  [would ${item.action}] ${item.dest}`);
        }
        for (const item of res.skipped) {
          console.log(`  [would skip] ${item.dest} — ${item.reason}`);
        }
      } else {
        for (const item of res.installed) {
          console.log(`${item.overwritten ? "Overwrote" : "Installed"} skill "${res.skill}" -> ${item.dest}`);
        }
        for (const item of res.skipped) {
          console.log(`Skipped existing skill directory: ${item.dest} — ${item.reason}`);
        }
      }
      return 0;
    }

    throw new Error(
      `Unknown skill subcommand "${subcommand ?? ""}". Use: herdr-ui skill install | print | path`
    );
  }

  throw new Error(`Unknown command "${command}". Run \`herdr-ui --help\` for usage.`);
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(fileURLToPath(import.meta.url)) === fs.realpathSync(process.argv[1]);
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
  }
}

if (isExecutedDirectly()) {
  try {
    process.exitCode = runCli(process.argv.slice(2));
  } catch (err) {
    console.error(`herdr-ui error: ${err?.message ?? err}`);
    process.exitCode = 1;
  }
}
