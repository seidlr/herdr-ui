// Pure JS data/geometry helpers for DataTable, TimeSeries, Sparklines, and CommandPalette.
import { sparklineMetric } from "./sparkline-model.js";

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function filterSort(rows, columns, query = "", status = "all", sort = { key: "name", direction: "asc" }, statusKey = "status") {
  const list = Array.isArray(rows) ? rows : [];
  const cols = Array.isArray(columns) ? columns : [];
  const terms = String(query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const sortKey = sort?.key;
  const sortDirection = sort?.direction ?? "asc";
  const column = cols.find(item => item.key === sortKey);
  return list
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      if (status != null && status !== "all" && row?.[statusKey] !== status) return false;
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
