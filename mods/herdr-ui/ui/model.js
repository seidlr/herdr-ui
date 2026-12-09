// Pure JS data/geometry helpers for DataTable, TimeSeries, Sparklines, and CommandPalette.
import { sparklineMetric } from "./sparkline-model.js";

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function resolveColumnScalar(row, column, key) {
  const raw = row?.[key];
  if (column?.type === "sparkline") return sparklineMetric(raw, column.sparkline);
  return raw;
}

/**
 * Check whether a single row satisfies a per-column filter specification.
 * Supports:
 * - string (case-insensitive substring, or exact match when `column.filterType === "enum"`)
 * - array of allowed values (enum/multi-select)
 * - numeric range object `{ min?, max? }`
 * - operator object `{ op: "eq" | "contains" | "in" | "range" | "gt" | "gte" | "lt" | "lte", value?, min?, max? }`
 * - custom predicate `(value, row, column) => boolean`
 */
export function matchesColumnFilter(row, column, filterSpec, colKey = column?.key) {
  if (filterSpec === undefined || filterSpec === null || filterSpec === "" || filterSpec === "all") {
    return true;
  }
  const key = colKey ?? column?.key;
  const raw = resolveColumnScalar(row, column, key);

  if (typeof filterSpec === "function") {
    return Boolean(filterSpec(raw, row, column));
  }

  if (Array.isArray(filterSpec)) {
    if (filterSpec.length === 0) return true;
    const allowed = new Set(filterSpec.map(v => String(v).toLowerCase()));
    return raw != null && allowed.has(String(raw).toLowerCase());
  }

  if (typeof filterSpec === "object") {
    const op = filterSpec.op;
    if (op === "eq") {
      if (filterSpec.value === undefined || filterSpec.value === null || filterSpec.value === "") return true;
      return raw != null && String(raw).toLowerCase() === String(filterSpec.value).toLowerCase();
    }
    if (op === "contains") {
      const needle = String(filterSpec.value ?? "").trim().toLowerCase();
      if (!needle) return true;
      return raw != null && String(raw).toLowerCase().includes(needle);
    }
    if (op === "in" && Array.isArray(filterSpec.value)) {
      return matchesColumnFilter(row, column, filterSpec.value, key);
    }
    if (op === "gt" || op === "gte" || op === "lt" || op === "lte") {
      const num = Number(raw);
      const target = Number(filterSpec.value);
      if (!Number.isFinite(target)) return true;
      if (!Number.isFinite(num)) return false;
      if (op === "gt") return num > target;
      if (op === "gte") return num >= target;
      if (op === "lt") return num < target;
      return num <= target;
    }
    // Numeric range `{ min?, max? }`
    const hasMin = filterSpec.min !== undefined && filterSpec.min !== null && filterSpec.min !== "";
    const hasMax = filterSpec.max !== undefined && filterSpec.max !== null && filterSpec.max !== "";
    if (hasMin || hasMax) {
      const num = Number(raw);
      if (!Number.isFinite(num)) return false;
      if (hasMin && num < Number(filterSpec.min)) return false;
      if (hasMax && num > Number(filterSpec.max)) return false;
      return true;
    }
    return true;
  }

  if (typeof filterSpec === "number") {
    return Number(raw) === filterSpec;
  }

  const needle = String(filterSpec).trim().toLowerCase();
  if (!needle) return true;
  if (raw == null) return false;
  if (column?.filterType === "enum") {
    return String(raw).toLowerCase() === needle;
  }
  return String(raw).toLowerCase().includes(needle);
}

export function filterSort(
  rows,
  columns,
  query = "",
  status = "all",
  sort = { key: "name", direction: "asc" },
  statusKey = "status",
  columnFilters = null,
) {
  const list = Array.isArray(rows) ? rows : [];
  const cols = Array.isArray(columns) ? columns : [];
  const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const sortKey = sort?.key;
  const sortDirection = sort?.direction ?? "asc";
  const column = cols.find(item => item.key === sortKey);
  const colMap = new Map(cols.map(item => [item.key, item]));
  const activeColFilters =
    columnFilters && typeof columnFilters === "object"
      ? Object.entries(columnFilters).filter(
          ([, spec]) =>
            spec !== undefined &&
            spec !== null &&
            spec !== "" &&
            spec !== "all" &&
            !(Array.isArray(spec) && spec.length === 0),
        )
      : [];

  return list
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      if (status != null && status !== "all" && row?.[statusKey] !== status) return false;
      for (const [colKey, spec] of activeColFilters) {
        if (!matchesColumnFilter(row, colMap.get(colKey), spec, colKey)) return false;
      }
      if (!terms.length) return true;
      const text = cols.map(item => row?.[item.key] ?? "").join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    })
    .sort((a, b) => {
      if (!sortKey) return a.index - b.index;
      const scalar = row => column?.type === "sparkline" ? sparklineMetric(row[sortKey], column.sparkline) : row[sortKey];
      const left = scalar(a.row), right = scalar(b.row);
      if (left == null && right != null) return 1;
      if (right == null && left != null) return -1;
      let value = 0;
      if (left != null && right != null) {
        value = column?.type === "number" || column?.type === "duration" || column?.type === "sparkline"
          ? Number(left) - Number(right)
          : String(left).toLowerCase().localeCompare(String(right).toLowerCase());
      }
      return (sortDirection === "desc" ? -value : value) || a.index - b.index;
    })
    .map(item => item.row);
}

/**
 * Compute per-column aggregates (`sum`, `avg`, `min`, `max`, `count`, or custom function)
 * for a set of table rows.
 */
export function computeAggregates(rows, columns = [], spec = null) {
  const list = Array.isArray(rows) ? rows : [];
  const cols = Array.isArray(columns) ? columns : [];
  const colMap = new Map(cols.map(col => [col.key, col]));
  const rules = new Map();

  for (const col of cols) {
    if (col?.aggregate != null) rules.set(col.key, col.aggregate);
  }
  if (spec && typeof spec === "object") {
    for (const [key, rule] of Object.entries(spec)) {
      if (rule != null) rules.set(key, rule);
    }
  }

  const result = {};
  for (const [key, rule] of rules) {
    const col = colMap.get(key);
    const rawValues = list.map(row => resolveColumnScalar(row, col, key));
    if (typeof rule === "function") {
      result[key] = rule(rawValues, list, col);
      continue;
    }
    const op = String(rule).toLowerCase();
    if (op === "count") {
      result[key] = rawValues.filter(v => v !== null && v !== undefined && v !== "").length;
      continue;
    }
    const nums = rawValues
      .filter(v => v !== null && v !== undefined && v !== "" && typeof v !== "boolean")
      .map(Number)
      .filter(Number.isFinite);
    if (nums.length === 0) {
      result[key] = null;
      continue;
    }
    if (op === "sum") {
      result[key] = nums.reduce((acc, n) => acc + n, 0);
    } else if (op === "avg" || op === "mean") {
      result[key] = nums.reduce((acc, n) => acc + n, 0) / nums.length;
    } else if (op === "min") {
      result[key] = Math.min(...nums);
    } else if (op === "max") {
      result[key] = Math.max(...nums);
    } else {
      result[key] = null;
    }
  }
  return result;
}

/**
 * Group table rows by a column key or custom extractor function, attaching per-group
 * row counts, collapsed flags, and column aggregates.
 */
export function groupRows(
  rows,
  groupBy,
  { columns = [], collapsedGroups = null, aggregates = null } = {},
) {
  const list = Array.isArray(rows) ? rows : [];
  if (!groupBy) return [];
  const groups = new Map();
  for (const row of list) {
    const raw = typeof groupBy === "function" ? groupBy(row) : row?.[groupBy];
    const key = raw === null || raw === undefined || raw === "" ? "(Ungrouped)" : String(raw);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const result = [];
  for (const [key, groupItems] of groups) {
    const collapsed =
      collapsedGroups instanceof Set
        ? collapsedGroups.has(key)
        : Boolean(collapsedGroups && collapsedGroups[key]);
    result.push({
      key,
      label: key,
      rows: groupItems,
      count: groupItems.length,
      collapsed,
      aggregates: computeAggregates(groupItems, columns, aggregates),
    });
  }
  return result;
}

/** Strict RFC-4180 CSV cell escaping. */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return "";
  const str = typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Export table rows as RFC-4180 CSV or pretty-printed JSON.
 */
export function exportTableData(rows, columns = [], format = "csv", options = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const fmt = String(format ?? "csv").trim().toLowerCase();
  const cols =
    Array.isArray(columns) && columns.length > 0
      ? columns
      : list.length > 0
        ? Object.keys(list[0]).map(key => ({ key, label: key }))
        : [];

  if (fmt === "csv") {
    const lineEnding = options.lineEnding ?? "\r\n";
    const includeHeader = options.includeHeader !== false;
    const lines = [];
    if (includeHeader) {
      lines.push(cols.map(col => escapeCsvCell(col.label ?? col.key)).join(","));
    }
    for (const row of list) {
      lines.push(
        cols
          .map(col => {
            const val =
              typeof options.formatValue === "function"
                ? options.formatValue(row?.[col.key], row, col)
                : row?.[col.key];
            return escapeCsvCell(val);
          })
          .join(","),
      );
    }
    return lines.join(lineEnding);
  }

  if (fmt === "json") {
    const indent = options.indent !== undefined ? options.indent : 2;
    const records = list.map(row => {
      if (options.includeAllFields || cols.length === 0) return { ...row };
      const record = {};
      if (row && Object.hasOwn(row, "id") && !cols.some(c => c.key === "id")) {
        record.id = row.id;
      }
      for (const col of cols) {
        record[col.key] = row?.[col.key] ?? null;
      }
      return record;
    });
    return JSON.stringify(records, null, indent);
  }

  throw new Error(`Unsupported export format '${format}'; expected 'csv' or 'json'`);
}

export function paginate(rows, requested, size) {
  const list = Array.isArray(rows) ? rows : [];
  const pageSize = Math.max(1, Math.floor(Number(size) || 1));
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const page = clamp(Number.isFinite(requested) ? Math.floor(requested) : 1, 1, pages);
  return { page, pages, rows: list.slice((page - 1) * pageSize, page * pageSize) };
}

export function columnWidth(column, value) {
  return clamp(Math.round(value), column?.min ?? 80, column?.max ?? 360);
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "—";
  const rounded = Math.max(0, Math.round(seconds));
  return rounded >= 60 ? `${Math.floor(rounded / 60)}m ${rounded % 60}s` : `${rounded}s`;
}

export function timeWindow(data, minutes, zoom = null) {
  const valid = (Array.isArray(data) ? data : [])
    .filter(point => Number.isFinite(point?.time))
    .slice()
    .sort((a, b) => a.time - b.time);
  if (!valid.length) return [];
  const end = valid[valid.length - 1].time;
  const start = Number.isFinite(minutes) ? end - minutes * 60000 : -Infinity;
  return valid.filter(point => point.time >= start && (!zoom || (point.time >= zoom[0] && point.time <= zoom[1])));
}

export function nearestIndex(length, fraction) {
  return length ? Math.round(clamp(fraction, 0, 1) * (length - 1)) : -1;
}

export function nearestPoint(data, fraction) {
  if (!data?.length) return -1;
  const target = data[0].time + clamp(fraction, 0, 1) * (data[data.length - 1].time - data[0].time);
  let low = 0, high = data.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (data[middle].time < target) low = middle + 1;
    else high = middle;
  }
  return low > 0 && target - data[low - 1].time <= data[low].time - target ? low - 1 : low;
}

export function seriesSegments(data, key, domain = [0, 100]) {
  if (!data?.length) return [];
  const start = data[0].time, span = data[data.length - 1].time - start || 1;
  const range = domain[1] - domain[0];
  if (!(range > 0)) return [];
  const segments = [];
  let current = [];
  for (const point of data) {
    if (!Number.isFinite(point[key])) {
      if (current.length) segments.push(current);
      current = [];
      continue;
    }
    current.push({
      x: (point.time - start) / span * 100,
      y: (1 - clamp((point[key] - domain[0]) / range, 0, 1)) * 100,
      value: point[key],
    });
  }
  if (current.length) segments.push(current);
  return segments;
}

export function computeDomain(data = [], series = [], fallback = [0, 100]) {
  const keys = (Array.isArray(series) ? series : [])
    .map(item => (typeof item === "string" ? item : item?.id))
    .filter(Boolean);
  let min = Infinity, max = -Infinity;
  for (const point of Array.isArray(data) ? data : []) {
    for (const key of keys) {
      const value = point?.[key];
      if (Number.isFinite(value)) {
        if (value < min) min = value;
        if (value > max) max = value;
      }
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return fallback;
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    return [min - pad, max + pad];
  }
  const pad = (max - min) * 0.08;
  const low = min >= 0 ? Math.max(0, min - pad) : min - pad;
  return [low, max + pad];
}

export function brushWindow(data, start, end) {
  if (!Array.isArray(data) || !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < 0 || start >= data.length || end >= data.length || Math.abs(start - end) < 2) {
    return null;
  }
  return [data[Math.min(start, end)].time, data[Math.max(start, end)].time];
}

export const formatTime = value => new Date(value).toISOString().slice(11, 16);

export function sparklineGeometry(values, domain = null) {
  const list = Array.isArray(values) ? values : [];
  const known = list.filter(Number.isFinite);
  if (!known.length) return { segments: [], last: null, delta: null };
  let min = Math.min(...known), max = Math.max(...known);
  if (domain?.length === 2 && Number.isFinite(domain[0]) && domain[1] > domain[0]) {
    [min, max] = domain;
  } else {
    const padding = max > min ? (max - min) * 0.12 : Math.max(1, Math.abs(min) * 0.05);
    min -= padding;
    max += padding;
  }
  const segments = seriesSegments(list.map((value, index) => ({ time: index, value })), "value", [min, max]);
  if (list.length === 1) segments[0][0].x = 50;
  return { segments, last: segments[segments.length - 1].slice(-1)[0], delta: known[known.length - 1] - known[0] };
}

export function matchingCommands(commands, query = "") {
  const list = Array.isArray(commands) ? commands : [];
  const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return list.slice();
  return list.filter(command => {
    const keywords = Array.isArray(command?.keywords) ? command.keywords.join(" ") : (command?.keywords ?? "");
    const haystack = `${command?.label ?? ""} ${command?.group ?? ""} ${keywords} ${command?.description ?? ""}`.toLowerCase();
    return terms.every(term => haystack.includes(term));
  });
}
