/**
 * Pure-JS validator, security sanitizer, link-bus coordinator, responsive layout
 * resolver, markdown parser, and Widget API controller for Phase 2 P0 Interactive
 * Artifacts (`schema_version: 1`).
 *
 * Zero GPUI or Herdr host imports — runs identically in `node --test` and Herdr mods.
 * Specification: docs/SCHEMA.md
 */

import { validateField } from "./forms-model.js";
import { plainState } from "./ui-state-model.js";

export const ARTIFACT_SCHEMA_VERSION = 1;

export const ALLOWLISTED_BLOCK_TYPES = Object.freeze([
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

export const ALLOWLISTED_DOCUMENT_KINDS = Object.freeze([
  "report",
  "dashboard",
  "review",
  "comparison",
  "runbook",
]);

export const ALLOWLISTED_ASYNC_STATUSES = Object.freeze([
  "loading",
  "warming-up",
  "ready",
  "empty",
  "stale",
  "error",
]);

export const ALLOWLISTED_SOURCE_MODES = Object.freeze([
  "live",
  "snapshot",
  "sample",
]);

export const ALLOWLISTED_TONES = Object.freeze([
  "neutral",
  "info",
  "success",
  "warning",
  "error",
  "working",
  "blocked",
  "done",
]);

export const ALLOWLISTED_LINK_EVENTS = Object.freeze([
  "select_row",
  "inspect_point",
  "select_node",
  "filter_change",
]);

export const ALLOWLISTED_LINK_ACTIONS = Object.freeze([
  "filter",
  "highlight",
  "inspect",
  "select",
]);

export const ALLOWLISTED_DASHBOARD_PRESETS = Object.freeze([
  "stack",
  "split_2",
  "kpi_top",
  "sidebar_detail",
  "grid",
]);

export const ALLOWLISTED_SPARKLINE_TYPES = Object.freeze([
  "line",
  "area",
  "column",
  "bar",
  "winLoss",
  "stackedColumn",
  "bullet",
  "pie",
  "donut",
  "boxPlot",
]);

export const ALLOWLISTED_PLOT_CHART_TYPES = Object.freeze([
  "bar",
  "stacked",
  "horizontal",
  "combo",
  "donut",
  "scatter",
  "heatmap",
  "radar",
  "histogram",
  "waterfall",
  "treemap",
  "box_plot",
]);

export const ALLOWLISTED_FORM_FIELD_TYPES = Object.freeze([
  "text",
  "textarea",
  "number",
  "checkbox",
  "switch",
  "select",
  "combobox",
  "radio",
  "segmented",
]);

export const ALLOWLISTED_FORM_MODES = Object.freeze([
  "draft",
  "review",
  "approved",
  "readonly",
]);

export const ALLOWLISTED_FLOW_NODE_TYPES = Object.freeze([
  "source",
  "action",
  "decision",
  "output",
]);

export const ALLOWLISTED_FLOW_NODE_STATUSES = Object.freeze([
  "idle",
  "running",
  "done",
  "blocked",
]);

export const RESERVED_KEYS = Object.freeze([
  "__proto__",
  "constructor",
  "prototype",
]);

const ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const THEME_COLOR_KEYS = new Set([
  "background",
  "surface",
  "raised",
  "popover",
  "foreground",
  "muted",
  "dim",
  "border",
  "input",
  "hover",
  "selected",
  "selection",
  "accent",
  "solid",
  "ansi1",
  "ansi2",
  "ansi3",
  "ansi4",
  "ansi5",
  "ansi6",
  "working",
  "blocked",
  "done",
]);

const UNSAFE_SCRIPT_KEY_REGEX =
  /^(on[A-Za-z]+|__html|dangerouslySetInnerHTML|innerHTML|outerHTML|eval|script|expression|expr|fn|handler)$/i;
const DANGEROUS_URI_REGEX =
  /^\s*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/i;
const MARKDOWN_DANGEROUS_LINK_REGEX =
  /\]\(\s*(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/i;
const RAW_SCRIPT_TAG_REGEX = /<\s*\/?\s*script(?:\s|>|$)/i;
const RAW_HTML_EVENT_REGEX = /<\s*[a-z][^>]*\son[a-z]+\s*=/i;

const LIMITS = Object.freeze({
  MAX_BLOCKS: 128,
  MAX_DEPTH: 6,
  MAX_DATASETS: 16,
  MAX_TABLE_ROWS: 10000,
  MAX_TABLE_COLS: 24,
  MAX_TREE_COLS: 16,
  MAX_TREE_NODES: 2000,
  MAX_TREE_DEPTH: 12,
  MAX_TIMESERIES_SAMPLES: 5000,
  MAX_PLOT_RECORDS: 400,
  MAX_SERIES: 8,
  MAX_REF_LINES: 8,
  MAX_COLORS: 24,
  MAX_FLOW_NODES: 200,
  MAX_FLOW_EDGES: 400,
  MAX_METRICS_ITEMS: 12,
  MAX_CHECKLIST_ITEMS: 100,
  MAX_FORM_FIELDS: 64,
  MAX_TABS: 8,
  MAX_COMPARISON_OPTIONS: 8,
  MAX_COMPARISON_CRITERIA: 32,
  MAX_MARKDOWN_CHARS: 32000,
  MAX_TITLE_CHARS: 160,
  MAX_SUBTITLE_CHARS: 320,
  MAX_RECEIPTS: 16,
  EXPIRY_WINDOW_MS: 30000,
});

const ENVELOPE_KEYS = new Set([
  "schema_version",
  "id",
  "title",
  "subtitle",
  "kind",
  "created_at",
  "updated_at",
  "author",
  "source",
  "layout",
  "datasets",
  "links",
  "blocks",
  "metadata",
]);

const COMMON_BLOCK_KEYS = new Set([
  "id",
  "type",
  "title",
  "subtitle",
  "state",
  "fallback_text",
  "span",
]);

const BLOCK_ALLOWED_KEYS = {
  markdown: new Set([...COMMON_BLOCK_KEYS, "content"]),
  image: new Set([...COMMON_BLOCK_KEYS, "src", "alt", "caption", "max_height"]),
  metrics: new Set([...COMMON_BLOCK_KEYS, "items", "columns"]),
  table: new Set([
    ...COMMON_BLOCK_KEYS,
    "rows",
    "dataset",
    "columns",
    "search_keys",
    "status_filters",
    "status_key",
    "group_by",
    "page_size",
    "selectable",
    "expandable",
    "exportable",
    "initial_sort",
  ]),
  tree_grid: new Set([
    ...COMMON_BLOCK_KEYS,
    "columns",
    "nodes",
    "dataset",
    "selectable",
    "searchable",
    "expand_all",
  ]),
  chart: new Set([
    ...COMMON_BLOCK_KEYS,
    "kind",
    "chart_type",
    "data",
    "dataset",
    "series",
    "values",
    "labels",
    "ranges",
    "default_range",
    "default_mode",
    "x_key",
    "y_key",
    "value_key",
    "size_key",
    "domain",
    "x_domain",
    "reference_lines",
    "reference_band",
    "height",
    "unit",
    "value_format",
    "decimals",
    "colors",
    "exportable",
  ]),
  comparison: new Set([
    ...COMMON_BLOCK_KEYS,
    "options",
    "criteria",
    "cells",
    "recommended_option_id",
    "highlight_disagreements",
    "summary",
  ]),
  flow: new Set([
    ...COMMON_BLOCK_KEYS,
    "mode",
    "layout",
    "nodes",
    "edges",
    "groups",
    "highlight_path",
    "height",
    "show_minimap",
  ]),
  checklist: new Set([...COMMON_BLOCK_KEYS, "items", "editable"]),
  form: new Set([
    ...COMMON_BLOCK_KEYS,
    "mode",
    "submit_label",
    "fields",
    "description",
  ]),
  tabs: new Set([...COMMON_BLOCK_KEYS, "variant", "default_tab", "tabs"]),
  master_detail: new Set([
    ...COMMON_BLOCK_KEYS,
    "split_ratio",
    "master_block_id",
    "master",
    "empty_message",
    "detail",
  ]),
  dashboard: new Set([
    ...COMMON_BLOCK_KEYS,
    "preset",
    "gap",
    "columns",
    "blocks",
  ]),
};

export class ArtifactValidationError extends Error {
  constructor(message, { errors = [], warnings = [] } = {}) {
    super(message);
    this.name = "ArtifactValidationError";
    this.code = "ARTIFACT_VALIDATION_ERROR";
    this.errors = errors;
    this.warnings = warnings;
  }
}

function escapePointerToken(token) {
  return String(token).replace(/~/g, "~0").replace(/\//g, "~1");
}

function joinPointer(base, segment) {
  const escaped = escapePointerToken(segment);
  return base === "#" ? `#/${escaped}` : `${base}/${escaped}`;
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isValidId(value) {
  return typeof value === "string" && ID_REGEX.test(value);
}

function isValidTimestamp(value) {
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value === "string") {
    return value.trim().length > 0 && value.length <= 64 && !Number.isNaN(Date.parse(value));
  }
  return false;
}

function isValidColor(value) {
  return (
    typeof value === "string" &&
    (THEME_COLOR_KEYS.has(value) || HEX_COLOR_REGEX.test(value))
  );
}

function stripFencedCodeBlocks(markdown) {
  const lines = String(markdown).split(/\r?\n/);
  const kept = [];
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence) kept.push(line);
  }
  return kept.join("\n");
}

function hasUnsafeMarkdown(content) {
  const prose = stripFencedCodeBlocks(content);
  return (
    RAW_SCRIPT_TAG_REGEX.test(prose) ||
    RAW_HTML_EVENT_REGEX.test(prose) ||
    MARKDOWN_DANGEROUS_LINK_REGEX.test(prose)
  );
}

function validateImageSrc(src, allowRemote = false) {
  if (typeof src !== "string" || src.trim().length === 0 || src.length > 512) {
    return { ok: false, reason: "Image src must be a non-empty string (max 512 chars)." };
  }
  const trimmed = src.trim();
  if (/[\0\r\n]/.test(trimmed)) {
    return { ok: false, reason: "Image src contains control characters." };
  }
  if (DANGEROUS_URI_REGEX.test(trimmed)) {
    return { ok: false, reason: "Executable or script URI schemes are disallowed." };
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    if (allowRemote && /^https:\/\//i.test(trimmed)) {
      return { ok: true, normalized: trimmed };
    }
    return { ok: false, reason: "URL schemes (http/https/file/data/javascript) are disallowed in image.src." };
  }
  if (trimmed.startsWith("/") || trimmed.startsWith("\\") || trimmed.includes("\\")) {
    return { ok: false, reason: "Image src must be a relative forward-slash asset path." };
  }
  const segments = trimmed.split("/");
  if (segments.some(seg => seg === "..")) {
    return { ok: false, reason: "Path traversal ('..') is disallowed in image.src." };
  }
  return { ok: true, normalized: trimmed };
}

/**
 * Deeply scans any input value for prototype-pollution keys, functions/symbols,
 * non-plain object instances, and dangerous script URIs.
 */
function scanSecurity(value, path, issues, blockId = null, seen = new WeakSet()) {
  if (value === null || value === undefined) return;
  const type = typeof value;
  if (type === "function" || type === "symbol" || type === "bigint") {
    issues.push({
      code: "UNSAFE_SCRIPT",
      path,
      message: `Executable or non-JSON value (${type}) is not permitted in artifacts.`,
      block_id: blockId,
      severity: "error",
    });
    return;
  }
  if (type === "string") {
    if (DANGEROUS_URI_REGEX.test(value)) {
      issues.push({
        code: "UNSAFE_SCRIPT",
        path,
        message: "Executable URI scheme (javascript:/vbscript:/data:text/html) is forbidden.",
        block_id: blockId,
        severity: "error",
      });
    }
    return;
  }
  if (type !== "object") return;

  if (seen.has(value)) {
    issues.push({
      code: "INVALID_FIELD",
      path,
      message: "Cyclic object reference is not valid JSON.",
      block_id: blockId,
      severity: "error",
    });
    return;
  }
  seen.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      scanSecurity(value[i], joinPointer(path, i), issues, blockId, seen);
    }
    return;
  }

  if (!isPlainObject(value)) {
    issues.push({
      code: "UNSAFE_SCRIPT",
      path,
      message: "Non-plain object instances are not permitted in declarative artifacts.",
      block_id: blockId,
      severity: "error",
    });
    return;
  }

  const keys = Object.getOwnPropertyNames(value);
  for (const key of keys) {
    const childPath = joinPointer(path, key);
    if (RESERVED_KEYS.includes(key)) {
      issues.push({
        code: "RESERVED_KEY",
        path: childPath,
        message: `Reserved key "${key}" is forbidden.`,
        block_id: blockId,
        severity: "error",
      });
      continue;
    }
    scanSecurity(value[key], childPath, issues, blockId, seen);
  }
}

/**
 * Creates a clean JSON-only clone with no reserved keys or functions.
 */
function safeCloneJson(value) {
  if (value === null || value === undefined) return value;
  const type = typeof value;
  if (type === "string" || type === "boolean") return value;
  if (type === "number") return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) return value.map(safeCloneJson);
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value)) {
      if (RESERVED_KEYS.includes(key)) continue;
      if (value[key] === undefined || typeof value[key] === "function") continue;
      out[key] = safeCloneJson(value[key]);
    }
    return out;
  }
  return null;
}

function checkAllowedKeys(obj, allowedSet, path, errors, blockId = null, code = "INVALID_FIELD") {
  for (const key of Object.keys(obj)) {
    if (RESERVED_KEYS.includes(key)) continue;
    if (!allowedSet.has(key)) {
      const isScriptKey = UNSAFE_SCRIPT_KEY_REGEX.test(key);
      errors.push({
        code: isScriptKey ? "UNSAFE_SCRIPT" : code,
        path: joinPointer(path, key),
        message: isScriptKey
          ? `Disallowed executable/handler property "${key}".`
          : `Unknown property "${key}" is not allowed.`,
        block_id: blockId,
        severity: "error",
      });
    }
  }
}

function validateAsyncState(state, path, errors, blockId) {
  if (state === undefined) return undefined;
  if (!isPlainObject(state)) {
    errors.push({
      code: "INVALID_FIELD",
      path,
      message: "Block state must be an object.",
      block_id: blockId,
      severity: "error",
    });
    return undefined;
  }
  const allowed = new Set(["status", "message", "source", "updated_at", "samples_needed"]);
  checkAllowedKeys(state, allowed, path, errors, blockId);
  if (!ALLOWLISTED_ASYNC_STATUSES.includes(state.status)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "status"),
      message: `Invalid state status "${state.status}". Expected one of: ${ALLOWLISTED_ASYNC_STATUSES.join(", ")}.`,
      block_id: blockId,
      severity: "error",
    });
  }
  if (state.message !== undefined && typeof state.message !== "string") {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "message"),
      message: "state.message must be a string.",
      block_id: blockId,
      severity: "error",
    });
  }
  if (state.source !== undefined && !ALLOWLISTED_SOURCE_MODES.includes(state.source)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "source"),
      message: `Invalid state.source "${state.source}".`,
      block_id: blockId,
      severity: "error",
    });
  }
  if (state.updated_at !== undefined && !isValidTimestamp(state.updated_at)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "updated_at"),
      message: "state.updated_at must be an ISO-8601 timestamp or finite epoch ms.",
      block_id: blockId,
      severity: "error",
    });
  }
  if (
    state.samples_needed !== undefined &&
    (!Number.isInteger(state.samples_needed) || state.samples_needed < 0)
  ) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "samples_needed"),
      message: "state.samples_needed must be a non-negative integer.",
      block_id: blockId,
      severity: "error",
    });
  }
  return safeCloneJson(state);
}

function validateColumnDef(col, path, errors, blockId) {
  if (!isPlainObject(col)) {
    errors.push({
      code: "INVALID_FIELD",
      path,
      message: "Column definition must be an object.",
      block_id: blockId,
      severity: "error",
    });
    return null;
  }
  const allowed = new Set([
    "key",
    "label",
    "type",
    "width",
    "min",
    "max",
    "sortable",
    "filterable",
    "status_labels",
    "sparkline",
    "aggregate",
  ]);
  checkAllowedKeys(col, allowed, path, errors, blockId);
  if (typeof col.key !== "string" || !col.key.trim()) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "key"),
      message: "Column key must be a non-empty string.",
      block_id: blockId,
      severity: "error",
    });
  }
  if (typeof col.label !== "string" || !col.label.trim()) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "label"),
      message: "Column label must be a non-empty string.",
      block_id: blockId,
      severity: "error",
    });
  }
  const colTypes = ["text", "number", "duration", "status", "sparkline"];
  if (col.type !== undefined && !colTypes.includes(col.type)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "type"),
      message: `Invalid column type "${col.type}".`,
      block_id: blockId,
      severity: "error",
    });
  }
  const aggTypes = ["count", "sum", "avg", "min", "max"];
  if (col.aggregate !== undefined && !aggTypes.includes(col.aggregate)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "aggregate"),
      message: `Invalid column aggregate "${col.aggregate}".`,
      block_id: blockId,
      severity: "error",
    });
  }
  if (col.width !== undefined && (typeof col.width !== "number" || !Number.isFinite(col.width) || col.width <= 0)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "width"),
      message: "Column width must be a positive number.",
      block_id: blockId,
      severity: "error",
    });
  }
  if (col.sparkline !== undefined && !isPlainObject(col.sparkline)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "sparkline"),
      message: "Column sparkline options must be an object.",
      block_id: blockId,
      severity: "error",
    });
  } else if (
    col.sparkline?.type !== undefined &&
    !ALLOWLISTED_SPARKLINE_TYPES.includes(col.sparkline.type)
  ) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(joinPointer(path, "sparkline"), "type"),
      message: `Invalid sparkline type "${col.sparkline.type}".`,
      block_id: blockId,
      severity: "error",
    });
  }
  return safeCloneJson(col);
}

function validateBlock(raw, path, ctx, depth) {
  const { errors, warnings, seenIds, datasets, strict, maxDepth, maxBlocks, allowRemoteImageUrls } = ctx;

  if (!isPlainObject(raw)) {
    errors.push({
      code: "INVALID_FIELD",
      path,
      message: "Block entry must be a plain object.",
      block_id: null,
      severity: "error",
    });
    return null;
  }

  ctx.blockCount += 1;
  if (ctx.blockCount > maxBlocks) {
    errors.push({
      code: "SIZE_LIMIT_EXCEEDED",
      path,
      message: `Artifact exceeds maximum block count (${maxBlocks}).`,
      block_id: typeof raw.id === "string" ? raw.id : null,
      severity: "error",
    });
    return null;
  }

  const blockId = typeof raw.id === "string" ? raw.id : null;
  if (!isValidId(raw.id)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "id"),
      message: "Block id must match /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.",
      block_id: blockId,
      severity: "error",
    });
  } else if (seenIds.has(raw.id)) {
    errors.push({
      code: "DUPLICATE_BLOCK_ID",
      path: joinPointer(path, "id"),
      message: `Duplicate block id "${raw.id}". Block IDs must be unique across the document.`,
      block_id: raw.id,
      severity: "error",
    });
  } else {
    seenIds.add(raw.id);
  }

  if (typeof raw.type !== "string" || !raw.type.trim()) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "type"),
      message: "Block type must be a non-empty string.",
      block_id: blockId,
      severity: "error",
    });
    return null;
  }

  // Common field checks
  if (raw.title !== undefined && (typeof raw.title !== "string" || raw.title.length > LIMITS.MAX_TITLE_CHARS)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "title"),
      message: `Block title must be a string (max ${LIMITS.MAX_TITLE_CHARS} chars).`,
      block_id: blockId,
      severity: "error",
    });
  }
  if (
    raw.subtitle !== undefined &&
    (typeof raw.subtitle !== "string" || raw.subtitle.length > LIMITS.MAX_SUBTITLE_CHARS)
  ) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "subtitle"),
      message: `Block subtitle must be a string (max ${LIMITS.MAX_SUBTITLE_CHARS} chars).`,
      block_id: blockId,
      severity: "error",
    });
  }
  if (raw.fallback_text !== undefined && (typeof raw.fallback_text !== "string" || raw.fallback_text.length > 4000)) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "fallback_text"),
      message: "Block fallback_text must be a string (max 4000 chars).",
      block_id: blockId,
      severity: "error",
    });
  }
  if (raw.span !== undefined && raw.span !== 1 && raw.span !== 2) {
    errors.push({
      code: "INVALID_FIELD",
      path: joinPointer(path, "span"),
      message: "Block span must be 1 or 2.",
      block_id: blockId,
      severity: "error",
    });
  }
  const normalizedState = validateAsyncState(raw.state, joinPointer(path, "state"), errors, blockId);

  // Unknown block type handling
  if (!ALLOWLISTED_BLOCK_TYPES.includes(raw.type)) {
    if (strict) {
      errors.push({
        code: "UNKNOWN_BLOCK_TYPE",
        path: joinPointer(path, "type"),
        message: `Block type "${raw.type}" is not in the allowlisted block types.`,
        block_id: blockId,
        severity: "error",
      });
      return null;
    }
    warnings.push({
      code: "UNKNOWN_BLOCK_TYPE",
      path: joinPointer(path, "type"),
      message: `Unsupported block type "${raw.type}" degraded to safe fallback card.`,
      block_id: blockId,
      severity: "warning",
    });
    const fallbackBlock = {
      id: raw.id,
      type: raw.type,
      kind: "unknown_block_fallback",
      original_type: raw.type,
      title: typeof raw.title === "string" ? raw.title : "",
      subtitle: typeof raw.subtitle === "string" ? raw.subtitle : "",
      fallback_text: typeof raw.fallback_text === "string" ? raw.fallback_text : "",
      ...(raw.span !== undefined ? { span: raw.span } : {}),
      ...(normalizedState ? { state: normalizedState } : {}),
      raw: safeCloneJson(raw),
    };
    if (blockId) ctx.blockMap.set(blockId, fallbackBlock);
    return fallbackBlock;
  }

  checkAllowedKeys(raw, BLOCK_ALLOWED_KEYS[raw.type], path, errors, blockId);

  const base = {
    id: raw.id,
    type: raw.type,
    ...(raw.title !== undefined ? { title: raw.title } : {}),
    ...(raw.subtitle !== undefined ? { subtitle: raw.subtitle } : {}),
    ...(normalizedState ? { state: normalizedState } : {}),
    ...(raw.fallback_text !== undefined ? { fallback_text: raw.fallback_text } : {}),
    ...(raw.span !== undefined ? { span: raw.span } : {}),
  };

  let normalized = null;

  switch (raw.type) {
    case "markdown": {
      if (typeof raw.content !== "string") {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "content"),
          message: "markdown.content must be a string.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.content.length > LIMITS.MAX_MARKDOWN_CHARS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "content"),
            message: `markdown.content exceeds ${LIMITS.MAX_MARKDOWN_CHARS} characters.`,
            block_id: blockId,
            severity: "error",
          });
        }
        if (hasUnsafeMarkdown(raw.content)) {
          errors.push({
            code: "UNSAFE_SCRIPT",
            path: joinPointer(path, "content"),
            message: "Raw script tags, HTML event handlers, and executable link schemes are forbidden in markdown.",
            block_id: blockId,
            severity: "error",
          });
        }
      }
      normalized = { ...base, content: typeof raw.content === "string" ? raw.content : "" };
      break;
    }

    case "image": {
      const srcCheck = validateImageSrc(raw.src, allowRemoteImageUrls);
      if (!srcCheck.ok) {
        errors.push({
          code: "UNSAFE_ASSET_PATH",
          path: joinPointer(path, "src"),
          message: srcCheck.reason,
          block_id: blockId,
          severity: "error",
        });
      }
      if (typeof raw.alt !== "string" || !raw.alt.trim()) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "alt"),
          message: "image.alt must be a non-empty string.",
          block_id: blockId,
          severity: "error",
        });
      }
      if (raw.caption !== undefined && typeof raw.caption !== "string") {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "caption"),
          message: "image.caption must be a string.",
          block_id: blockId,
          severity: "error",
        });
      }
      let maxHeight = 320;
      if (raw.max_height !== undefined) {
        if (typeof raw.max_height !== "number" || !Number.isFinite(raw.max_height) || raw.max_height < 48 || raw.max_height > 800) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "max_height"),
            message: "image.max_height must be a number between 48 and 800.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          maxHeight = raw.max_height;
        }
      }
      normalized = {
        ...base,
        src: srcCheck.normalized ?? "",
        alt: typeof raw.alt === "string" ? raw.alt : "",
        ...(raw.caption !== undefined ? { caption: raw.caption } : {}),
        max_height: maxHeight,
      };
      break;
    }

    case "metrics": {
      let columns = 2;
      if (raw.columns !== undefined) {
        if (!Number.isInteger(raw.columns) || raw.columns < 1 || raw.columns > 4) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "columns"),
            message: "metrics.columns must be an integer between 1 and 4.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          columns = raw.columns;
        }
      }
      const items = [];
      if (!Array.isArray(raw.items) || raw.items.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "items"),
          message: "metrics.items must be a non-empty array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.items.length > LIMITS.MAX_METRICS_ITEMS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "items"),
            message: `metrics.items exceeds max ${LIMITS.MAX_METRICS_ITEMS} items.`,
            block_id: blockId,
            severity: "error",
          });
        }
        const itemIds = new Set();
        const itemAllowed = new Set([
          "id",
          "title",
          "value",
          "comparison",
          "description",
          "tone",
          "badge",
          "sparkline",
          "stats",
        ]);
        for (let i = 0; i < raw.items.length; i++) {
          const item = raw.items[i];
          const itemPath = joinPointer(joinPointer(path, "items"), i);
          if (!isPlainObject(item)) {
            errors.push({
              code: "INVALID_FIELD",
              path: itemPath,
              message: "Metric item must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(item, itemAllowed, itemPath, errors, blockId);
          if (!isValidId(item.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "id"),
              message: "Metric item id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (itemIds.has(item.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "id"),
              message: `Duplicate metric item id "${item.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            itemIds.add(item.id);
          }
          if (typeof item.title !== "string" || !item.title.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "title"),
              message: "Metric item title must be a non-empty string.",
              block_id: blockId,
              severity: "error",
            });
          }
          if (
            typeof item.value !== "string" &&
            (typeof item.value !== "number" || !Number.isFinite(item.value))
          ) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "value"),
              message: "Metric item value must be a string or finite number.",
              block_id: blockId,
              severity: "error",
            });
          }
          if (item.tone !== undefined && !ALLOWLISTED_TONES.includes(item.tone)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "tone"),
              message: `Invalid metric tone "${item.tone}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          items.push(safeCloneJson(item));
        }
      }
      normalized = { ...base, columns, items };
      break;
    }

    case "table": {
      const hasRows = raw.rows !== undefined;
      const hasDataset = raw.dataset !== undefined;
      if (!hasRows && !hasDataset) {
        errors.push({
          code: "INVALID_FIELD",
          path,
          message: "table block must specify either inline rows or a dataset reference.",
          block_id: blockId,
          severity: "error",
        });
      }
      let resolvedRows = null;
      if (hasDataset) {
        if (typeof raw.dataset !== "string" || !Object.prototype.hasOwnProperty.call(datasets, raw.dataset)) {
          errors.push({
            code: "INVALID_DATASET_REF",
            path: joinPointer(path, "dataset"),
            message: `Dataset "${raw.dataset}" does not exist in envelope.datasets.`,
            block_id: blockId,
            severity: "error",
          });
        } else {
          resolvedRows = datasets[raw.dataset];
        }
      }
      if (hasRows) {
        if (!Array.isArray(raw.rows)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "rows"),
            message: "table.rows must be an array.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          if (raw.rows.length > LIMITS.MAX_TABLE_ROWS) {
            errors.push({
              code: "SIZE_LIMIT_EXCEEDED",
              path: joinPointer(path, "rows"),
              message: `table.rows exceeds maximum ${LIMITS.MAX_TABLE_ROWS} rows.`,
              block_id: blockId,
              severity: "error",
            });
          }
          resolvedRows = raw.rows;
        }
      }
      if (Array.isArray(resolvedRows)) {
        const rowIds = new Set();
        for (let i = 0; i < Math.min(resolvedRows.length, LIMITS.MAX_TABLE_ROWS); i++) {
          const row = resolvedRows[i];
          if (!isPlainObject(row) || typeof row.id !== "string" || !row.id.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: hasRows ? joinPointer(joinPointer(path, "rows"), i) : joinPointer(path, "dataset"),
              message: "Every table row must be an object with a non-empty string id.",
              block_id: blockId,
              severity: "error",
            });
            break;
          }
          if (rowIds.has(row.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: hasRows ? joinPointer(joinPointer(path, "rows"), i) : joinPointer(path, "dataset"),
              message: `Duplicate table row id "${row.id}".`,
              block_id: blockId,
              severity: "error",
            });
            break;
          }
          rowIds.add(row.id);
        }
      }

      const columns = [];
      if (!Array.isArray(raw.columns) || raw.columns.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "columns"),
          message: "table.columns must be a non-empty array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.columns.length > LIMITS.MAX_TABLE_COLS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "columns"),
            message: `table.columns exceeds maximum ${LIMITS.MAX_TABLE_COLS} columns.`,
            block_id: blockId,
            severity: "error",
          });
        }
        for (let i = 0; i < raw.columns.length; i++) {
          const col = validateColumnDef(
            raw.columns[i],
            joinPointer(joinPointer(path, "columns"), i),
            errors,
            blockId,
          );
          if (col) columns.push(col);
        }
      }

      let pageSize = 8;
      if (raw.page_size !== undefined) {
        if (!Number.isInteger(raw.page_size) || raw.page_size < 1 || raw.page_size > 100) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "page_size"),
            message: "table.page_size must be an integer between 1 and 100.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          pageSize = raw.page_size;
        }
      }

      if (raw.initial_sort !== undefined) {
        if (
          !isPlainObject(raw.initial_sort) ||
          typeof raw.initial_sort.key !== "string" ||
          (raw.initial_sort.direction !== undefined &&
            !["asc", "desc"].includes(raw.initial_sort.direction))
        ) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "initial_sort"),
            message: 'table.initial_sort must be { key: string, direction?: "asc" | "desc" }.',
            block_id: blockId,
            severity: "error",
          });
        }
      }

      normalized = {
        ...base,
        ...(hasDataset ? { dataset: raw.dataset } : {}),
        ...(hasRows ? { rows: safeCloneJson(raw.rows) } : {}),
        columns,
        ...(raw.search_keys ? { search_keys: safeCloneJson(raw.search_keys) } : {}),
        ...(raw.status_filters ? { status_filters: safeCloneJson(raw.status_filters) } : {}),
        status_key: typeof raw.status_key === "string" ? raw.status_key : "status",
        ...(raw.group_by !== undefined ? { group_by: raw.group_by } : {}),
        page_size: pageSize,
        selectable: raw.selectable !== undefined ? Boolean(raw.selectable) : true,
        expandable: raw.expandable !== undefined ? Boolean(raw.expandable) : true,
        exportable: raw.exportable !== undefined ? Boolean(raw.exportable) : false,
        ...(raw.initial_sort ? { initial_sort: safeCloneJson(raw.initial_sort) } : {}),
      };
      break;
    }

    case "tree_grid": {
      const columns = [];
      if (!Array.isArray(raw.columns) || raw.columns.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "columns"),
          message: "tree_grid.columns must be a non-empty array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.columns.length > LIMITS.MAX_TREE_COLS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "columns"),
            message: `tree_grid.columns exceeds max ${LIMITS.MAX_TREE_COLS} columns.`,
            block_id: blockId,
            severity: "error",
          });
        }
        for (let i = 0; i < raw.columns.length; i++) {
          const col = validateColumnDef(
            raw.columns[i],
            joinPointer(joinPointer(path, "columns"), i),
            errors,
            blockId,
          );
          if (col) columns.push(col);
        }
      }

      const hasDataset = raw.dataset !== undefined;
      let rawNodes = raw.nodes;
      if (hasDataset) {
        if (typeof raw.dataset !== "string" || !Object.prototype.hasOwnProperty.call(datasets, raw.dataset)) {
          errors.push({
            code: "INVALID_DATASET_REF",
            path: joinPointer(path, "dataset"),
            message: `Dataset "${raw.dataset}" does not exist in envelope.datasets.`,
            block_id: blockId,
            severity: "error",
          });
        } else if (rawNodes === undefined) {
          rawNodes = datasets[raw.dataset];
        }
      }

      const nodeIds = new Set();
      let nodeTotal = 0;
      const nodeAllowed = new Set(["id", "cells", "expanded", "badge", "details", "children"]);
      function walkNodes(nodes, nodesPath, treeDepth) {
        if (!Array.isArray(nodes)) {
          errors.push({
            code: "INVALID_FIELD",
            path: nodesPath,
            message: "tree_grid nodes must be an array.",
            block_id: blockId,
            severity: "error",
          });
          return [];
        }
        if (treeDepth > LIMITS.MAX_TREE_DEPTH) {
          errors.push({
            code: "NESTING_DEPTH_EXCEEDED",
            path: nodesPath,
            message: `tree_grid depth exceeds maximum ${LIMITS.MAX_TREE_DEPTH}.`,
            block_id: blockId,
            severity: "error",
          });
          return [];
        }
        const out = [];
        for (let i = 0; i < nodes.length; i++) {
          const node = nodes[i];
          const nPath = joinPointer(nodesPath, i);
          nodeTotal += 1;
          if (nodeTotal > LIMITS.MAX_TREE_NODES) {
            errors.push({
              code: "SIZE_LIMIT_EXCEEDED",
              path: nPath,
              message: `tree_grid exceeds maximum ${LIMITS.MAX_TREE_NODES} total nodes.`,
              block_id: blockId,
              severity: "error",
            });
            return out;
          }
          if (!isPlainObject(node)) {
            errors.push({
              code: "INVALID_FIELD",
              path: nPath,
              message: "Tree node must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(node, nodeAllowed, nPath, errors, blockId);
          if (!isValidId(node.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "id"),
              message: "Tree node id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (nodeIds.has(node.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "id"),
              message: `Duplicate tree node id "${node.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            nodeIds.add(node.id);
          }
          if (!isPlainObject(node.cells)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "cells"),
              message: "Tree node cells must be an object.",
              block_id: blockId,
              severity: "error",
            });
          }
          const normalizedNode = {
            id: node.id,
            cells: isPlainObject(node.cells) ? safeCloneJson(node.cells) : {},
            ...(node.expanded !== undefined ? { expanded: Boolean(node.expanded) } : {}),
            ...(node.badge !== undefined ? { badge: safeCloneJson(node.badge) } : {}),
            ...(node.details !== undefined ? { details: safeCloneJson(node.details) } : {}),
          };
          if (node.children !== undefined) {
            normalizedNode.children = walkNodes(
              node.children,
              joinPointer(nPath, "children"),
              treeDepth + 1,
            );
          }
          out.push(normalizedNode);
        }
        return out;
      }

      const validatedNodes =
        rawNodes !== undefined
          ? walkNodes(rawNodes, joinPointer(path, "nodes"), 1)
          : (errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(path, "nodes"),
              message: "tree_grid requires nodes or a dataset reference.",
              block_id: blockId,
              severity: "error",
            }),
            []);

      normalized = {
        ...base,
        columns,
        ...(hasDataset ? { dataset: raw.dataset } : {}),
        nodes: validatedNodes,
        selectable: raw.selectable !== undefined ? Boolean(raw.selectable) : true,
        ...(raw.searchable !== undefined ? { searchable: Boolean(raw.searchable) } : {}),
        ...(raw.expand_all !== undefined ? { expand_all: Boolean(raw.expand_all) } : {}),
      };
      break;
    }

    case "chart": {
      const chartKinds = ["time_series", "sparkline", "plot"];
      if (!chartKinds.includes(raw.kind)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "kind"),
          message: `chart.kind must be one of: ${chartKinds.join(", ")}.`,
          block_id: blockId,
          severity: "error",
        });
      }

      // Common formatting fields
      if (raw.unit !== undefined && (typeof raw.unit !== "string" || raw.unit.length > 24)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "unit"),
          message: "chart.unit must be a string (max 24 chars).",
          block_id: blockId,
          severity: "error",
        });
      }
      if (
        raw.value_format !== undefined &&
        !["number", "percent", "duration"].includes(raw.value_format)
      ) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "value_format"),
          message: 'chart.value_format must be "number", "percent", or "duration".',
          block_id: blockId,
          severity: "error",
        });
      }
      if (
        raw.decimals !== undefined &&
        (!Number.isInteger(raw.decimals) || raw.decimals < 0 || raw.decimals > 4)
      ) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "decimals"),
          message: "chart.decimals must be an integer between 0 and 4.",
          block_id: blockId,
          severity: "error",
        });
      }
      if (raw.colors !== undefined) {
        if (!Array.isArray(raw.colors)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "colors"),
            message: "chart.colors must be an array.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          if (raw.colors.length > LIMITS.MAX_COLORS) {
            errors.push({
              code: "SIZE_LIMIT_EXCEEDED",
              path: joinPointer(path, "colors"),
              message: `chart.colors exceeds max ${LIMITS.MAX_COLORS} entries.`,
              block_id: blockId,
              severity: "error",
            });
          }
          for (let i = 0; i < raw.colors.length; i++) {
            if (!isValidColor(raw.colors[i])) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(joinPointer(path, "colors"), i),
                message: `Invalid chart color "${raw.colors[i]}". Use theme token keys or #RRGGBB hex.`,
                block_id: blockId,
                severity: "error",
              });
            }
          }
        }
      }

      let resolvedData = raw.data;
      if (raw.dataset !== undefined) {
        if (typeof raw.dataset !== "string" || !Object.prototype.hasOwnProperty.call(datasets, raw.dataset)) {
          errors.push({
            code: "INVALID_DATASET_REF",
            path: joinPointer(path, "dataset"),
            message: `Dataset "${raw.dataset}" does not exist in envelope.datasets.`,
            block_id: blockId,
            severity: "error",
          });
        } else if (resolvedData === undefined) {
          resolvedData = datasets[raw.dataset];
        }
      }

      if (raw.series !== undefined) {
        if (!Array.isArray(raw.series)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "series"),
            message: "chart.series must be an array.",
            block_id: blockId,
            severity: "error",
          });
        } else if (raw.series.length > LIMITS.MAX_SERIES) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "series"),
            message: `chart.series exceeds max ${LIMITS.MAX_SERIES} series.`,
            block_id: blockId,
            severity: "error",
          });
        } else {
          for (let i = 0; i < raw.series.length; i++) {
            const s = raw.series[i];
            const sPath = joinPointer(joinPointer(path, "series"), i);
            if (!isPlainObject(s) || typeof s.id !== "string" || !s.id.trim()) {
              errors.push({
                code: "INVALID_FIELD",
                path: sPath,
                message: "Each series entry must be an object with a non-empty string id.",
                block_id: blockId,
                severity: "error",
              });
            } else if (s.color !== undefined && !isValidColor(s.color)) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(sPath, "color"),
                message: `Invalid series color "${s.color}".`,
                block_id: blockId,
                severity: "error",
              });
            }
          }
        }
      }

      if (raw.kind === "time_series") {
        if (!Array.isArray(resolvedData)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "data"),
            message: "time_series chart requires a data array or dataset reference.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          if (resolvedData.length > LIMITS.MAX_TIMESERIES_SAMPLES) {
            errors.push({
              code: "SIZE_LIMIT_EXCEEDED",
              path: joinPointer(path, "data"),
              message: `time_series data exceeds max ${LIMITS.MAX_TIMESERIES_SAMPLES} samples.`,
              block_id: blockId,
              severity: "error",
            });
          }
          let prevTime = -Infinity;
          for (let i = 0; i < Math.min(resolvedData.length, LIMITS.MAX_TIMESERIES_SAMPLES); i++) {
            const pt = resolvedData[i];
            if (!isPlainObject(pt) || typeof pt.time !== "number" || !Number.isFinite(pt.time)) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(joinPointer(path, "data"), i),
                message: "Each time_series sample must have a finite numeric time (epoch ms).",
                block_id: blockId,
                severity: "error",
              });
              break;
            }
            if (pt.time < prevTime) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(joinPointer(path, "data"), i),
                message: "time_series samples must be ordered in ascending time.",
                block_id: blockId,
                severity: "error",
              });
              break;
            }
            prevTime = pt.time;
          }
        }
        if (raw.default_mode !== undefined && !["line", "area"].includes(raw.default_mode)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "default_mode"),
            message: 'time_series default_mode must be "line" or "area".',
            block_id: blockId,
            severity: "error",
          });
        }
      } else if (raw.kind === "sparkline") {
        if (raw.chart_type !== undefined && !ALLOWLISTED_SPARKLINE_TYPES.includes(raw.chart_type)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "chart_type"),
            message: `Invalid sparkline chart_type "${raw.chart_type}".`,
            block_id: blockId,
            severity: "error",
          });
        }
        if (raw.values === undefined) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "values"),
            message: "sparkline chart requires values.",
            block_id: blockId,
            severity: "error",
          });
        }
        if (
          raw.height !== undefined &&
          (typeof raw.height !== "number" || !Number.isFinite(raw.height) || raw.height < 20 || raw.height > 120)
        ) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "height"),
            message: "sparkline height must be between 20 and 120.",
            block_id: blockId,
            severity: "error",
          });
        }
      } else if (raw.kind === "plot") {
        if (!ALLOWLISTED_PLOT_CHART_TYPES.includes(raw.chart_type)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "chart_type"),
            message: `Invalid plot chart_type "${raw.chart_type}".`,
            block_id: blockId,
            severity: "error",
          });
        }
        if (!Array.isArray(resolvedData)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "data"),
            message: "plot chart requires data array or dataset reference.",
            block_id: blockId,
            severity: "error",
          });
        } else if (resolvedData.length > LIMITS.MAX_PLOT_RECORDS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "data"),
            message: `plot data exceeds maximum ${LIMITS.MAX_PLOT_RECORDS} records.`,
            block_id: blockId,
            severity: "error",
          });
        }
        if (raw.reference_lines !== undefined) {
          if (!Array.isArray(raw.reference_lines)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(path, "reference_lines"),
              message: "chart.reference_lines must be an array.",
              block_id: blockId,
              severity: "error",
            });
          } else if (raw.reference_lines.length > LIMITS.MAX_REF_LINES) {
            errors.push({
              code: "SIZE_LIMIT_EXCEEDED",
              path: joinPointer(path, "reference_lines"),
              message: `chart.reference_lines exceeds max ${LIMITS.MAX_REF_LINES}.`,
              block_id: blockId,
              severity: "error",
            });
          }
        }
        if (
          raw.height !== undefined &&
          (typeof raw.height !== "number" || !Number.isFinite(raw.height) || raw.height < 160 || raw.height > 600)
        ) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "height"),
            message: "plot height must be between 160 and 600.",
            block_id: blockId,
            severity: "error",
          });
        }
      }

      normalized = safeCloneJson({ ...base, ...raw });
      break;
    }

    case "comparison": {
      const optionIds = new Set();
      const criterionIds = new Set();

      if (!Array.isArray(raw.options) || raw.options.length < 2) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "options"),
          message: "comparison.options must contain 2 to 8 options.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.options.length > LIMITS.MAX_COMPARISON_OPTIONS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "options"),
            message: `comparison.options exceeds max ${LIMITS.MAX_COMPARISON_OPTIONS}.`,
            block_id: blockId,
            severity: "error",
          });
        }
        for (let i = 0; i < raw.options.length; i++) {
          const opt = raw.options[i];
          const optPath = joinPointer(joinPointer(path, "options"), i);
          if (!isPlainObject(opt) || !isValidId(opt.id) || typeof opt.label !== "string" || !opt.label.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: optPath,
              message: "Comparison option must have valid id and non-empty label.",
              block_id: blockId,
              severity: "error",
            });
          } else if (optionIds.has(opt.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(optPath, "id"),
              message: `Duplicate comparison option id "${opt.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            optionIds.add(opt.id);
          }
        }
      }

      if (!Array.isArray(raw.criteria) || raw.criteria.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "criteria"),
          message: "comparison.criteria must contain 1 to 32 criteria.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.criteria.length > LIMITS.MAX_COMPARISON_CRITERIA) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "criteria"),
            message: `comparison.criteria exceeds max ${LIMITS.MAX_COMPARISON_CRITERIA}.`,
            block_id: blockId,
            severity: "error",
          });
        }
        for (let i = 0; i < raw.criteria.length; i++) {
          const crit = raw.criteria[i];
          const critPath = joinPointer(joinPointer(path, "criteria"), i);
          if (!isPlainObject(crit) || !isValidId(crit.id) || typeof crit.label !== "string" || !crit.label.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: critPath,
              message: "Comparison criterion must have valid id and non-empty label.",
              block_id: blockId,
              severity: "error",
            });
          } else if (criterionIds.has(crit.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(critPath, "id"),
              message: `Duplicate comparison criterion id "${crit.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            criterionIds.add(crit.id);
          }
        }
      }

      if (
        raw.recommended_option_id !== undefined &&
        !optionIds.has(raw.recommended_option_id)
      ) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "recommended_option_id"),
          message: `recommended_option_id "${raw.recommended_option_id}" does not match any option.`,
          block_id: blockId,
          severity: "error",
        });
      }

      if (!Array.isArray(raw.cells)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "cells"),
          message: "comparison.cells must be an array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        const cellAllowed = new Set([
          "option_id",
          "criterion_id",
          "value",
          "score",
          "tone",
          "badge",
          "evidence",
          "disagreed",
        ]);
        for (let i = 0; i < raw.cells.length; i++) {
          const cell = raw.cells[i];
          const cellPath = joinPointer(joinPointer(path, "cells"), i);
          if (!isPlainObject(cell)) {
            errors.push({
              code: "INVALID_FIELD",
              path: cellPath,
              message: "Comparison cell must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(cell, cellAllowed, cellPath, errors, blockId);
          if (!optionIds.has(cell.option_id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(cellPath, "option_id"),
              message: `Unknown comparison option_id "${cell.option_id}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (!criterionIds.has(cell.criterion_id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(cellPath, "criterion_id"),
              message: `Unknown comparison criterion_id "${cell.criterion_id}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (cell.tone !== undefined && !ALLOWLISTED_TONES.includes(cell.tone)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(cellPath, "tone"),
              message: `Invalid comparison cell tone "${cell.tone}".`,
              block_id: blockId,
              severity: "error",
            });
          }
        }
      }

      normalized = safeCloneJson({
        ...base,
        options: raw.options ?? [],
        criteria: raw.criteria ?? [],
        cells: raw.cells ?? [],
        ...(raw.recommended_option_id !== undefined
          ? { recommended_option_id: raw.recommended_option_id }
          : {}),
        highlight_disagreements: Boolean(raw.highlight_disagreements),
        ...(raw.summary !== undefined ? { summary: raw.summary } : {}),
      });
      break;
    }

    case "flow": {
      const mode = raw.mode ?? "readonly";
      if (!["readonly", "interactive"].includes(mode)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "mode"),
          message: 'flow.mode must be "readonly" or "interactive".',
          block_id: blockId,
          severity: "error",
        });
      }
      const layout = raw.layout ?? "layered";
      if (!["layered", "hierarchical", "manual"].includes(layout)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "layout"),
          message: 'flow.layout must be "layered", "hierarchical", or "manual".',
          block_id: blockId,
          severity: "error",
        });
      }
      if (
        raw.height !== undefined &&
        (typeof raw.height !== "number" || !Number.isFinite(raw.height) || raw.height < 200 || raw.height > 640)
      ) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "height"),
          message: "flow.height must be between 200 and 640.",
          block_id: blockId,
          severity: "error",
        });
      }

      const groupIds = new Set();
      if (raw.groups !== undefined) {
        if (!Array.isArray(raw.groups)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "groups"),
            message: "flow.groups must be an array.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          for (let i = 0; i < raw.groups.length; i++) {
            const g = raw.groups[i];
            const gPath = joinPointer(joinPointer(path, "groups"), i);
            if (!isPlainObject(g) || !isValidId(g.id) || typeof g.label !== "string") {
              errors.push({
                code: "INVALID_FIELD",
                path: gPath,
                message: "Flow group must have valid id and string label.",
                block_id: blockId,
                severity: "error",
              });
            } else if (groupIds.has(g.id)) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(gPath, "id"),
                message: `Duplicate flow group id "${g.id}".`,
                block_id: blockId,
                severity: "error",
              });
            } else {
              groupIds.add(g.id);
            }
          }
        }
      }

      const nodeMap = new Map();
      if (!Array.isArray(raw.nodes)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "nodes"),
          message: "flow.nodes must be an array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.nodes.length > LIMITS.MAX_FLOW_NODES) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "nodes"),
            message: `flow.nodes exceeds maximum ${LIMITS.MAX_FLOW_NODES} nodes.`,
            block_id: blockId,
            severity: "error",
          });
        }
        const nodeAllowed = new Set([
          "id",
          "label",
          "type",
          "status",
          "description",
          "group_id",
          "x",
          "y",
          "width",
          "height",
          "data",
        ]);
        for (let i = 0; i < raw.nodes.length; i++) {
          const n = raw.nodes[i];
          const nPath = joinPointer(joinPointer(path, "nodes"), i);
          if (!isPlainObject(n)) {
            errors.push({
              code: "INVALID_FIELD",
              path: nPath,
              message: "Flow node must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(n, nodeAllowed, nPath, errors, blockId);
          if (!isValidId(n.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "id"),
              message: "Flow node id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (nodeMap.has(n.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "id"),
              message: `Duplicate flow node id "${n.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            nodeMap.set(n.id, n);
          }
          if (typeof n.label !== "string" || !n.label.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "label"),
              message: "Flow node label must be a non-empty string.",
              block_id: blockId,
              severity: "error",
            });
          }
          if (!ALLOWLISTED_FLOW_NODE_TYPES.includes(n.type)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "type"),
              message: `Invalid flow node type "${n.type}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (n.status !== undefined && !ALLOWLISTED_FLOW_NODE_STATUSES.includes(n.status)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "status"),
              message: `Invalid flow node status "${n.status}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (n.group_id !== undefined && !groupIds.has(n.group_id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(nPath, "group_id"),
              message: `Flow node group_id "${n.group_id}" does not exist in flow.groups.`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (
            layout === "manual" &&
            (typeof n.x !== "number" || !Number.isFinite(n.x) || typeof n.y !== "number" || !Number.isFinite(n.y))
          ) {
            errors.push({
              code: "INVALID_FIELD",
              path: nPath,
              message: 'flow.layout "manual" requires finite x and y coordinates on every node.',
              block_id: blockId,
              severity: "error",
            });
          }
        }
      }

      const edges = raw.edges ?? [];
      if (!Array.isArray(edges)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "edges"),
          message: "flow.edges must be an array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (edges.length > LIMITS.MAX_FLOW_EDGES) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "edges"),
            message: `flow.edges exceeds maximum ${LIMITS.MAX_FLOW_EDGES} edges.`,
            block_id: blockId,
            severity: "error",
          });
        }
        const edgeIds = new Set();
        const edgePairs = new Set();
        const edgeAllowed = new Set(["id", "source", "target", "label"]);
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i];
          const ePath = joinPointer(joinPointer(path, "edges"), i);
          if (!isPlainObject(e)) {
            errors.push({
              code: "INVALID_FIELD",
              path: ePath,
              message: "Flow edge must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(e, edgeAllowed, ePath, errors, blockId);
          if (!isValidId(e.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(ePath, "id"),
              message: "Flow edge id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (edgeIds.has(e.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(ePath, "id"),
              message: `Duplicate flow edge id "${e.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            edgeIds.add(e.id);
          }

          const srcNode = nodeMap.get(e.source);
          const tgtNode = nodeMap.get(e.target);
          if (!srcNode) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(ePath, "source"),
              message: `Flow edge source "${e.source}" does not exist.`,
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          if (!tgtNode) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(ePath, "target"),
              message: `Flow edge target "${e.target}" does not exist.`,
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          if (e.source === e.target) {
            errors.push({
              code: "INVALID_FIELD",
              path: ePath,
              message: `Flow edge "${e.id}" cannot self-loop on node "${e.source}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          const pairKey = `${e.source}->${e.target}`;
          if (edgePairs.has(pairKey)) {
            errors.push({
              code: "INVALID_FIELD",
              path: ePath,
              message: `Duplicate flow edge from "${e.source}" to "${e.target}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            edgePairs.add(pairKey);
          }
          if (srcNode.type === "output") {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(ePath, "source"),
              message: `Cannot connect out of output node "${e.source}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (tgtNode.type === "source") {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(ePath, "target"),
              message: `Cannot connect into source node "${e.target}".`,
              block_id: blockId,
              severity: "error",
            });
          }
        }
      }

      if (raw.highlight_path !== undefined) {
        if (!Array.isArray(raw.highlight_path)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "highlight_path"),
            message: "flow.highlight_path must be an array of node IDs.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          for (let i = 0; i < raw.highlight_path.length; i++) {
            const nid = raw.highlight_path[i];
            if (!nodeMap.has(nid)) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(joinPointer(path, "highlight_path"), i),
                message: `highlight_path references unknown node "${nid}".`,
                block_id: blockId,
                severity: "error",
              });
            }
          }
        }
      }

      normalized = safeCloneJson({
        ...base,
        mode,
        layout,
        nodes: raw.nodes ?? [],
        edges,
        ...(raw.groups ? { groups: raw.groups } : {}),
        ...(raw.highlight_path ? { highlight_path: raw.highlight_path } : {}),
        height: raw.height ?? 320,
        show_minimap: Boolean(raw.show_minimap),
      });
      break;
    }

    case "checklist": {
      const items = [];
      if (!Array.isArray(raw.items) || raw.items.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "items"),
          message: "checklist.items must be a non-empty array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.items.length > LIMITS.MAX_CHECKLIST_ITEMS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "items"),
            message: `checklist.items exceeds max ${LIMITS.MAX_CHECKLIST_ITEMS}.`,
            block_id: blockId,
            severity: "error",
          });
        }
        const itemIds = new Set();
        const itemAllowed = new Set([
          "id",
          "label",
          "description",
          "checked",
          "owner",
          "status",
          "due",
          "disabled",
        ]);
        for (let i = 0; i < raw.items.length; i++) {
          const item = raw.items[i];
          const itemPath = joinPointer(joinPointer(path, "items"), i);
          if (!isPlainObject(item)) {
            errors.push({
              code: "INVALID_FIELD",
              path: itemPath,
              message: "Checklist item must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(item, itemAllowed, itemPath, errors, blockId);
          if (!isValidId(item.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "id"),
              message: "Checklist item id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (itemIds.has(item.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "id"),
              message: `Duplicate checklist item id "${item.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            itemIds.add(item.id);
          }
          if (typeof item.label !== "string" || !item.label.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "label"),
              message: "Checklist item label must be a non-empty string.",
              block_id: blockId,
              severity: "error",
            });
          }
          if (typeof item.checked !== "boolean") {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(itemPath, "checked"),
              message: "Checklist item checked must be a boolean.",
              block_id: blockId,
              severity: "error",
            });
          }
          items.push(safeCloneJson(item));
        }
      }
      normalized = {
        ...base,
        editable: raw.editable !== undefined ? Boolean(raw.editable) : true,
        items,
      };
      break;
    }

    case "form": {
      const mode = raw.mode ?? "draft";
      if (!ALLOWLISTED_FORM_MODES.includes(mode)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "mode"),
          message: `Invalid form mode "${mode}".`,
          block_id: blockId,
          severity: "error",
        });
      }
      const fieldIds = new Set();
      const fields = [];
      if (!Array.isArray(raw.fields) || raw.fields.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "fields"),
          message: "form.fields must be a non-empty array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.fields.length > LIMITS.MAX_FORM_FIELDS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "fields"),
            message: `form.fields exceeds max ${LIMITS.MAX_FORM_FIELDS}.`,
            block_id: blockId,
            severity: "error",
          });
        }
        const fieldAllowed = new Set([
          "id",
          "type",
          "label",
          "value",
          "placeholder",
          "description",
          "disabled",
          "options",
          "rules",
          "visible_when",
        ]);
        const ruleAllowed = new Set([
          "required",
          "minLength",
          "maxLength",
          "min",
          "max",
          "pattern",
          "oneOf",
        ]);
        const visibleWhenAllowed = new Set(["field", "equals", "not_equals", "in"]);

        for (let i = 0; i < raw.fields.length; i++) {
          const f = raw.fields[i];
          const fPath = joinPointer(joinPointer(path, "fields"), i);
          if (!isPlainObject(f)) {
            errors.push({
              code: "INVALID_FIELD",
              path: fPath,
              message: "Form field must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(f, fieldAllowed, fPath, errors, blockId);
          if (!isValidId(f.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(fPath, "id"),
              message: "Form field id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (fieldIds.has(f.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(fPath, "id"),
              message: `Duplicate form field id "${f.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            fieldIds.add(f.id);
          }
          if (!ALLOWLISTED_FORM_FIELD_TYPES.includes(f.type)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(fPath, "type"),
              message: `Invalid form field type "${f.type}".`,
              block_id: blockId,
              severity: "error",
            });
          }
          if (typeof f.label !== "string" || !f.label.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(fPath, "label"),
              message: "Form field label must be a non-empty string.",
              block_id: blockId,
              severity: "error",
            });
          }
          if (f.rules !== undefined) {
            if (!isPlainObject(f.rules)) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(fPath, "rules"),
                message: "Form field rules must be a declarative object.",
                block_id: blockId,
                severity: "error",
              });
            } else {
              checkAllowedKeys(f.rules, ruleAllowed, joinPointer(fPath, "rules"), errors, blockId);
              if (f.rules.pattern !== undefined) {
                const pat =
                  isPlainObject(f.rules.pattern) && typeof f.rules.pattern.value === "string"
                    ? f.rules.pattern.value
                    : f.rules.pattern;
                if (typeof pat !== "string" || pat.length > 256) {
                  errors.push({
                    code: "INVALID_FIELD",
                    path: joinPointer(joinPointer(fPath, "rules"), "pattern"),
                    message: "Form rule pattern must be a regex string (max 256 chars).",
                    block_id: blockId,
                    severity: "error",
                  });
                } else {
                  try {
                    new RegExp(pat);
                  } catch {
                    errors.push({
                      code: "INVALID_FIELD",
                      path: joinPointer(joinPointer(fPath, "rules"), "pattern"),
                      message: `Invalid regular expression pattern "${pat}".`,
                      block_id: blockId,
                      severity: "error",
                    });
                  }
                }
              }
            }
          }
          if (f.visible_when !== undefined) {
            if (!isPlainObject(f.visible_when)) {
              errors.push({
                code: "INVALID_FIELD",
                path: joinPointer(fPath, "visible_when"),
                message: "visible_when must be a declarative predicate object.",
                block_id: blockId,
                severity: "error",
              });
            } else {
              checkAllowedKeys(
                f.visible_when,
                visibleWhenAllowed,
                joinPointer(fPath, "visible_when"),
                errors,
                blockId,
              );
              if (typeof f.visible_when.field !== "string" || !f.visible_when.field.trim()) {
                errors.push({
                  code: "INVALID_FIELD",
                  path: joinPointer(joinPointer(fPath, "visible_when"), "field"),
                  message: "visible_when.field must be a non-empty string.",
                  block_id: blockId,
                  severity: "error",
                });
              }
            }
          }
          fields.push(safeCloneJson(f));
        }

        // Cross-check visible_when field targets
        for (let i = 0; i < fields.length; i++) {
          const vw = fields[i].visible_when;
          if (vw && typeof vw.field === "string" && !fieldIds.has(vw.field)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(joinPointer(joinPointer(path, "fields"), i), "visible_when"),
              message: `visible_when references unknown form field "${vw.field}".`,
              block_id: blockId,
              severity: "error",
            });
          }
        }
      }

      normalized = {
        ...base,
        mode,
        submit_label: typeof raw.submit_label === "string" ? raw.submit_label : "Submit",
        ...(raw.description !== undefined ? { description: raw.description } : {}),
        fields,
      };
      break;
    }

    case "tabs": {
      if (depth + 1 > maxDepth) {
        errors.push({
          code: "NESTING_DEPTH_EXCEEDED",
          path,
          message: `Container nesting exceeds maximum depth (${maxDepth}).`,
          block_id: blockId,
          severity: "error",
        });
        return null;
      }
      const variant = raw.variant ?? "pill";
      if (!["pill", "underline"].includes(variant)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "variant"),
          message: 'tabs.variant must be "pill" or "underline".',
          block_id: blockId,
          severity: "error",
        });
      }
      const tabIds = new Set();
      const tabs = [];
      if (!Array.isArray(raw.tabs) || raw.tabs.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "tabs"),
          message: "tabs.tabs must be a non-empty array (1..8).",
          block_id: blockId,
          severity: "error",
        });
      } else {
        if (raw.tabs.length > LIMITS.MAX_TABS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: joinPointer(path, "tabs"),
            message: `tabs.tabs exceeds max ${LIMITS.MAX_TABS}.`,
            block_id: blockId,
            severity: "error",
          });
        }
        const tabAllowed = new Set(["id", "label", "icon", "badge", "disabled", "blocks"]);
        for (let i = 0; i < raw.tabs.length; i++) {
          const tab = raw.tabs[i];
          const tabPath = joinPointer(joinPointer(path, "tabs"), i);
          if (!isPlainObject(tab)) {
            errors.push({
              code: "INVALID_FIELD",
              path: tabPath,
              message: "Tab entry must be an object.",
              block_id: blockId,
              severity: "error",
            });
            continue;
          }
          checkAllowedKeys(tab, tabAllowed, tabPath, errors, blockId);
          if (!isValidId(tab.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(tabPath, "id"),
              message: "Tab id must be a valid identifier.",
              block_id: blockId,
              severity: "error",
            });
          } else if (tabIds.has(tab.id)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(tabPath, "id"),
              message: `Duplicate tab id "${tab.id}".`,
              block_id: blockId,
              severity: "error",
            });
          } else {
            tabIds.add(tab.id);
          }
          if (typeof tab.label !== "string" || !tab.label.trim()) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(tabPath, "label"),
              message: "Tab label must be a non-empty string.",
              block_id: blockId,
              severity: "error",
            });
          }
          const childBlocks = [];
          if (!Array.isArray(tab.blocks)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(tabPath, "blocks"),
              message: "Tab blocks must be an array.",
              block_id: blockId,
              severity: "error",
            });
          } else {
            for (let j = 0; j < tab.blocks.length; j++) {
              const child = validateBlock(
                tab.blocks[j],
                joinPointer(joinPointer(tabPath, "blocks"), j),
                ctx,
                depth + 1,
              );
              if (child) childBlocks.push(child);
            }
          }
          tabs.push({
            id: tab.id,
            label: tab.label ?? "",
            ...(tab.icon !== undefined ? { icon: tab.icon } : {}),
            ...(tab.badge !== undefined ? { badge: tab.badge } : {}),
            ...(tab.disabled !== undefined ? { disabled: Boolean(tab.disabled) } : {}),
            blocks: childBlocks,
          });
        }
      }
      if (raw.default_tab !== undefined && !tabIds.has(raw.default_tab)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "default_tab"),
          message: `default_tab "${raw.default_tab}" does not match any tab id.`,
          block_id: blockId,
          severity: "error",
        });
      }
      normalized = {
        ...base,
        variant,
        default_tab: raw.default_tab ?? tabs.find(t => !t.disabled)?.id ?? null,
        tabs,
      };
      break;
    }

    case "master_detail": {
      if (depth + 1 > maxDepth) {
        errors.push({
          code: "NESTING_DEPTH_EXCEEDED",
          path,
          message: `Container nesting exceeds maximum depth (${maxDepth}).`,
          block_id: blockId,
          severity: "error",
        });
        return null;
      }
      let splitRatio = 0.5;
      if (raw.split_ratio !== undefined) {
        if (
          typeof raw.split_ratio !== "number" ||
          !Number.isFinite(raw.split_ratio) ||
          raw.split_ratio < 0.2 ||
          raw.split_ratio > 0.8
        ) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "split_ratio"),
            message: "master_detail.split_ratio must be a number between 0.2 and 0.8.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          splitRatio = raw.split_ratio;
        }
      }

      if (!raw.master && !raw.master_block_id) {
        errors.push({
          code: "INVALID_FIELD",
          path,
          message: "master_detail requires either inline master block or master_block_id.",
          block_id: blockId,
          severity: "error",
        });
      }

      let masterBlock = null;
      if (raw.master !== undefined) {
        masterBlock = validateBlock(raw.master, joinPointer(path, "master"), ctx, depth + 1);
        if (masterBlock && !["table", "tree_grid", "checklist"].includes(masterBlock.type)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "master"),
            message: 'master_detail.master must be of type "table", "tree_grid", or "checklist".',
            block_id: blockId,
            severity: "error",
          });
        }
      }

      if (raw.master_block_id !== undefined) {
        if (!isValidId(raw.master_block_id)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "master_block_id"),
            message: "master_detail.master_block_id must be a valid block identifier.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          ctx.pendingMasterRefs.push({
            blockId,
            targetId: raw.master_block_id,
            path: joinPointer(path, "master_block_id"),
          });
        }
      }

      let detailNorm = null;
      if (!isPlainObject(raw.detail)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "detail"),
          message: "master_detail.detail must be an object.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        const detailPath = joinPointer(path, "detail");
        const detailAllowed = new Set([
          "title_field",
          "subtitle_field",
          "status_field",
          "fields",
          "blocks",
        ]);
        checkAllowedKeys(raw.detail, detailAllowed, detailPath, errors, blockId);
        const detailBlocks = [];
        if (raw.detail.blocks !== undefined) {
          if (!Array.isArray(raw.detail.blocks)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(detailPath, "blocks"),
              message: "master_detail.detail.blocks must be an array.",
              block_id: blockId,
              severity: "error",
            });
          } else {
            for (let i = 0; i < raw.detail.blocks.length; i++) {
              const child = validateBlock(
                raw.detail.blocks[i],
                joinPointer(joinPointer(detailPath, "blocks"), i),
                ctx,
                depth + 1,
              );
              if (child) detailBlocks.push(child);
            }
          }
        }
        detailNorm = {
          ...(raw.detail.title_field ? { title_field: raw.detail.title_field } : {}),
          ...(raw.detail.subtitle_field ? { subtitle_field: raw.detail.subtitle_field } : {}),
          ...(raw.detail.status_field ? { status_field: raw.detail.status_field } : {}),
          ...(Array.isArray(raw.detail.fields) ? { fields: safeCloneJson(raw.detail.fields) } : {}),
          ...(raw.detail.blocks !== undefined ? { blocks: detailBlocks } : {}),
        };
      }

      normalized = {
        ...base,
        split_ratio: splitRatio,
        ...(raw.master_block_id ? { master_block_id: raw.master_block_id } : {}),
        ...(masterBlock ? { master: masterBlock } : {}),
        empty_message:
          typeof raw.empty_message === "string"
            ? raw.empty_message
            : "Select an item to inspect details.",
        detail: detailNorm ?? {},
      };
      break;
    }

    case "dashboard": {
      if (depth + 1 > maxDepth) {
        errors.push({
          code: "NESTING_DEPTH_EXCEEDED",
          path,
          message: `Container nesting exceeds maximum depth (${maxDepth}).`,
          block_id: blockId,
          severity: "error",
        });
        return null;
      }
      const preset = raw.preset ?? "grid";
      if (!ALLOWLISTED_DASHBOARD_PRESETS.includes(preset)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "preset"),
          message: `Invalid dashboard preset "${preset}".`,
          block_id: blockId,
          severity: "error",
        });
      }
      let gap = 12;
      if (raw.gap !== undefined) {
        if (typeof raw.gap !== "number" || !Number.isFinite(raw.gap) || raw.gap < 0 || raw.gap > 48) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(path, "gap"),
            message: "dashboard.gap must be a number between 0 and 48.",
            block_id: blockId,
            severity: "error",
          });
        } else {
          gap = raw.gap;
        }
      }
      if (raw.columns !== undefined && (!Number.isInteger(raw.columns) || raw.columns < 1 || raw.columns > 4)) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "columns"),
          message: "dashboard.columns must be an integer between 1 and 4.",
          block_id: blockId,
          severity: "error",
        });
      }
      const childBlocks = [];
      if (!Array.isArray(raw.blocks) || raw.blocks.length === 0) {
        errors.push({
          code: "INVALID_FIELD",
          path: joinPointer(path, "blocks"),
          message: "dashboard.blocks must be a non-empty array.",
          block_id: blockId,
          severity: "error",
        });
      } else {
        for (let i = 0; i < raw.blocks.length; i++) {
          const child = validateBlock(
            raw.blocks[i],
            joinPointer(joinPointer(path, "blocks"), i),
            ctx,
            depth + 1,
          );
          if (child) childBlocks.push(child);
        }
      }
      normalized = {
        ...base,
        preset,
        gap,
        ...(raw.columns !== undefined ? { columns: raw.columns } : {}),
        blocks: childBlocks,
      };
      break;
    }
  }

  if (normalized && blockId) {
    ctx.blockMap.set(blockId, normalized);
  }
  return normalized;
}

function detectLinkCycle(links) {
  const adjacency = new Map();
  for (const link of links) {
    if (!adjacency.has(link.source_block)) adjacency.set(link.source_block, []);
    adjacency.get(link.source_block).push(link.target_block);
  }
  const color = new Map(); // 0/undefined = unvisited, 1 = visiting, 2 = done
  const stack = [];

  function dfs(node) {
    color.set(node, 1);
    stack.push(node);
    const neighbors = adjacency.get(node) ?? [];
    for (const next of neighbors) {
      if (color.get(next) === 1) {
        const idx = stack.indexOf(next);
        return [...stack.slice(idx), next];
      }
      if (!color.get(next)) {
        const found = dfs(next);
        if (found) return found;
      }
    }
    stack.pop();
    color.set(node, 2);
    return null;
  }

  for (const node of adjacency.keys()) {
    if (!color.get(node)) {
      const cycle = dfs(node);
      if (cycle) return cycle;
    }
  }
  return null;
}

/**
 * Validate and normalize an untrusted artifact JSON document or string.
 * Never throws; returns a deterministic validation result.
 *
 * Options:
 * - `strict` (boolean, default false): reject unknown block types when true
 * - `allowUnknownBlocks` (boolean): inverse alias for `strict`
 * - `maxDepth` (number, default 6)
 * - `maxBlocks` (number, default 128)
 * - `allowRemoteImageUrls` (boolean, default false)
 */
export function validateArtifact(input, options = {}) {
  const errors = [];
  const warnings = [];

  const strict =
    options?.allowUnknownBlocks !== undefined
      ? !options.allowUnknownBlocks
      : Boolean(options?.strict);
  const maxDepth =
    Number.isInteger(options?.maxDepth) && options.maxDepth >= 1
      ? options.maxDepth
      : LIMITS.MAX_DEPTH;
  const maxBlocks =
    Number.isInteger(options?.maxBlocks) && options.maxBlocks >= 1
      ? options.maxBlocks
      : LIMITS.MAX_BLOCKS;
  const allowRemoteImageUrls = Boolean(options?.allowRemoteImageUrls);

  let doc = input;
  if (typeof input === "string") {
    try {
      doc = JSON.parse(input);
    } catch (err) {
      errors.push({
        code: "INVALID_ENVELOPE",
        path: "#",
        message: `Invalid JSON input: ${err?.message ?? "parse failed"}.`,
        block_id: null,
        severity: "error",
      });
      return { ok: false, valid: false, artifact: null, normalized: null, errors, warnings };
    }
  }

  if (!isPlainObject(doc)) {
    errors.push({
      code: "INVALID_ENVELOPE",
      path: "#",
      message: "Artifact root must be a plain JSON object.",
      block_id: null,
      severity: "error",
    });
    return { ok: false, valid: false, artifact: null, normalized: null, errors, warnings };
  }

  // Deep security scan first (reserved keys, functions, non-plain instances, dangerous URIs)
  scanSecurity(doc, "#", errors);

  // Unknown top-level keys
  checkAllowedKeys(doc, ENVELOPE_KEYS, "#", errors, null, "INVALID_ENVELOPE");

  // Schema version
  if (doc.schema_version === undefined) {
    errors.push({
      code: "INVALID_ENVELOPE",
      path: "#/schema_version",
      message: "Missing required envelope field schema_version.",
      block_id: null,
      severity: "error",
    });
  } else if (doc.schema_version !== ARTIFACT_SCHEMA_VERSION) {
    errors.push({
      code: "UNSUPPORTED_SCHEMA_VERSION",
      path: "#/schema_version",
      message: `Unsupported schema_version "${doc.schema_version}". Expected ${ARTIFACT_SCHEMA_VERSION}.`,
      block_id: null,
      severity: "error",
    });
  }

  // ID & title
  if (!isValidId(doc.id)) {
    errors.push({
      code: "INVALID_ENVELOPE",
      path: "#/id",
      message: "Artifact id must match /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.",
      block_id: null,
      severity: "error",
    });
  }
  if (
    typeof doc.title !== "string" ||
    !doc.title.trim() ||
    doc.title.length > LIMITS.MAX_TITLE_CHARS
  ) {
    errors.push({
      code: "INVALID_ENVELOPE",
      path: "#/title",
      message: `Artifact title must be a non-empty string (max ${LIMITS.MAX_TITLE_CHARS} chars).`,
      block_id: null,
      severity: "error",
    });
  }
  if (
    doc.subtitle !== undefined &&
    (typeof doc.subtitle !== "string" || doc.subtitle.length > LIMITS.MAX_SUBTITLE_CHARS)
  ) {
    errors.push({
      code: "INVALID_FIELD",
      path: "#/subtitle",
      message: `Artifact subtitle must be a string (max ${LIMITS.MAX_SUBTITLE_CHARS} chars).`,
      block_id: null,
      severity: "error",
    });
  }

  const kind = doc.kind ?? "report";
  if (!ALLOWLISTED_DOCUMENT_KINDS.includes(kind)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "#/kind",
      message: `Invalid artifact kind "${kind}". Expected one of: ${ALLOWLISTED_DOCUMENT_KINDS.join(", ")}.`,
      block_id: null,
      severity: "error",
    });
  }

  if (doc.created_at !== undefined && !isValidTimestamp(doc.created_at)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "#/created_at",
      message: "created_at must be an ISO-8601 string or finite epoch ms.",
      block_id: null,
      severity: "error",
    });
  }
  if (doc.updated_at !== undefined && !isValidTimestamp(doc.updated_at)) {
    errors.push({
      code: "INVALID_FIELD",
      path: "#/updated_at",
      message: "updated_at must be an ISO-8601 string or finite epoch ms.",
      block_id: null,
      severity: "error",
    });
  }

  // Author
  let authorNorm;
  if (doc.author !== undefined) {
    if (!isPlainObject(doc.author)) {
      errors.push({
        code: "INVALID_FIELD",
        path: "#/author",
        message: "author must be an object.",
        block_id: null,
        severity: "error",
      });
    } else {
      checkAllowedKeys(doc.author, new Set(["name", "role", "model"]), "#/author", errors);
      if (typeof doc.author.name !== "string" || !doc.author.name.trim()) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/author/name",
          message: "author.name must be a non-empty string.",
          block_id: null,
          severity: "error",
        });
      }
      if (doc.author.role !== undefined && !["agent", "user", "system"].includes(doc.author.role)) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/author/role",
          message: 'author.role must be "agent", "user", or "system".',
          block_id: null,
          severity: "error",
        });
      }
      authorNorm = safeCloneJson(doc.author);
    }
  }

  // Source
  let sourceNorm;
  if (doc.source !== undefined) {
    if (!isPlainObject(doc.source)) {
      errors.push({
        code: "INVALID_FIELD",
        path: "#/source",
        message: "source must be an object.",
        block_id: null,
        severity: "error",
      });
    } else {
      checkAllowedKeys(
        doc.source,
        new Set(["mode", "label", "updated_at", "stale_after_ms"]),
        "#/source",
        errors,
      );
      if (!ALLOWLISTED_SOURCE_MODES.includes(doc.source.mode)) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/source/mode",
          message: `source.mode must be one of: ${ALLOWLISTED_SOURCE_MODES.join(", ")}.`,
          block_id: null,
          severity: "error",
        });
      }
      if (doc.source.updated_at !== undefined && !isValidTimestamp(doc.source.updated_at)) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/source/updated_at",
          message: "source.updated_at must be an ISO-8601 string or finite epoch ms.",
          block_id: null,
          severity: "error",
        });
      }
      if (
        doc.source.stale_after_ms !== undefined &&
        (!Number.isInteger(doc.source.stale_after_ms) || doc.source.stale_after_ms < 0)
      ) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/source/stale_after_ms",
          message: "source.stale_after_ms must be a non-negative integer.",
          block_id: null,
          severity: "error",
        });
      }
      sourceNorm = safeCloneJson(doc.source);
    }
  }

  // Root layout
  let layoutNorm = { preset: "stack", gap: 12 };
  if (doc.layout !== undefined) {
    if (!isPlainObject(doc.layout)) {
      errors.push({
        code: "INVALID_FIELD",
        path: "#/layout",
        message: "layout must be an object.",
        block_id: null,
        severity: "error",
      });
    } else {
      checkAllowedKeys(doc.layout, new Set(["preset", "max_width", "gap"]), "#/layout", errors);
      const preset = doc.layout.preset ?? "stack";
      if (!["stack", "dashboard"].includes(preset)) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/layout/preset",
          message: 'layout.preset must be "stack" or "dashboard".',
          block_id: null,
          severity: "error",
        });
      }
      const gap = doc.layout.gap ?? 12;
      if (typeof gap !== "number" || !Number.isFinite(gap) || gap < 0 || gap > 48) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/layout/gap",
          message: "layout.gap must be a finite number between 0 and 48.",
          block_id: null,
          severity: "error",
        });
      }
      if (
        doc.layout.max_width !== undefined &&
        (typeof doc.layout.max_width !== "number" || !Number.isFinite(doc.layout.max_width) || doc.layout.max_width < 200)
      ) {
        errors.push({
          code: "INVALID_FIELD",
          path: "#/layout/max_width",
          message: "layout.max_width must be a finite number >= 200.",
          block_id: null,
          severity: "error",
        });
      }
      layoutNorm = {
        preset,
        gap,
        ...(doc.layout.max_width !== undefined ? { max_width: doc.layout.max_width } : {}),
      };
    }
  }

  // Datasets
  const datasetsNorm = {};
  if (doc.datasets !== undefined) {
    if (!isPlainObject(doc.datasets)) {
      errors.push({
        code: "INVALID_FIELD",
        path: "#/datasets",
        message: "datasets must be a map of dataset name to array of objects.",
        block_id: null,
        severity: "error",
      });
    } else {
      const dsNames = Object.keys(doc.datasets).filter(k => !RESERVED_KEYS.includes(k));
      if (dsNames.length > LIMITS.MAX_DATASETS) {
        errors.push({
          code: "SIZE_LIMIT_EXCEEDED",
          path: "#/datasets",
          message: `datasets exceeds max ${LIMITS.MAX_DATASETS} entries.`,
          block_id: null,
          severity: "error",
        });
      }
      for (const name of dsNames) {
        const dsPath = joinPointer("#/datasets", name);
        const rows = doc.datasets[name];
        if (!Array.isArray(rows)) {
          errors.push({
            code: "INVALID_FIELD",
            path: dsPath,
            message: `Dataset "${name}" must be an array of objects.`,
            block_id: null,
            severity: "error",
          });
          continue;
        }
        if (rows.length > LIMITS.MAX_TABLE_ROWS) {
          errors.push({
            code: "SIZE_LIMIT_EXCEEDED",
            path: dsPath,
            message: `Dataset "${name}" exceeds max ${LIMITS.MAX_TABLE_ROWS} records.`,
            block_id: null,
            severity: "error",
          });
        }
        datasetsNorm[name] = safeCloneJson(rows);
      }
    }
  }

  // Blocks
  const ctx = {
    errors,
    warnings,
    seenIds: new Set(),
    blockMap: new Map(),
    pendingMasterRefs: [],
    datasets: datasetsNorm,
    strict,
    maxDepth,
    maxBlocks,
    allowRemoteImageUrls,
    blockCount: 0,
  };

  const normalizedBlocks = [];
  if (!Array.isArray(doc.blocks) || doc.blocks.length === 0) {
    errors.push({
      code: "INVALID_ENVELOPE",
      path: "#/blocks",
      message: "Artifact must contain a non-empty blocks array.",
      block_id: null,
      severity: "error",
    });
  } else {
    for (let i = 0; i < doc.blocks.length; i++) {
      const block = validateBlock(doc.blocks[i], joinPointer("#/blocks", i), ctx, 1);
      if (block) normalizedBlocks.push(block);
    }
  }

  // Resolve master_detail.master_block_id references
  for (const ref of ctx.pendingMasterRefs) {
    const target = ctx.blockMap.get(ref.targetId);
    if (!target) {
      errors.push({
        code: "INVALID_LINK_TARGET",
        path: ref.path,
        message: `master_block_id "${ref.targetId}" does not exist in this artifact.`,
        block_id: ref.blockId,
        severity: "error",
      });
    } else if (!["table", "tree_grid", "checklist"].includes(target.type)) {
      errors.push({
        code: "INVALID_FIELD",
        path: ref.path,
        message: `master_block_id "${ref.targetId}" must reference a table, tree_grid, or checklist block.`,
        block_id: ref.blockId,
        severity: "error",
      });
    }
  }

  // Links validation + cycle detection
  const normalizedLinks = [];
  if (doc.links !== undefined) {
    if (!Array.isArray(doc.links)) {
      errors.push({
        code: "INVALID_FIELD",
        path: "#/links",
        message: "links must be an array.",
        block_id: null,
        severity: "error",
      });
    } else {
      const linkIds = new Set();
      const linkAllowed = new Set([
        "id",
        "source_block",
        "event",
        "target_block",
        "action",
        "field_map",
      ]);
      for (let i = 0; i < doc.links.length; i++) {
        const link = doc.links[i];
        const lPath = joinPointer("#/links", i);
        if (!isPlainObject(link)) {
          errors.push({
            code: "INVALID_FIELD",
            path: lPath,
            message: "Link entry must be an object.",
            block_id: null,
            severity: "error",
          });
          continue;
        }
        checkAllowedKeys(link, linkAllowed, lPath, errors);
        if (!isValidId(link.id)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(lPath, "id"),
            message: "Link id must be a valid identifier.",
            block_id: null,
            severity: "error",
          });
        } else if (linkIds.has(link.id)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(lPath, "id"),
            message: `Duplicate link id "${link.id}".`,
            block_id: null,
            severity: "error",
          });
        } else {
          linkIds.add(link.id);
        }

        if (typeof link.source_block !== "string" || !ctx.blockMap.has(link.source_block)) {
          errors.push({
            code: "INVALID_LINK_TARGET",
            path: joinPointer(lPath, "source_block"),
            message: `Source block "${link.source_block}" does not exist in this artifact.`,
            block_id: link.source_block ?? null,
            severity: "error",
          });
        }
        if (typeof link.target_block !== "string" || !ctx.blockMap.has(link.target_block)) {
          errors.push({
            code: "INVALID_LINK_TARGET",
            path: joinPointer(lPath, "target_block"),
            message: `Target block "${link.target_block}" does not exist in this artifact.`,
            block_id: link.source_block ?? null,
            severity: "error",
          });
        }
        if (
          typeof link.source_block === "string" &&
          link.source_block === link.target_block
        ) {
          errors.push({
            code: "INVALID_LINK_TARGET",
            path: lPath,
            message: `Link "${link.id}" cannot target its own source block "${link.source_block}".`,
            block_id: link.source_block,
            severity: "error",
          });
        }
        if (!ALLOWLISTED_LINK_EVENTS.includes(link.event)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(lPath, "event"),
            message: `Invalid link event "${link.event}".`,
            block_id: link.source_block ?? null,
            severity: "error",
          });
        }
        if (!ALLOWLISTED_LINK_ACTIONS.includes(link.action)) {
          errors.push({
            code: "INVALID_FIELD",
            path: joinPointer(lPath, "action"),
            message: `Invalid link action "${link.action}".`,
            block_id: link.source_block ?? null,
            severity: "error",
          });
        }
        let fieldMap = { id: "id" };
        if (link.field_map !== undefined) {
          if (!isPlainObject(link.field_map)) {
            errors.push({
              code: "INVALID_FIELD",
              path: joinPointer(lPath, "field_map"),
              message: "link.field_map must be a plain Record<string, string>.",
              block_id: link.source_block ?? null,
              severity: "error",
            });
          } else {
            fieldMap = {};
            for (const [k, v] of Object.entries(link.field_map)) {
              if (RESERVED_KEYS.includes(k)) continue;
              if (typeof v !== "string" || !v.trim()) {
                errors.push({
                  code: "INVALID_FIELD",
                  path: joinPointer(joinPointer(lPath, "field_map"), k),
                  message: "link.field_map values must be non-empty strings.",
                  block_id: link.source_block ?? null,
                  severity: "error",
                });
              } else {
                fieldMap[k] = v;
              }
            }
          }
        }
        normalizedLinks.push({
          id: link.id,
          source_block: link.source_block,
          event: link.event,
          target_block: link.target_block,
          action: link.action,
          field_map: fieldMap,
        });
      }

      const cycle = detectLinkCycle(normalizedLinks);
      if (cycle) {
        errors.push({
          code: "INVALID_LINK_TARGET",
          path: "#/links",
          message: `Cross-block links contain a cycle: ${cycle.join(" -> ")}.`,
          block_id: cycle[0] ?? null,
          severity: "error",
        });
      }
    }
  }

  // Metadata
  let metadataNorm;
  if (doc.metadata !== undefined) {
    if (!isPlainObject(doc.metadata)) {
      errors.push({
        code: "INVALID_FIELD",
        path: "#/metadata",
        message: "metadata must be a plain JSON object.",
        block_id: null,
        severity: "error",
      });
    } else {
      metadataNorm = safeCloneJson(doc.metadata);
    }
  }

  const ok = errors.length === 0;
  const artifact = ok
    ? {
        schema_version: ARTIFACT_SCHEMA_VERSION,
        id: doc.id,
        title: doc.title,
        ...(doc.subtitle !== undefined ? { subtitle: doc.subtitle } : {}),
        kind,
        ...(doc.created_at !== undefined ? { created_at: doc.created_at } : {}),
        ...(doc.updated_at !== undefined ? { updated_at: doc.updated_at } : {}),
        ...(authorNorm ? { author: authorNorm } : {}),
        ...(sourceNorm ? { source: sourceNorm } : {}),
        layout: layoutNorm,
        datasets: datasetsNorm,
        links: normalizedLinks,
        blocks: normalizedBlocks,
        ...(metadataNorm ? { metadata: metadataNorm } : {}),
      }
    : null;

  return {
    ok,
    valid: ok,
    artifact,
    normalized: artifact,
    errors,
    warnings,
  };
}

/** Alias matching Phase 2 naming convention. */
export const validateArtifactDocument = validateArtifact;

/** Strict wrapper that throws ArtifactValidationError if validation fails. */
export function parseArtifact(input, options = {}) {
  const result = validateArtifact(input, options);
  if (!result.ok) {
    const first = result.errors[0];
    throw new ArtifactValidationError(
      first
        ? `Invalid artifact (${first.code} at ${first.path}): ${first.message}`
        : "Invalid artifact document.",
      { errors: result.errors, warnings: result.warnings },
    );
  }
  return result.artifact;
}

// ---------------------------------------------------------------------------
// Responsive Layout Resolver (340 - 900+ logical px)
// ---------------------------------------------------------------------------

export function resolveResponsiveTier(widthPx) {
  const w = Number.isFinite(widthPx) ? widthPx : 420;
  if (w < 480) return "compact";
  if (w < 640) return "medium";
  if (w < 900) return "wide";
  return "expanded";
}

export function resolveMetricsColumns(requested = 2, widthPx = 420) {
  const req = Math.max(1, Math.min(4, Number.isInteger(requested) ? requested : 2));
  const w = Number.isFinite(widthPx) ? widthPx : 420;
  if (w < 480) return 1;
  if (w < 760) return Math.min(req, 2);
  return req;
}

export function resolveMasterDetailMode(widthPx = 420) {
  const w = Number.isFinite(widthPx) ? widthPx : 420;
  return w > 640 ? "split" : "stacked";
}

/**
 * Resolves a `dashboard` block (or root layout) into responsive visual rows
 * across Herdr's 340-900+ logical px panel width envelope.
 */
export function resolveDashboardLayout(block, widthPx = 420) {
  const tier = resolveResponsiveTier(widthPx);
  const preset = block?.preset ?? "grid";
  const gap = Number.isFinite(block?.gap) ? block.gap : 12;
  const children = Array.isArray(block?.blocks) ? block.blocks : [];

  let columns = 1;
  let columnFractions = [1];

  if (tier === "compact" || preset === "stack") {
    columns = 1;
    columnFractions = [1];
  } else if (tier === "medium") {
    columns = preset === "sidebar_detail" ? 1 : 2;
    columnFractions = columns === 2 ? [0.5, 0.5] : [1];
  } else if (tier === "wide") {
    if (preset === "sidebar_detail") {
      columns = 2;
      columnFractions = [0.38, 0.62];
    } else if (preset === "split_2" || preset === "kpi_top") {
      columns = 2;
      columnFractions = [0.5, 0.5];
    } else {
      columns = Math.min(block?.columns ?? 2, 2);
      columnFractions = Array.from({ length: columns }, () => 1 / columns);
    }
  } else {
    // expanded >= 900px
    if (preset === "sidebar_detail") {
      columns = 2;
      columnFractions = [0.34, 0.66];
    } else if (preset === "split_2") {
      columns = 2;
      columnFractions = [0.5, 0.5];
    } else if (preset === "kpi_top") {
      columns = Math.max(2, Math.min(block?.columns ?? 3, 4));
      columnFractions = Array.from({ length: columns }, () => 1 / columns);
    } else {
      columns = Math.max(1, Math.min(block?.columns ?? 3, 4));
      columnFractions = Array.from({ length: columns }, () => 1 / columns);
    }
  }

  const rows = [];
  if (columns === 1) {
    for (const child of children) {
      rows.push([{ block: child, span: 1, weight: 1 }]);
    }
    return { tier, preset, columns, gap, columnFractions, rows };
  }

  let currentRow = [];
  let usedCols = 0;

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    const isKpiTopBanner = preset === "kpi_top" && i === 0;
    const rawSpan = isKpiTopBanner ? columns : child?.span === 2 ? Math.min(2, columns) : 1;

    if (usedCols + rawSpan > columns && currentRow.length > 0) {
      rows.push(currentRow);
      currentRow = [];
      usedCols = 0;
    }

    let weight = rawSpan;
    if (preset === "sidebar_detail" && columns === 2 && rawSpan === 1) {
      weight = currentRow.length === 0 ? columnFractions[0] : columnFractions[1];
    }

    currentRow.push({ block: child, span: rawSpan, weight });
    usedCols += rawSpan;

    if (usedCols >= columns) {
      rows.push(currentRow);
      currentRow = [];
      usedCols = 0;
    }
  }
  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  return { tier, preset, columns, gap, columnFractions, rows };
}

// ---------------------------------------------------------------------------
// CommonMark Subset Parser (Pure JS, Zero Raw HTML Passthrough)
// ---------------------------------------------------------------------------

/**
 * Parses inline markdown spans (`**bold**`, `*italic*`, `` `code` ``) into
 * declarative runs with no HTML evaluation.
 */
export function parseMarkdownInline(text) {
  const input = String(text ?? "");
  const runs = [];
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;
  while ((match = tokenRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ type: "text", text: input.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith("`")) {
      runs.push({ type: "code", text: token.slice(1, -1) });
    } else if (token.startsWith("**")) {
      runs.push({ type: "bold", text: token.slice(2, -2) });
    } else {
      runs.push({ type: "italic", text: token.slice(1, -1) });
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < input.length) {
    runs.push({ type: "text", text: input.slice(lastIndex) });
  }
  return runs.length ? runs : [{ type: "text", text: "" }];
}

/**
 * Parses a CommonMark subset into block AST nodes for native GPUI rendering.
 */
export function parseMarkdownBlocks(content) {
  const lines = String(content ?? "").split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = /^```([a-zA-Z0-9._-]*)\s*$/.exec(trimmed);
    if (fenceMatch) {
      const language = fenceMatch[1] || "";
      const codeLines = [];
      i += 1;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // consume closing fence
      blocks.push({ type: "code", language, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // Heading
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: "heading",
        level: headingMatch[1].length,
        text: headingMatch[2].trim(),
        runs: parseMarkdownInline(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const joined = quoteLines.join(" ");
      blocks.push({ type: "blockquote", text: joined, runs: parseMarkdownInline(joined) });
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^[-*+]\s+/, "");
        items.push({ text, runs: parseMarkdownInline(text) });
        i += 1;
      }
      blocks.push({ type: "list", ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^\d+\.\s+/, "");
        items.push({ text, runs: parseMarkdownInline(text) });
        i += 1;
      }
      blocks.push({ type: "list", ordered: true, items });
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^```/.test(lines[i].trim()) &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !/^>/.test(lines[i].trim()) &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^(?:---+|\*\*\*+|___+)$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    const joined = paraLines.join(" ");
    blocks.push({ type: "paragraph", text: joined, runs: parseMarkdownInline(joined) });
  }

  return blocks;
}

// ---------------------------------------------------------------------------
// Declarative Predicate Helper for Form `visible_when`
// ---------------------------------------------------------------------------

export function evaluateVisibleWhen(predicate, values) {
  if (!predicate) return true;
  const actual = values?.[predicate.field];
  if (Object.prototype.hasOwnProperty.call(predicate, "equals")) {
    if (actual !== predicate.equals) return false;
  }
  if (Object.prototype.hasOwnProperty.call(predicate, "not_equals")) {
    if (actual === predicate.not_equals) return false;
  }
  if (Array.isArray(predicate.in)) {
    if (!predicate.in.includes(actual)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Pure-JS ArtifactController (State, Link Bus, Widget API, Snapshots)
// ---------------------------------------------------------------------------

function collectBlocks(blocks, map = new Map()) {
  if (!Array.isArray(blocks)) return map;
  for (const block of blocks) {
    if (!block || !block.id) continue;
    map.set(block.id, block);
    if (block.type === "tabs" && Array.isArray(block.tabs)) {
      for (const tab of block.tabs) collectBlocks(tab.blocks, map);
    } else if (block.type === "dashboard" && Array.isArray(block.blocks)) {
      collectBlocks(block.blocks, map);
    } else if (block.type === "master_detail") {
      if (block.master) collectBlocks([block.master], map);
      if (Array.isArray(block.detail?.blocks)) collectBlocks(block.detail.blocks, map);
    }
  }
  return map;
}

function collectExpandedTreeIds(nodes, out = []) {
  if (!Array.isArray(nodes)) return out;
  for (const node of nodes) {
    if (node.expanded) out.push(node.id);
    if (Array.isArray(node.children)) collectExpandedTreeIds(node.children, out);
  }
  return out;
}

function findTreeNode(nodes, id) {
  if (!Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (node.id === id) return node;
    const found = findTreeNode(node.children, id);
    if (found) return found;
  }
  return null;
}

function initialBlockState(block) {
  switch (block.type) {
    case "table":
      return {
        selected_row_ids: [],
        expanded_row_ids: [],
        highlighted_ids: [],
        query: "",
        status_filter: "all",
        sort: block.initial_sort ? { ...block.initial_sort } : null,
        page: 1,
        active_filters: {},
      };
    case "tree_grid":
      return {
        selected_ids: [],
        expanded_ids: collectExpandedTreeIds(block.nodes),
        highlighted_ids: [],
        active_filters: {},
      };
    case "chart":
      return {
        inspected_index: null,
        active_series: Array.isArray(block.series) ? block.series.map(s => s.id) : [],
        range: block.default_range ?? null,
        mode: block.default_mode ?? "line",
        highlighted_ids: [],
        active_filters: {},
      };
    case "comparison":
      return {
        selected_option_id: block.recommended_option_id ?? null,
        expanded_cells: [],
        show_disagreements_only: false,
      };
    case "flow":
      return {
        selected_node_ids: [],
        highlighted_path: Array.isArray(block.highlight_path) ? [...block.highlight_path] : [],
        collapsed_groups: Array.isArray(block.groups)
          ? block.groups.filter(g => g.collapsed).map(g => g.id)
          : [],
      };
    case "checklist":
      return {
        checked_ids: (block.items ?? []).filter(item => item.checked).map(item => item.id),
        total: (block.items ?? []).length,
      };
    case "form": {
      const values = {};
      for (const field of block.fields ?? []) {
        if (field.value !== undefined) values[field.id] = safeCloneJson(field.value);
        else if (field.type === "checkbox" || field.type === "switch") values[field.id] = false;
        else values[field.id] = "";
      }
      return {
        mode: block.mode ?? "draft",
        values,
        dirty: false,
        errors: {},
        submitted_at: null,
      };
    }
    case "tabs":
      return {
        active_tab: block.default_tab ?? block.tabs?.find(t => !t.disabled)?.id ?? null,
      };
    case "master_detail":
      return {
        selected_id: null,
        active_pane: "master",
      };
    default:
      return {};
  }
}

export class ArtifactController {
  constructor(options = {}) {
    this.strict =
      options?.allowUnknownBlocks !== undefined
        ? !options.allowUnknownBlocks
        : Boolean(options?.strict);
    this.allowRemoteImageUrls = Boolean(options?.allowRemoteImageUrls);
    this.context = isPlainObject(options?.context) ? safeCloneJson(options.context) : {};
    this.dataSources = isPlainObject(options?.dataSources) ? { ...options.dataSources } : {};
    this.onStateChange = typeof options?.onStateChange === "function" ? options.onStateChange : null;

    this.mounted = true;
    this.revision = 0;
    this.document = null;
    this.validation = { ok: false, valid: false, artifact: null, normalized: null, errors: [], warnings: [] };
    this.blockIndex = new Map();
    this.blockState = new Map();
    this.blockAsyncOverrides = new Map();
    this.activeLinks = new Map();
    this.receipts = new Map();
    this.busyReason = null;
    this._propagationToken = 0;
    this._listeners = new Set();

    this.id = typeof options?.id === "string" && options.id.trim() ? options.id : "artifact";

    if (options?.document !== undefined) {
      this.loadDocument(options.document, { id: options?.id });
    }
  }

  subscribe(listener) {
    if (typeof listener !== "function") return () => {};
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  _bump(reason = "update") {
    this.revision += 1;
    const snap = this.snapshot();
    this.onStateChange?.(snap, reason);
    for (const listener of this._listeners) {
      try {
        listener(snap, reason);
      } catch {
        // Keep other listeners running.
      }
    }
    return this.revision;
  }

  setBusy(reason = null) {
    this.busyReason = reason ? String(reason) : null;
  }

  busy() {
    return this.busyReason !== null;
  }

  setContext(context) {
    this.context = isPlainObject(context) ? safeCloneJson(context) : {};
  }

  setDataSource(blockId, adapter) {
    if (adapter == null) delete this.dataSources[blockId];
    else this.dataSources[blockId] = adapter;
  }

  /**
   * Loads and validates an artifact document. Preserves existing state only on reset=false.
   */
  loadDocument(doc, { id = null, strict = this.strict } = {}) {
    const result = validateArtifact(doc, {
      strict,
      allowRemoteImageUrls: this.allowRemoteImageUrls,
    });
    this.validation = result;
    if (!result.ok) {
      this.document = null;
      this.blockIndex.clear();
      this.blockState.clear();
      this.activeLinks.clear();
      this._bump("document.invalid");
      return result;
    }

    this.document = result.artifact;
    this.id = typeof id === "string" && id.trim() ? id : this.document.id;
    this.blockIndex = collectBlocks(this.document.blocks, new Map());
    this.blockState = new Map();
    for (const [blockId, block] of this.blockIndex) {
      this.blockState.set(blockId, initialBlockState(block));
    }
    this.activeLinks.clear();
    this.blockAsyncOverrides.clear();
    this._bump("document.load");
    return result;
  }

  getBlock(blockId) {
    return this.blockIndex.get(blockId) ?? null;
  }

  getBlockState(blockId) {
    return this.blockState.get(blockId) ?? null;
  }

  getBlockDataset(blockId) {
    const block = this.getBlock(blockId);
    if (!block) return [];
    const adapter = this.dataSources[blockId];
    if (adapter && typeof adapter.read === "function") {
      const readVal = adapter.read();
      if (Array.isArray(readVal?.rows)) return readVal.rows;
      if (Array.isArray(readVal?.data)) return readVal.data;
      if (Array.isArray(readVal)) return readVal;
    }
    if (Array.isArray(block.rows)) return block.rows;
    if (Array.isArray(block.data)) return block.data;
    if (Array.isArray(block.nodes)) return block.nodes;
    if (block.dataset && Array.isArray(this.document?.datasets?.[block.dataset])) {
      return this.document.datasets[block.dataset];
    }
    return [];
  }

  setBlockAsyncState(blockId, asyncState) {
    if (!this.blockIndex.has(blockId)) return false;
    if (asyncState == null) {
      this.blockAsyncOverrides.delete(blockId);
      this._bump("state.clear");
      return true;
    }
    if (!ALLOWLISTED_ASYNC_STATUSES.includes(asyncState.status)) {
      return false;
    }
    this.blockAsyncOverrides.set(blockId, {
      status: asyncState.status,
      source: ALLOWLISTED_SOURCE_MODES.includes(asyncState.source)
        ? asyncState.source
        : this.document?.source?.mode ?? "snapshot",
      updated_at: asyncState.updated_at ?? this.document?.source?.updated_at ?? null,
      message: typeof asyncState.message === "string" ? asyncState.message : "",
      ...(Number.isInteger(asyncState.samples_needed)
        ? { samples_needed: asyncState.samples_needed }
        : {}),
    });
    this._bump("state.update");
    return true;
  }

  getBlockAsyncState(blockId) {
    const block = this.getBlock(blockId);
    const defaultSource = this.document?.source?.mode ?? "snapshot";
    const defaultUpdatedAt = this.document?.source?.updated_at ?? this.document?.updated_at ?? null;

    if (this.blockAsyncOverrides.has(blockId)) {
      return { ...this.blockAsyncOverrides.get(blockId) };
    }
    const adapter = this.dataSources[blockId];
    if (adapter && typeof adapter.read === "function") {
      const readVal = adapter.read();
      if (readVal?.state && ALLOWLISTED_ASYNC_STATUSES.includes(readVal.state.status)) {
        return {
          status: readVal.state.status,
          source: readVal.state.source ?? defaultSource,
          updated_at: readVal.state.updated_at ?? readVal.state.updatedAt ?? defaultUpdatedAt,
          message: readVal.state.message ?? "",
          ...(Number.isInteger(readVal.state.samples_needed ?? readVal.state.samplesNeeded)
            ? { samples_needed: readVal.state.samples_needed ?? readVal.state.samplesNeeded }
            : {}),
        };
      }
    }
    if (block?.state) {
      return {
        status: block.state.status,
        source: block.state.source ?? defaultSource,
        updated_at: block.state.updated_at ?? defaultUpdatedAt,
        message: block.state.message ?? "",
        ...(Number.isInteger(block.state.samples_needed)
          ? { samples_needed: block.state.samples_needed }
          : {}),
      };
    }
    if (block && ["table", "tree_grid"].includes(block.type)) {
      const data = this.getBlockDataset(blockId);
      if (data.length === 0) {
        return { status: "empty", source: defaultSource, updated_at: defaultUpdatedAt, message: "" };
      }
    }
    if (block && block.type === "chart" && block.kind !== "sparkline") {
      const data = this.getBlockDataset(blockId);
      if (data.length === 0) {
        return { status: "empty", source: defaultSource, updated_at: defaultUpdatedAt, message: "" };
      }
    }
    return {
      status: "ready",
      source: defaultSource,
      updated_at: defaultUpdatedAt,
      message: "",
    };
  }

  // -------------------------------------------------------------------------
  // Interactive Block Actions
  // -------------------------------------------------------------------------

  toggleChecklistItem(blockId, itemId, explicitChecked = undefined) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "checklist" || !state) {
      return { ok: false, code: "NOT_FOUND", message: `Checklist block "${blockId}" not found.` };
    }
    if (block.editable === false) {
      return { ok: false, code: "INVALID_ARGUMENT", message: `Checklist "${blockId}" is read-only.` };
    }
    const item = (block.items ?? []).find(it => it.id === itemId);
    if (!item) {
      return { ok: false, code: "NOT_FOUND", message: `Checklist item "${itemId}" not found.` };
    }
    if (item.disabled) {
      return { ok: false, code: "INVALID_ARGUMENT", message: `Checklist item "${itemId}" is disabled.` };
    }
    const set = new Set(state.checked_ids);
    const next = explicitChecked !== undefined ? Boolean(explicitChecked) : !set.has(itemId);
    if (next) set.add(itemId);
    else set.delete(itemId);
    state.checked_ids = [...set];
    item.checked = next;
    this._bump("checklist.toggle");
    return { ok: true, checked: next, checked_ids: [...state.checked_ids] };
  }

  setActiveTab(blockId, tabId) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "tabs" || !state) {
      return { ok: false, code: "NOT_FOUND", message: `Tabs block "${blockId}" not found.` };
    }
    const tab = (block.tabs ?? []).find(t => t.id === tabId);
    if (!tab || tab.disabled) {
      return {
        ok: false,
        code: "INVALID_ARGUMENT",
        message: `Tab "${tabId}" does not exist or is disabled.`,
      };
    }
    state.active_tab = tab.id;
    this._bump("tabs.change");
    return { ok: true, active_tab: tab.id };
  }

  selectMasterDetail(blockId, itemId) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "master_detail" || !state) {
      return { ok: false, code: "NOT_FOUND", message: `MasterDetail block "${blockId}" not found.` };
    }
    state.selected_id = itemId ?? null;
    state.active_pane = itemId != null ? "detail" : "master";
    this._bump("master_detail.select");
    return { ok: true, selected_id: state.selected_id, record: this.getMasterDetailRecord(blockId) };
  }

  getMasterDetailRecord(blockId) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "master_detail" || !state || state.selected_id == null) {
      return null;
    }
    const masterId = block.master ? block.master.id : block.master_block_id;
    const masterBlock = this.getBlock(masterId);
    if (!masterBlock) return null;

    let rawRecord = null;
    if (masterBlock.type === "table") {
      rawRecord = this.getBlockDataset(masterId).find(r => r.id === state.selected_id) ?? null;
    } else if (masterBlock.type === "tree_grid") {
      const node = findTreeNode(this.getBlockDataset(masterId), state.selected_id);
      rawRecord = node ? { id: node.id, ...node.cells, ...(node.details ? { details: node.details } : {}) } : null;
    } else if (masterBlock.type === "checklist") {
      rawRecord = (masterBlock.items ?? []).find(it => it.id === state.selected_id) ?? null;
    }
    if (!rawRecord) return null;

    const detail = block.detail ?? {};
    return {
      id: rawRecord.id,
      raw: rawRecord,
      title: detail.title_field ? rawRecord[detail.title_field] ?? rawRecord.id : rawRecord.name ?? rawRecord.title ?? rawRecord.id,
      subtitle: detail.subtitle_field ? rawRecord[detail.subtitle_field] ?? "" : "",
      status: detail.status_field ? rawRecord[detail.status_field] ?? null : rawRecord.status ?? null,
      fields: (detail.fields ?? []).map(f => ({
        key: f.key,
        label: f.label ?? f.key,
        value: rawRecord[f.key] ?? null,
        mono: Boolean(f.mono),
        tone: f.tone ?? null,
      })),
    };
  }

  getVisibleFormFields(blockId) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "form" || !state) return [];
    return (block.fields ?? []).filter(f => evaluateVisibleWhen(f.visible_when, state.values));
  }

  setFormValues(blockId, valuesPatch) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "form" || !state) {
      return { ok: false, code: "NOT_FOUND", message: `Form block "${blockId}" not found.` };
    }
    if (state.mode === "readonly" || state.mode === "approved") {
      return {
        ok: false,
        code: "INVALID_ARGUMENT",
        message: `Form "${blockId}" is in "${state.mode}" mode and cannot be edited.`,
      };
    }
    if (!isPlainObject(valuesPatch)) {
      return { ok: false, code: "INVALID_ARGUMENT", message: "values must be a plain object." };
    }
    const fieldMap = new Map((block.fields ?? []).map(f => [f.id, f]));
    for (const [k, v] of Object.entries(valuesPatch)) {
      if (RESERVED_KEYS.includes(k) || !fieldMap.has(k)) {
        return {
          ok: false,
          code: "INVALID_ARGUMENT",
          message: `Unknown form field "${k}" on block "${blockId}".`,
        };
      }
      state.values[k] = safeCloneJson(v);
    }
    state.dirty = true;

    const fieldErrors = {};
    for (const field of this.getVisibleFormFields(blockId)) {
      if (field.rules) {
        const res = validateField(state.values[field.id], field.rules);
        if (!res.valid) fieldErrors[field.id] = res.error;
      }
    }
    state.errors = fieldErrors;
    this._bump("form.set");
    return {
      ok: true,
      valid: Object.keys(fieldErrors).length === 0,
      values: safeCloneJson(state.values),
      errors: { ...fieldErrors },
    };
  }

  submitForm(blockId, now = Date.now()) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || block.type !== "form" || !state) {
      return { ok: false, code: "NOT_FOUND", message: `Form block "${blockId}" not found.` };
    }
    if (state.mode === "readonly") {
      return {
        ok: false,
        code: "INVALID_ARGUMENT",
        message: `Form "${blockId}" is read-only.`,
      };
    }
    const visibleFields = this.getVisibleFormFields(blockId);
    const fieldErrors = {};
    for (const field of visibleFields) {
      if (field.rules) {
        const res = validateField(state.values[field.id], field.rules);
        if (!res.valid) fieldErrors[field.id] = res.error;
      }
    }
    state.errors = fieldErrors;
    if (Object.keys(fieldErrors).length > 0) {
      this._bump("form.submit.invalid");
      return {
        ok: false,
        code: "INVALID_ARGUMENT",
        message: "Form validation failed.",
        field_errors: { ...fieldErrors },
      };
    }

    if (state.mode === "review") {
      state.mode = "approved";
    }
    state.dirty = false;
    state.submitted_at = now;
    const submittedValues = {};
    for (const field of visibleFields) {
      submittedValues[field.id] = safeCloneJson(state.values[field.id]);
    }
    this._bump("form.submit");
    return {
      ok: true,
      mode: state.mode,
      values: submittedValues,
      submitted_at: now,
    };
  }

  setViewState(blockId, view) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || !state) {
      return { ok: false, code: "NOT_FOUND", message: `Block "${blockId}" not found.` };
    }
    if (!isPlainObject(view)) {
      return { ok: false, code: "INVALID_ARGUMENT", message: "view must be a plain object." };
    }

    if (block.type === "tabs" && view.active_tab !== undefined) {
      return this.setActiveTab(blockId, view.active_tab);
    }
    if (block.type === "table") {
      if (typeof view.query === "string") state.query = view.query;
      if (typeof view.status_filter === "string") state.status_filter = view.status_filter;
      if (isPlainObject(view.sort) && typeof view.sort.key === "string") {
        state.sort = {
          key: view.sort.key,
          direction: view.sort.direction === "desc" ? "desc" : "asc",
        };
      }
      if (Number.isInteger(view.page) && view.page >= 1) state.page = view.page;
    } else if (block.type === "chart") {
      if (Array.isArray(view.active_series)) state.active_series = [...view.active_series];
      if (view.range !== undefined) state.range = view.range;
      if (view.mode === "line" || view.mode === "area") state.mode = view.mode;
      if (view.inspected_index === null || Number.isInteger(view.inspected_index)) {
        state.inspected_index = view.inspected_index;
      }
    } else if (block.type === "comparison") {
      if (typeof view.show_disagreements_only === "boolean") {
        state.show_disagreements_only = view.show_disagreements_only;
      }
    } else if (block.type === "master_detail") {
      if (view.active_pane === "master" || view.active_pane === "detail") {
        state.active_pane = view.active_pane;
      }
    }
    this._bump("view.set");
    return { ok: true, view: safeCloneJson(state) };
  }

  // -------------------------------------------------------------------------
  // Cross-Block Linked Selection & Filter Bus (with Runtime Cycle Guard)
  // -------------------------------------------------------------------------

  getBindingsForBlock(blockId) {
    return (this.document?.links ?? []).filter(
      l => l.source_block === blockId || l.target_block === blockId,
    );
  }

  getActiveLinksForBlock(blockId) {
    const out = [];
    for (const entry of this.activeLinks.values()) {
      if (entry.target_block === blockId) out.push({ ...entry });
    }
    return out;
  }

  getFilteredRows(blockId) {
    const rows = this.getBlockDataset(blockId);
    const state = this.getBlockState(blockId);
    const filters = state?.active_filters;
    if (!filters || Object.keys(filters).length === 0) return rows;

    return rows.filter(row => {
      for (const mapped of Object.values(filters)) {
        for (const [targetKey, expectedVal] of Object.entries(mapped)) {
          if (expectedVal === undefined || expectedVal === null) continue;
          const actual = row?.[targetKey];
          if (Array.isArray(expectedVal)) {
            if (!expectedVal.includes(actual)) return false;
          } else if (actual !== expectedVal) {
            return false;
          }
        }
      }
      return true;
    });
  }

  emitBlockEvent(sourceBlockId, event, record = {}, options = {}) {
    if (!this.document || !this.blockIndex.has(sourceBlockId)) {
      return { ok: false, propagated: [] };
    }
    if (!ALLOWLISTED_LINK_EVENTS.includes(event)) {
      return { ok: false, propagated: [] };
    }

    const token = options._token ?? ++this._propagationToken;
    const visited = options._visited ?? new Set([sourceBlockId]);
    const propagated = [];

    // Sync any master_detail block bound via master_block_id
    if (event === "select_row" || event === "select_node") {
      const selectedId =
        record?.id ?? (Array.isArray(record?.ids) ? record.ids[0] ?? null : null);
      for (const [mdId, block] of this.blockIndex) {
        if (
          block.type === "master_detail" &&
          (block.master_block_id === sourceBlockId || block.master?.id === sourceBlockId)
        ) {
          const mdState = this.blockState.get(mdId);
          if (mdState) {
            mdState.selected_id = selectedId;
            mdState.active_pane = selectedId != null ? "detail" : "master";
          }
        }
      }
    }

    const matchingLinks = (this.document.links ?? []).filter(
      l => l.source_block === sourceBlockId && l.event === event,
    );

    for (const link of matchingLinks) {
      if (visited.has(link.target_block)) {
        // Cycle guard: never re-enter a block already visited in this propagation wave.
        continue;
      }
      visited.add(link.target_block);

      const mapped = {};
      let primaryValue = null;
      for (const [srcKey, tgtKey] of Object.entries(link.field_map ?? { id: "id" })) {
        const val = record?.[srcKey];
        if (val !== undefined) {
          mapped[tgtKey] = val;
          if (primaryValue === null) primaryValue = val;
        }
      }

      const activeEntry = {
        link_id: link.id,
        source_block: link.source_block,
        target_block: link.target_block,
        event: link.event,
        action: link.action,
        value: primaryValue,
        mapped,
        token,
      };
      this.activeLinks.set(link.id, activeEntry);

      const targetBlock = this.getBlock(link.target_block);
      const targetState = this.getBlockState(link.target_block);
      if (targetBlock && targetState) {
        this._applyLinkAction(targetBlock, targetState, link, mapped, primaryValue);
      }

      propagated.push(activeEntry);

      // Cascade downstream if target action is "select"
      if (link.action === "select" && targetBlock) {
        const nextEvent =
          targetBlock.type === "flow"
            ? "select_node"
            : targetBlock.type === "chart"
              ? "inspect_point"
              : "select_row";
        const cascade = this.emitBlockEvent(link.target_block, nextEvent, mapped, {
          _token: token,
          _visited: visited,
          _silent: true,
        });
        propagated.push(...cascade.propagated);
      }
    }

    if (!options._silent) {
      this._bump("link.propagate");
    }
    return { ok: true, token, propagated };
  }

  _applyLinkAction(targetBlock, targetState, link, mapped, primaryValue) {
    const idList = primaryValue == null ? [] : Array.isArray(primaryValue) ? primaryValue : [primaryValue];

    if (link.action === "filter") {
      if (!targetState.active_filters) targetState.active_filters = {};
      targetState.active_filters[link.id] = { ...mapped };
      if (targetBlock.type === "table") targetState.page = 1;
    } else if (link.action === "highlight") {
      if (targetBlock.type === "flow") {
        targetState.highlighted_path = idList;
      } else {
        targetState.highlighted_ids = idList;
      }
    } else if (link.action === "select") {
      if (targetBlock.type === "table") targetState.selected_row_ids = idList;
      else if (targetBlock.type === "tree_grid") targetState.selected_ids = idList;
      else if (targetBlock.type === "flow") targetState.selected_node_ids = idList;
      else if (targetBlock.type === "comparison") targetState.selected_option_id = idList[0] ?? null;
      else if (targetBlock.type === "master_detail") {
        targetState.selected_id = idList[0] ?? null;
        targetState.active_pane = idList[0] != null ? "detail" : "master";
      }
    } else if (link.action === "inspect") {
      if (targetBlock.type === "chart") {
        const idx = typeof mapped.index === "number" ? mapped.index : Number.isInteger(primaryValue) ? primaryValue : null;
        targetState.inspected_index = idx;
      } else if (targetBlock.type === "master_detail") {
        targetState.selected_id = idList[0] ?? null;
        targetState.active_pane = idList[0] != null ? "detail" : "master";
      }
    }
  }

  clearLinks(linkId = null) {
    const targetsToClear = [];
    if (linkId != null) {
      const entry = this.activeLinks.get(linkId);
      if (!entry) return { ok: true, cleared: [] };
      targetsToClear.push(entry);
      this.activeLinks.delete(linkId);
    } else {
      for (const entry of this.activeLinks.values()) targetsToClear.push(entry);
      this.activeLinks.clear();
    }

    for (const entry of targetsToClear) {
      const targetBlock = this.getBlock(entry.target_block);
      const targetState = this.getBlockState(entry.target_block);
      if (!targetBlock || !targetState) continue;
      if (entry.action === "filter" && targetState.active_filters) {
        delete targetState.active_filters[entry.link_id];
      } else if (entry.action === "highlight") {
        if (targetBlock.type === "flow") {
          targetState.highlighted_path = Array.isArray(targetBlock.highlight_path)
            ? [...targetBlock.highlight_path]
            : [];
        } else {
          targetState.highlighted_ids = [];
        }
      }
    }

    this._bump("link.clear");
    return { ok: true, cleared: targetsToClear.map(e => e.link_id) };
  }

  selectBlockItems(blockId, ids = []) {
    const block = this.getBlock(blockId);
    const state = this.getBlockState(blockId);
    if (!block || !state) {
      return { ok: false, code: "NOT_FOUND", message: `Block "${blockId}" not found.` };
    }
    const list = Array.isArray(ids) ? ids : [ids];
    let event = "select_row";
    let record = { id: list[0] ?? null, ids: list };

    if (block.type === "table") {
      state.selected_row_ids = [...list];
      const match = this.getBlockDataset(blockId).find(r => r.id === list[0]);
      if (match) record = { ...match, ids: list };
      event = "select_row";
    } else if (block.type === "tree_grid") {
      state.selected_ids = [...list];
      const node = findTreeNode(this.getBlockDataset(blockId), list[0]);
      if (node) record = { id: node.id, ...node.cells, ids: list };
      event = "select_row";
    } else if (block.type === "flow") {
      state.selected_node_ids = [...list];
      const node = (block.nodes ?? []).find(n => n.id === list[0]);
      if (node) record = { ...node, ids: list };
      event = "select_node";
    } else if (block.type === "tabs") {
      return this.setActiveTab(blockId, list[0]);
    } else if (block.type === "comparison") {
      state.selected_option_id = list[0] ?? null;
      event = "select_row";
    } else if (block.type === "master_detail") {
      return this.selectMasterDetail(blockId, list[0] ?? null);
    } else if (block.type === "chart") {
      const idx = typeof list[0] === "number" ? list[0] : null;
      state.inspected_index = idx;
      const pts = this.getBlockDataset(blockId);
      if (idx != null && pts[idx]) record = { ...pts[idx], index: idx };
      event = "inspect_point";
    }

    const linkResult = this.emitBlockEvent(blockId, event, record, { _silent: true });
    this._bump("block.select");
    return { ok: true, selected: list, propagated: linkResult.propagated };
  }

  patchBlock(blockId, patch) {
    const block = this.getBlock(blockId);
    if (!block) {
      return { ok: false, code: "NOT_FOUND", message: `Block "${blockId}" not found.` };
    }
    if (!isPlainObject(patch)) {
      return { ok: false, code: "INVALID_ARGUMENT", message: "patch must be a plain object." };
    }
    const secErrors = [];
    scanSecurity(patch, "#/patch", secErrors, blockId);
    if (secErrors.length > 0) {
      return { ok: false, code: secErrors[0].code, message: secErrors[0].message };
    }

    const allowedPatchKeys = new Set([
      "title",
      "subtitle",
      "state",
      "rows",
      "data",
      "items",
      "nodes",
      "edges",
      "content",
    ]);
    for (const key of Object.keys(patch)) {
      if (!allowedPatchKeys.has(key)) {
        return {
          ok: false,
          code: "INVALID_ARGUMENT",
          message: `Patch field "${key}" is not allowed in block.patch.`,
        };
      }
    }

    if (patch.state !== undefined) {
      const stateErrors = [];
      const validated = validateAsyncState(patch.state, "#/patch/state", stateErrors, blockId);
      if (stateErrors.length > 0) {
        return { ok: false, code: "INVALID_ARGUMENT", message: stateErrors[0].message };
      }
      block.state = validated;
      this.blockAsyncOverrides.delete(blockId);
    }
    if (patch.title !== undefined) {
      if (typeof patch.title !== "string" || patch.title.length > LIMITS.MAX_TITLE_CHARS) {
        return { ok: false, code: "INVALID_ARGUMENT", message: "Invalid patch.title." };
      }
      block.title = patch.title;
    }
    if (patch.subtitle !== undefined) {
      if (typeof patch.subtitle !== "string" || patch.subtitle.length > LIMITS.MAX_SUBTITLE_CHARS) {
        return { ok: false, code: "INVALID_ARGUMENT", message: "Invalid patch.subtitle." };
      }
      block.subtitle = patch.subtitle;
    }
    if (patch.content !== undefined && block.type === "markdown") {
      if (typeof patch.content !== "string" || hasUnsafeMarkdown(patch.content)) {
        return { ok: false, code: "UNSAFE_SCRIPT", message: "Unsafe or invalid markdown content." };
      }
      block.content = patch.content;
    }
    if (patch.rows !== undefined && block.type === "table") {
      if (!Array.isArray(patch.rows) || patch.rows.length > LIMITS.MAX_TABLE_ROWS) {
        return { ok: false, code: "INVALID_ARGUMENT", message: "Invalid table rows patch." };
      }
      block.rows = safeCloneJson(patch.rows);
    }
    if (patch.data !== undefined && block.type === "chart") {
      const maxLen = block.kind === "plot" ? LIMITS.MAX_PLOT_RECORDS : LIMITS.MAX_TIMESERIES_SAMPLES;
      if (!Array.isArray(patch.data) || patch.data.length > maxLen) {
        return { ok: false, code: "SIZE_LIMIT_EXCEEDED", message: "Invalid chart data patch." };
      }
      block.data = safeCloneJson(patch.data);
    }
    if (patch.items !== undefined && (block.type === "metrics" || block.type === "checklist")) {
      if (!Array.isArray(patch.items)) {
        return { ok: false, code: "INVALID_ARGUMENT", message: "Invalid items patch." };
      }
      block.items = safeCloneJson(patch.items);
      if (block.type === "checklist") {
        const st = this.blockState.get(blockId);
        if (st) {
          st.checked_ids = block.items.filter(it => it.checked).map(it => it.id);
          st.total = block.items.length;
        }
      }
    }
    if (patch.nodes !== undefined && (block.type === "flow" || block.type === "tree_grid")) {
      if (!Array.isArray(patch.nodes)) {
        return { ok: false, code: "INVALID_ARGUMENT", message: "Invalid nodes patch." };
      }
      block.nodes = safeCloneJson(patch.nodes);
    }
    if (patch.edges !== undefined && block.type === "flow") {
      if (!Array.isArray(patch.edges)) {
        return { ok: false, code: "INVALID_ARGUMENT", message: "Invalid edges patch." };
      }
      block.edges = safeCloneJson(patch.edges);
    }

    this._bump("block.patch");
    return { ok: true, block_id: blockId };
  }

  // -------------------------------------------------------------------------
  // Native Widget API Action Dispatcher (docs/SCHEMA.md Section 7)
  // -------------------------------------------------------------------------

  read() {
    return {
      target: `artifact.${this.id}`,
      revision: this.revision,
      state: this.snapshot(),
      context: { ...this.context },
    };
  }

  getReceipt(requestId) {
    const entry = this.receipts.get(requestId);
    return entry ? safeCloneJson(entry.reply) : null;
  }

  getReceipts() {
    return [...this.receipts.values()].map(entry => ({
      id: entry.id,
      reply: safeCloneJson(entry.reply),
    }));
  }

  _storeReceipt(requestId, fingerprint, reply) {
    if (!requestId) return;
    if (this.receipts.size >= LIMITS.MAX_RECEIPTS && !this.receipts.has(requestId)) {
      const oldestKey = this.receipts.keys().next().value;
      if (oldestKey !== undefined) this.receipts.delete(oldestKey);
    }
    this.receipts.set(requestId, { id: requestId, fingerprint, reply: safeCloneJson(reply) });
  }

  dispatchAction(request, now = Date.now()) {
    if (!isPlainObject(request) || typeof request.action !== "string") {
      return {
        ok: false,
        error: { code: "INVALID_ARGUMENT", message: "Request must be an object with string action." },
      };
    }

    const reqId = typeof request.id === "string" && request.id.trim() ? request.id : null;
    const fingerprint = JSON.stringify(
      plainState({
        action: request.action,
        args: request.args ?? {},
        if_revision: request.if_revision ?? null,
        context: request.context ?? null,
      }),
    );

    if (reqId && this.receipts.has(reqId)) {
      const existing = this.receipts.get(reqId);
      if (existing.fingerprint === fingerprint) {
        return { ...safeCloneJson(existing.reply), cached: true };
      }
      return {
        ok: false,
        error: {
          code: "ID_REUSED",
          message: `Request id "${reqId}" was already used with a different payload.`,
        },
      };
    }

    const fail = (code, message, extra = {}) => {
      const reply = {
        ok: false,
        target: `artifact.${this.id}`,
        revision: this.revision,
        error: { code, message, ...extra },
      };
      this._storeReceipt(reqId, fingerprint, reply);
      return reply;
    };

    if (
      request.sent_at !== undefined &&
      (!Number.isFinite(request.sent_at) || Math.abs(now - request.sent_at) > LIMITS.EXPIRY_WINDOW_MS)
    ) {
      return fail("EXPIRED", "Request timestamp is outside the 30s validity window.");
    }

    if (
      request.context?.space !== undefined &&
      this.context?.space !== undefined &&
      request.context.space !== this.context.space
    ) {
      return fail("CONTEXT_CHANGED", `Active space "${this.context.space}" does not match request space.`);
    }

    if (this.busy()) {
      return fail("BUSY", `Artifact is busy: ${this.busyReason}.`);
    }

    if (request.if_revision === undefined || request.if_revision === null) {
      return fail("REVISION_REQUIRED", "Mutation requires if_revision from a fresh read.");
    }
    if (request.if_revision !== this.revision) {
      return fail(
        "CONFLICT",
        `Revision conflict: expected ${request.if_revision}, current is ${this.revision}.`,
        { current_revision: this.revision },
      );
    }

    const args = request.args ?? {};
    const argSecErrors = [];
    scanSecurity(args, "#/args", argSecErrors);
    if (argSecErrors.length > 0) {
      return fail(argSecErrors[0].code, argSecErrors[0].message);
    }

    let actionResult;
    switch (request.action) {
      case "document.set": {
        const res = this.loadDocument(args.document, { id: this.id });
        if (!res.ok) {
          return fail("INVALID_ARGUMENT", res.errors[0]?.message ?? "Invalid artifact document.", {
            errors: res.errors,
          });
        }
        actionResult = { loaded: true, warnings: res.warnings };
        break;
      }

      case "block.patch": {
        const res = this.patchBlock(args.block_id, args.patch);
        if (!res.ok) return fail(res.code, res.message);
        actionResult = res;
        break;
      }

      case "block.select": {
        const res = this.selectBlockItems(args.block_id, args.ids ?? []);
        if (!res.ok) return fail(res.code, res.message);
        actionResult = res;
        break;
      }

      case "link.clear": {
        actionResult = this.clearLinks(args.link_id ?? null);
        break;
      }

      case "checklist.toggle": {
        const res = this.toggleChecklistItem(args.block_id, args.item_id, args.checked);
        if (!res.ok) return fail(res.code, res.message);
        actionResult = res;
        break;
      }

      case "form.set": {
        const res = this.setFormValues(args.block_id, args.values);
        if (!res.ok) return fail(res.code, res.message);
        actionResult = res;
        break;
      }

      case "form.submit": {
        const res = this.submitForm(args.block_id, now);
        if (!res.ok) {
          return fail(res.code, res.message, res.field_errors ? { field_errors: res.field_errors } : {});
        }
        actionResult = res;
        break;
      }

      case "view.set": {
        const res = this.setViewState(args.block_id, args.view);
        if (!res.ok) return fail(res.code, res.message);
        actionResult = res;
        break;
      }

      default:
        return fail("INVALID_ACTION", `Unknown artifact action "${request.action}".`);
    }

    const reply = {
      ok: true,
      target: `artifact.${this.id}`,
      revision: this.revision,
      state: this.snapshot(),
      result: actionResult,
    };
    this._storeReceipt(reqId, fingerprint, reply);
    return reply;
  }

  // -------------------------------------------------------------------------
  // Opt-in `scopeUI` / `workbench.ui.*` Snapshot
  // -------------------------------------------------------------------------

  snapshot() {
    const blocksSummary = {};
    for (const [blockId, block] of this.blockIndex) {
      const st = this.blockState.get(blockId) ?? {};
      const asyncState = this.getBlockAsyncState(blockId);
      const summary = {
        type: block.type,
        status: asyncState.status,
      };
      if (block.kind === "unknown_block_fallback") {
        summary.kind = "unknown_block_fallback";
      } else if (block.type === "table") {
        summary.selected_row_ids = st.selected_row_ids ?? [];
        summary.filtered_count = this.getFilteredRows(blockId).length;
        summary.query = st.query ?? "";
        summary.status_filter = st.status_filter ?? "all";
        summary.page = st.page ?? 1;
      } else if (block.type === "tree_grid") {
        summary.selected_ids = st.selected_ids ?? [];
        summary.expanded_ids = st.expanded_ids ?? [];
      } else if (block.type === "chart") {
        summary.kind = block.kind;
        summary.inspected_index = st.inspected_index ?? null;
        summary.active_series = st.active_series ?? [];
      } else if (block.type === "comparison") {
        summary.selected_option_id = st.selected_option_id ?? null;
      } else if (block.type === "flow") {
        summary.selected_node_ids = st.selected_node_ids ?? [];
        summary.highlighted_path = st.highlighted_path ?? [];
      } else if (block.type === "checklist") {
        summary.checked_ids = st.checked_ids ?? [];
        summary.total = st.total ?? 0;
      } else if (block.type === "form") {
        summary.mode = st.mode ?? "draft";
        summary.dirty = Boolean(st.dirty);
        summary.error_count = Object.keys(st.errors ?? {}).length;
        summary.submitted_at = st.submitted_at ?? null;
      } else if (block.type === "tabs") {
        summary.active_tab = st.active_tab ?? null;
      } else if (block.type === "master_detail") {
        summary.selected_id = st.selected_id ?? null;
        summary.active_pane = st.active_pane ?? "master";
      }
      blocksSummary[blockId] = summary;
    }

    return plainState({
      mounted: this.mounted,
      id: this.id,
      schema_version: ARTIFACT_SCHEMA_VERSION,
      title: this.document?.title ?? "",
      kind: this.document?.kind ?? "report",
      revision: this.revision,
      valid: this.validation.ok,
      active_links: [...this.activeLinks.values()].map(l => ({
        link_id: l.link_id,
        source_block: l.source_block,
        target_block: l.target_block,
        action: l.action,
        value: l.value,
      })),
      blocks: blocksSummary,
    });
  }

  close() {
    this.mounted = false;
    this._listeners.clear();
  }
}
