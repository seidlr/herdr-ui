// Pure-JS Single Shared Chart Engine for herdr-ui.
// Zero GPUI or Herdr host imports — 100% unit-testable directly in Node.

import { plainState } from "./ui-state-model.js";

export const CHART_TYPES = Object.freeze([
  "bar",
  "heatmap",
  "scatter",
  "histogram",
  "waterfall",
  "treemap",
  "boxplot",
  "line",
  "area",
]);

export const CHART_PALETTE = Object.freeze([
  "ansi4",
  "ansi6",
  "ansi2",
  "ansi3",
  "ansi5",
  "ansi1",
]);

const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const finite = Number.isFinite;
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function cleanNumber(value) {
  if (!finite(value)) return 0;
  const rounded = Number(value.toPrecision(12));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function safeKey(key, fallback) {
  if (typeof key !== "string" || !key.trim() || RESERVED_KEYS.has(key)) {
    return fallback;
  }
  return key;
}

function paletteColor(index, colors = null) {
  if (Array.isArray(colors) && colors.length > 0) {
    const candidate = colors[index % colors.length];
    if (typeof candidate === "string" && candidate.trim()) return candidate;
  }
  return CHART_PALETTE[index % CHART_PALETTE.length];
}

function quantile(sorted, fraction) {
  if (!sorted.length) return null;
  const idx = (sorted.length - 1) * clamp(fraction, 0, 1);
  const low = Math.floor(idx);
  const high = Math.ceil(idx);
  if (low === high) return sorted[low];
  return sorted[low] + (sorted[high] - sorted[low]) * (idx - low);
}

/**
 * Resolve responsive layout parameters for Herdr's 340–900+ logical px panel envelope.
 */
export function resolveResponsiveLayout(width = 600) {
  const logical = finite(width) && width > 0 ? width : 600;
  if (logical < 460) {
    return {
      tier: "compact",
      width: logical,
      maxXTicks: 4,
      maxYTicks: 4,
      compactLegend: true,
      showAxisTitles: false,
      showCellValues: false,
      leftMargin: 38,
      horizontalLeftMargin: 74,
      rightMargin: 8,
      bottomMargin: 24,
      padding: 10,
      fontSize: 9.5,
      maxLabelChars: 8,
      tooltipWidth: Math.min(184, Math.max(140, Math.round(logical - 32))),
    };
  }
  if (logical < 640) {
    return {
      tier: "medium",
      width: logical,
      maxXTicks: 6,
      maxYTicks: 5,
      compactLegend: false,
      showAxisTitles: true,
      showCellValues: true,
      leftMargin: 46,
      horizontalLeftMargin: 94,
      rightMargin: 10,
      bottomMargin: 28,
      padding: 14,
      fontSize: 10,
      maxLabelChars: 12,
      tooltipWidth: 210,
    };
  }
  return {
    tier: "wide",
    width: logical,
    maxXTicks: 10,
    maxYTicks: 6,
    compactLegend: false,
    showAxisTitles: true,
    showCellValues: true,
    leftMargin: 52,
    horizontalLeftMargin: 112,
    rightMargin: 12,
    bottomMargin: 30,
    padding: 16,
    fontSize: 10.5,
    maxLabelChars: 18,
    tooltipWidth: 232,
  };
}

/**
 * Compute evenly spaced human-friendly axis ticks covering [min, max].
 */
export function computeNiceTicks(rawMin, rawMax, targetCount = 5) {
  const count = Math.max(2, Math.min(20, Math.floor(finite(targetCount) ? targetCount : 5)));
  let min = finite(rawMin) ? rawMin : 0;
  let max = finite(rawMax) ? rawMax : 1;
  if (min > max) [min, max] = [max, min];
  if (min === max) {
    const pad = Math.max(1, Math.abs(min) * 0.1);
    min = min === 0 ? 0 : min - pad;
    max = max + pad;
  }

  const span = max - min;
  const roughStep = span / Math.max(1, count - 1);
  const exponent = Math.floor(Math.log10(roughStep));
  const power = 10 ** exponent;
  const fraction = roughStep / power;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  const step = cleanNumber(niceFraction * power);

  const niceMin = cleanNumber(Math.floor(min / step) * step);
  const niceMax = cleanNumber(Math.ceil(max / step) * step);
  const tickTotal = Math.max(2, Math.min(24, Math.round((niceMax - niceMin) / step) + 1));
  const ticks = [];
  for (let i = 0; i < tickTotal; i++) {
    ticks.push(cleanNumber(niceMin + step * i));
  }

  return {
    min: niceMin,
    max: niceMax,
    step,
    ticks,
  };
}

/**
 * Shared linear scale engine mapping domain values into normalized [0..1] coordinates.
 */
export function computeLinearScale(values = [], options = {}) {
  const {
    domain = null,
    includeZero = false,
    nice = true,
    tickCount = 5,
    padding = 0,
    clamp: shouldClamp = false,
  } = options ?? {};

  const known = (Array.isArray(values) ? values : []).filter(finite);
  let min;
  let max;
  let ticks;
  let step;

  const hasExplicit =
    Array.isArray(domain) &&
    domain.length === 2 &&
    finite(domain[0]) &&
    finite(domain[1]) &&
    domain[1] > domain[0];

  if (hasExplicit) {
    [min, max] = domain;
    const count = Math.max(2, Math.min(20, Math.floor(finite(tickCount) ? tickCount : 5)));
    step = (max - min) / (count - 1);
    ticks = Array.from({ length: count }, (_, i) => cleanNumber(min + step * i));
  } else {
    min = known.length ? Math.min(...known) : 0;
    max = known.length ? Math.max(...known) : 1;
    if (includeZero) {
      min = Math.min(0, min);
      max = Math.max(0, max);
    }
    if (min === max) {
      const pad = Math.max(1, Math.abs(min) * 0.1);
      min = includeZero && min === 0 ? 0 : min - pad;
      max = max + pad;
    } else if (padding > 0) {
      const pad = (max - min) * padding;
      min = includeZero && min >= 0 ? Math.max(0, min - pad) : min - pad;
      max = max + pad;
    }

    if (nice) {
      const niceResult = computeNiceTicks(min, max, tickCount);
      min = niceResult.min;
      max = niceResult.max;
      step = niceResult.step;
      ticks = niceResult.ticks;
    } else {
      const count = Math.max(2, Math.min(20, Math.floor(finite(tickCount) ? tickCount : 5)));
      step = (max - min) / (count - 1);
      ticks = Array.from({ length: count }, (_, i) => cleanNumber(min + step * i));
    }
  }

  const span = max - min || 1;
  const scale = value => {
    if (!finite(value)) return 0;
    const normalized = (value - min) / span;
    return shouldClamp ? clamp(normalized, 0, 1) : normalized;
  };
  const invert = normalized => min + (finite(normalized) ? normalized : 0) * span;
  const yPos = value => 1 - scale(value);
  const zero = clamp((0 - min) / span, 0, 1);

  return {
    min,
    max,
    domain: [min, max],
    span,
    step,
    ticks,
    zero,
    zeroY: 1 - zero,
    scale,
    position: scale,
    invert,
    yPos,
  };
}

/**
 * Shared chart value & axis tick formatter.
 */
export function formatChartValue(value, options = {}) {
  if (!finite(value)) return options?.emptyLabel ?? "—";
  if (typeof options?.formatter === "function") return String(options.formatter(value));
  if (typeof options?.formatValue === "function") return String(options.formatValue(value));

  const format = options?.format ?? options?.valueFormat ?? "number";
  const prefix = options?.prefix ?? "";
  const unit = options?.suffix ?? options?.unit ?? "";
  const hasDecimals = Number.isInteger(options?.decimals) && options.decimals >= 0 && options.decimals <= 6;

  if (format === "duration") {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    if (abs < 1 && abs > 0) return `${sign}${Math.round(abs * 1000)}ms`;
    const rounded = Math.round(abs);
    if (rounded >= 3600) {
      const h = Math.floor(rounded / 3600);
      const m = Math.floor((rounded % 3600) / 60);
      return `${sign}${h}h ${m}m`;
    }
    if (rounded >= 60) {
      const m = Math.floor(rounded / 60);
      const s = rounded % 60;
      return `${sign}${m}m ${s}s`;
    }
    return `${sign}${rounded}s`;
  }

  if (format === "bytes") {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let idx = 0;
    let scaled = abs;
    while (scaled >= 1024 && idx < units.length - 1) {
      scaled /= 1024;
      idx++;
    }
    const dec = hasDecimals ? options.decimals : idx === 0 ? 0 : 1;
    return `${sign}${scaled.toFixed(dec)} ${units[idx]}`;
  }

  if (format === "compact") {
    const abs = Math.abs(value);
    const sign = value < 0 ? "-" : "";
    let body;
    if (abs >= 1e9) body = `${+(abs / 1e9).toFixed(hasDecimals ? options.decimals : 1)}B`;
    else if (abs >= 1e6) body = `${+(abs / 1e6).toFixed(hasDecimals ? options.decimals : 1)}M`;
    else if (abs >= 1e3) body = `${+(abs / 1e3).toFixed(hasDecimals ? options.decimals : 1)}k`;
    else if (hasDecimals) body = abs.toFixed(options.decimals);
    else body = String(cleanNumber(Number.isInteger(abs) ? abs : Number(abs.toFixed(2))));
    return `${prefix}${sign}${body}${unit}`;
  }

  if (format === "percent") {
    const dec = hasDecimals ? options.decimals : Number.isInteger(value) ? 0 : 1;
    const suffix = unit || "%";
    return `${prefix}${value.toFixed(dec)}${suffix}`;
  }

  if (format === "currency") {
    const dec = hasDecimals ? options.decimals : 2;
    const sign = value < 0 ? "-" : "";
    const sym = prefix || options?.currency || "$";
    return `${sign}${sym}${Math.abs(value).toFixed(dec)}${unit}`;
  }

  const dec = hasDecimals
    ? options.decimals
    : Number.isInteger(value)
      ? 0
      : Math.abs(value) >= 100
        ? 1
        : 2;
  const formatted = hasDecimals ? value.toFixed(dec) : String(cleanNumber(Number(value.toFixed(dec))));
  return `${prefix}${formatted}${unit}`;
}

/**
 * Normalize chart type aliases (including docs/SCHEMA.md chart_type variants).
 */
export function normalizeChartType(rawType, config = {}) {
  const raw = String(rawType ?? config?.chart_type ?? config?.type ?? "bar")
    .trim()
    .toLowerCase();
  switch (raw) {
    case "bar":
    case "column":
      return { type: "bar", mode: config?.mode ?? "grouped", orientation: config?.orientation ?? "vertical" };
    case "stacked":
    case "stacked_bar":
    case "stackedbar":
      return { type: "bar", mode: "stacked", orientation: config?.orientation ?? "vertical" };
    case "horizontal":
    case "horizontal_bar":
      return { type: "bar", mode: config?.mode ?? "grouped", orientation: "horizontal" };
    case "heatmap":
    case "matrix":
      return { type: "heatmap", mode: config?.mode ?? "default", orientation: "vertical" };
    case "scatter":
    case "bubble":
      return { type: "scatter", mode: config?.mode ?? "default", orientation: "vertical" };
    case "histogram":
    case "hist":
      return { type: "histogram", mode: config?.mode ?? "default", orientation: "vertical" };
    case "waterfall":
    case "bridge":
      return { type: "waterfall", mode: config?.mode ?? "default", orientation: "vertical" };
    case "treemap":
      return { type: "treemap", mode: config?.mode ?? "squarified", orientation: "vertical" };
    case "boxplot":
    case "box_plot":
    case "box-plot":
    case "whisker":
      return { type: "boxplot", mode: config?.mode ?? "default", orientation: config?.orientation ?? "vertical" };
    case "line":
      return { type: "line", mode: config?.mode ?? "default", orientation: "vertical" };
    case "area":
      return { type: "area", mode: config?.mode ?? "default", orientation: "vertical" };
    case "time_series":
    case "timeseries":
      return {
        type: (config?.default_mode ?? config?.defaultMode) === "line" ? "line" : "area",
        mode: config?.mode ?? "default",
        orientation: "vertical",
      };
    default:
      return {
        type: CHART_TYPES.includes(raw) ? raw : "bar",
        mode: config?.mode ?? "grouped",
        orientation: config?.orientation ?? "vertical",
      };
  }
}

function normalizeSeriesList(seriesInput, fallbackIds, colors = null) {
  if (Array.isArray(seriesInput) && seriesInput.length > 0) {
    const seen = new Set();
    const out = [];
    for (let i = 0; i < seriesInput.length; i++) {
      const item = seriesInput[i];
      const rawId = typeof item === "string" ? item : item?.id ?? item?.key;
      const id = safeKey(rawId, `series_${i + 1}`);
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: typeof item === "string" ? item : String(item?.name ?? item?.label ?? id),
        color: (typeof item === "object" ? item?.color : null) ?? paletteColor(out.length, colors),
        type: typeof item === "object" && item?.type ? item.type : null,
        unit: typeof item === "object" ? item?.unit : undefined,
        data: typeof item === "object" && Array.isArray(item?.data) ? item.data : null,
      });
    }
    if (out.length > 0) return out;
  }

  return fallbackIds.map((id, i) => ({
    id,
    name: id === "value" ? "Value" : id,
    color: paletteColor(i, colors),
    type: null,
    unit: undefined,
    data: null,
  }));
}

function normalizeReferenceLines(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(item => item && typeof item === "object" && finite(item.value))
    .slice(0, 12)
    .map((item, i) => ({
      id: item.id ?? `ref-${i}`,
      value: item.value,
      label: item.label != null ? String(item.label) : "",
      color: item.color ?? "ansi3",
    }));
}

function normalizeReferenceBand(raw) {
  if (!raw || typeof raw !== "object" || !finite(raw.from) || !finite(raw.to) || raw.to <= raw.from) {
    return null;
  }
  return {
    from: raw.from,
    to: raw.to,
    label: raw.label != null ? String(raw.label) : "",
    color: raw.color ?? "accent",
  };
}

/**
 * Normalize a chart configuration object (supporting both camelCase and docs/SCHEMA.md snake_case).
 */
export function normalizeChartConfig(input = {}) {
  const cfg = input && typeof input === "object" ? input : {};
  const resolved = normalizeChartType(cfg.chart_type ?? cfg.type ?? cfg.kind, cfg);
  const type = resolved.type;

  const xKey = safeKey(
    cfg.xKey ?? cfg.x_key,
    type === "scatter" || type === "heatmap" ? "x" : "label",
  );
  const yKey = safeKey(cfg.yKey ?? cfg.y_key, "y");
  const valueKey = safeKey(cfg.valueKey ?? cfg.value_key, "value");
  const sizeKey = safeKey(cfg.sizeKey ?? cfg.size_key, "r");
  const groupKey = safeKey(cfg.groupKey ?? cfg.group_key ?? cfg.seriesKey ?? cfg.series_key, "group");

  const data = Array.isArray(cfg.data)
    ? cfg.data
    : Array.isArray(cfg.values)
      ? cfg.values
      : Array.isArray(cfg.items)
        ? cfg.items
        : [];

  return {
    id: typeof cfg.id === "string" && cfg.id.trim() ? cfg.id.trim() : "chart",
    type,
    mode: cfg.mode ?? resolved.mode,
    orientation: cfg.orientation ?? resolved.orientation,
    title: cfg.title != null ? String(cfg.title) : "",
    subtitle: cfg.subtitle != null ? String(cfg.subtitle) : cfg.description != null ? String(cfg.description) : "",
    data,
    matrix: Array.isArray(cfg.matrix) ? cfg.matrix : null,
    xLabels: Array.isArray(cfg.xLabels ?? cfg.x_labels) ? (cfg.xLabels ?? cfg.x_labels).map(String) : null,
    yLabels: Array.isArray(cfg.yLabels ?? cfg.y_labels) ? (cfg.yLabels ?? cfg.y_labels).map(String) : null,
    series: cfg.series ?? null,
    colors: Array.isArray(cfg.colors) ? cfg.colors : null,
    xKey,
    yKey,
    valueKey,
    sizeKey,
    groupKey,
    unit: cfg.unit != null ? String(cfg.unit) : "",
    prefix: cfg.prefix != null ? String(cfg.prefix) : "",
    suffix: cfg.suffix != null ? String(cfg.suffix) : "",
    valueFormat: cfg.valueFormat ?? cfg.value_format ?? cfg.format ?? "number",
    decimals: Number.isInteger(cfg.decimals) ? cfg.decimals : undefined,
    formatter: typeof cfg.formatter === "function" ? cfg.formatter : typeof cfg.formatValue === "function" ? cfg.formatValue : undefined,
    domain: cfg.domain ?? null,
    xDomain: cfg.xDomain ?? cfg.x_domain ?? null,
    binCount: cfg.binCount ?? cfg.bin_count ?? null,
    binMethod: cfg.binMethod ?? cfg.bin_method ?? "fd",
    whiskerMultiplier: finite(cfg.whiskerMultiplier) && cfg.whiskerMultiplier > 0 ? cfg.whiskerMultiplier : 1.5,
    layout: cfg.layout ?? (type === "treemap" ? "squarified" : "auto"),
    height: finite(cfg.height) ? clamp(cfg.height, 140, 720) : 240,
    width: finite(cfg.width) && cfg.width > 0 ? cfg.width : 600,
    referenceLines: normalizeReferenceLines(cfg.referenceLines ?? cfg.reference_lines),
    referenceBand: normalizeReferenceBand(cfg.referenceBand ?? cfg.reference_band),
    showTrend: cfg.showTrend !== false,
    showLegend: cfg.showLegend !== false,
    exportable: cfg.exportable !== false,
    xLabel: cfg.xLabel ?? cfg.x_label ?? "",
    yLabel: cfg.yLabel ?? cfg.y_label ?? "",
    expose: Boolean(cfg.expose),
    scope: cfg.scope ?? null,
    onSelect: typeof cfg.onSelect === "function" ? cfg.onSelect : null,
    onInspect: typeof cfg.onInspect === "function" ? cfg.onInspect : null,
    onSeriesToggle: typeof cfg.onSeriesToggle === "function" ? cfg.onSeriesToggle : null,
  };
}

function buildReferenceOverlays(scale, config, horizontal = false) {
  const referenceLines = (config.referenceLines ?? []).map(ref => {
    const norm = scale.scale(ref.value);
    return {
      ...ref,
      position: horizontal ? norm : 1 - norm,
      inBounds: norm >= 0 && norm <= 1,
      formattedValue: formatChartValue(ref.value, config),
    };
  });

  let referenceBand = null;
  if (config.referenceBand) {
    const a = clamp(scale.scale(config.referenceBand.from), 0, 1);
    const b = clamp(scale.scale(config.referenceBand.to), 0, 1);
    referenceBand = {
      ...config.referenceBand,
      start: horizontal ? Math.min(a, b) : 1 - Math.max(a, b),
      size: Math.abs(b - a),
    };
  }
  return { referenceLines, referenceBand };
}

/**
 * 1. Grouped & Stacked Bar Geometry (vertical or horizontal, signed stacks supported).
 */
export function computeBarGeometry(input = {}, hiddenSeries = new Set()) {
  const cfg = normalizeChartConfig({ ...input, type: input?.type ?? "bar" });
  const layout = resolveResponsiveLayout(cfg.width);
  const rows = Array.isArray(cfg.data) ? cfg.data : [];
  const mode = cfg.mode === "stacked" ? "stacked" : "grouped";
  const orientation = cfg.orientation === "horizontal" ? "horizontal" : "vertical";
  const horizontal = orientation === "horizontal";

  const allSeries = normalizeSeriesList(cfg.series, [cfg.valueKey], cfg.colors);
  const series = allSeries.filter(s => !hiddenSeries.has(s.id));
  const categories = rows.map((row, idx) => String(row?.[cfg.xKey] ?? row?.label ?? row?.name ?? `#${idx + 1}`));

  const scaleValues = [];
  for (const row of rows) {
    if (mode === "stacked") {
      let pos = 0;
      let neg = 0;
      for (const s of series) {
        const val = row?.[s.id];
        if (!finite(val)) continue;
        if (val >= 0) pos += val;
        else neg += val;
      }
      if (series.length) {
        scaleValues.push(pos, neg);
      }
    } else {
      for (const s of series) {
        const val = row?.[s.id];
        if (finite(val)) scaleValues.push(val);
      }
    }
  }
  for (const ref of cfg.referenceLines) scaleValues.push(ref.value);
  if (cfg.referenceBand) scaleValues.push(cfg.referenceBand.from, cfg.referenceBand.to);

  const valueScale = computeLinearScale(scaleValues, {
    domain: cfg.domain,
    includeZero: true,
    tickCount: horizontal ? layout.maxXTicks : layout.maxYTicks,
  });

  const marks = [];
  const n = Math.max(1, rows.length);
  const band = 1 / n;
  const groupPadding = band * 0.14;
  const usableBand = band - groupPadding * 2;
  const barSlot = mode === "stacked" ? usableBand : usableBand / Math.max(1, series.length);
  const barThickness = mode === "stacked" ? barSlot : barSlot * 0.88;

  for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
    const row = rows[rowIdx];
    let posBase = 0;
    let negBase = 0;

    for (let sIdx = 0; sIdx < series.length; sIdx++) {
      const s = series[sIdx];
      const value = row?.[s.id];
      if (!finite(value)) continue;

      let base = 0;
      let top = value;
      if (mode === "stacked") {
        if (value >= 0) {
          base = posBase;
          top = posBase + value;
          posBase = top;
        } else {
          base = negBase;
          top = negBase + value;
          negBase = top;
        }
      }

      const bandOffset =
        rowIdx * band +
        groupPadding +
        (mode === "stacked" ? 0 : sIdx * barSlot + (barSlot - barThickness) / 2);

      let x;
      let y;
      let w;
      let h;
      if (horizontal) {
        const x0 = valueScale.scale(base);
        const x1 = valueScale.scale(top);
        x = Math.min(x0, x1);
        w = Math.abs(x1 - x0);
        y = bandOffset;
        h = barThickness;
      } else {
        const y0 = valueScale.yPos(base);
        const y1 = valueScale.yPos(top);
        x = bandOffset;
        w = barThickness;
        y = Math.min(y0, y1);
        h = Math.abs(y1 - y0);
      }

      const markIndex = marks.length;
      marks.push({
        id: `${cfg.id}-bar-${rowIdx}-${s.id}`,
        index: markIndex,
        kind: "rect",
        rowIndex: rowIdx,
        categoryIndex: rowIdx,
        category: categories[rowIdx],
        label: categories[rowIdx],
        seriesId: s.id,
        seriesName: s.name,
        color: s.color,
        value,
        base,
        top,
        x,
        y,
        w,
        h,
        formattedValue: formatChartValue(value, { ...cfg, unit: s.unit ?? cfg.unit }),
      });
    }
  }

  const { referenceLines, referenceBand } = buildReferenceOverlays(valueScale, cfg, horizontal);

  return {
    type: "bar",
    mode,
    orientation,
    categories,
    series,
    allSeries,
    valueScale,
    zero: horizontal ? valueScale.zero : valueScale.zeroY,
    marks,
    referenceLines,
    referenceBand,
    isEmpty: marks.length === 0,
  };
}

/**
 * 2. 2D Heatmap Geometry (normalized [0..1] intensity & grid rectangles).
 */
export function computeHeatmapGeometry(input = {}) {
  const cfg = normalizeChartConfig({ ...input, type: "heatmap" });
  const color = cfg.series?.[0]?.color ?? cfg.colors?.[0] ?? CHART_PALETTE[0];
  const seriesName = cfg.series?.[0]?.name ?? "Intensity";
  const allSeries = [{ id: cfg.valueKey, name: seriesName, color }];

  let cells = [];
  let xLabels = cfg.xLabels ? [...cfg.xLabels] : [];
  let yLabels = cfg.yLabels ? [...cfg.yLabels] : [];

  if (Array.isArray(cfg.matrix) && cfg.matrix.length > 0) {
    if (!yLabels.length) yLabels = cfg.matrix.map((_, r) => `R${r + 1}`);
    const cols = Math.max(0, ...cfg.matrix.map(r => (Array.isArray(r) ? r.length : 0)));
    if (!xLabels.length) xLabels = Array.from({ length: cols }, (_, c) => `C${c + 1}`);
    for (let r = 0; r < cfg.matrix.length; r++) {
      const row = cfg.matrix[r];
      if (!Array.isArray(row)) continue;
      for (let c = 0; c < row.length; c++) {
        const value = row[c];
        if (!finite(value)) continue;
        cells.push({ xLabel: xLabels[c], yLabel: yLabels[r], col: c, row: r, value });
      }
    }
  } else {
    const rows = Array.isArray(cfg.data) ? cfg.data : [];
    const xSet = new Set(xLabels);
    const ySet = new Set(yLabels);
    for (const r of rows) {
      if (!r || typeof r !== "object") continue;
      if (r[cfg.xKey] != null) xSet.add(String(r[cfg.xKey]));
      if (r[cfg.yKey] != null) ySet.add(String(r[cfg.yKey]));
    }
    xLabels = [...xSet];
    yLabels = [...ySet];
    for (const r of rows) {
      if (!r || typeof r !== "object") continue;
      const value = r[cfg.valueKey];
      if (!finite(value) || r[cfg.xKey] == null || r[cfg.yKey] == null) continue;
      const xLabel = String(r[cfg.xKey]);
      const yLabel = String(r[cfg.yKey]);
      const col = xLabels.indexOf(xLabel);
      const row = yLabels.indexOf(yLabel);
      if (col < 0 || row < 0) continue;
      cells.push({ xLabel, yLabel, col, row, value });
    }
  }

  const vals = cells.map(c => c.value);
  const rawMin = vals.length ? Math.min(...vals) : 0;
  const rawMax = vals.length ? Math.max(...vals) : 1;
  const hasExplicit =
    Array.isArray(cfg.domain) &&
    cfg.domain.length === 2 &&
    finite(cfg.domain[0]) &&
    finite(cfg.domain[1]) &&
    cfg.domain[1] > cfg.domain[0];
  const min = hasExplicit ? cfg.domain[0] : rawMin;
  const max = hasExplicit ? cfg.domain[1] : rawMax;

  const valueScale = computeLinearScale(vals, {
    domain: hasExplicit ? cfg.domain : [min, max === min ? min + 1 : max],
    nice: false,
    tickCount: 5,
  });

  const numCols = Math.max(1, xLabels.length);
  const numRows = Math.max(1, yLabels.length);
  const cellW = 1 / numCols;
  const cellH = 1 / numRows;

  const marks = cells.map((cell, index) => {
    const intensity =
      max > min
        ? clamp((cell.value - min) / (max - min), 0, 1)
        : cell.value > 0
          ? 1
          : 0.5;
    return {
      id: `${cfg.id}-cell-${cell.row}-${cell.col}`,
      index,
      kind: "cell",
      row: cell.row,
      col: cell.col,
      xLabel: cell.xLabel,
      yLabel: cell.yLabel,
      label: `${cell.xLabel} · ${cell.yLabel}`,
      seriesId: allSeries[0].id,
      seriesName: allSeries[0].name,
      color,
      value: cell.value,
      intensity,
      opacity: cleanNumber(0.14 + 0.82 * intensity),
      x: cell.col * cellW,
      y: cell.row * cellH,
      w: cellW,
      h: cellH,
      formattedValue: formatChartValue(cell.value, cfg),
    };
  });

  return {
    type: "heatmap",
    xLabels,
    yLabels,
    min,
    max,
    domain: [min, max],
    valueScale,
    series: allSeries,
    allSeries,
    marks,
    isEmpty: marks.length === 0,
  };
}

/**
 * 3. Scatter / Bubble Geometry + Linear Regression Trend & Summary Statistics.
 */
export function computeScatterGeometry(input = {}, hiddenSeries = new Set()) {
  const cfg = normalizeChartConfig({ ...input, type: "scatter" });
  const layout = resolveResponsiveLayout(cfg.width);
  const rows = Array.isArray(cfg.data) ? cfg.data : [];

  // Detect series organization:
  // A) Nested series.data arrays
  // B) Explicit multi-y-column series matching gallery plot-model.js
  // C) Grouped points by groupKey/seriesKey (or single default series)
  let rawPoints = [];
  let allSeries = [];

  const hasNestedSeries =
    Array.isArray(cfg.series) && cfg.series.length > 0 && cfg.series.some(s => Array.isArray(s?.data));

  if (hasNestedSeries) {
    allSeries = normalizeSeriesList(cfg.series, [cfg.yKey], cfg.colors);
    for (const s of allSeries) {
      const pts = Array.isArray(s.data) ? s.data : [];
      pts.forEach((row, idx) => {
        if (!row || typeof row !== "object") return;
        const xVal = row[cfg.xKey];
        const yVal = row[cfg.yKey] ?? row[s.id];
        if (!finite(xVal) || !finite(yVal)) return;
        const sizeVal = row[cfg.sizeKey] ?? row.r ?? row.size;
        rawPoints.push({
          rowIndex: idx,
          seriesId: s.id,
          seriesName: s.name,
          color: s.color,
          label: String(row.label ?? row.name ?? `${s.name} #${idx + 1}`),
          xValue: xVal,
          yValue: yVal,
          sizeValue: finite(sizeVal) && sizeVal >= 0 ? sizeVal : null,
        });
      });
    }
  } else if (
    Array.isArray(cfg.series) &&
    cfg.series.length > 0 &&
    rows.some(r => cfg.series.some(s => finite(r?.[s.id])))
  ) {
    allSeries = normalizeSeriesList(cfg.series, [cfg.yKey], cfg.colors);
    for (const s of allSeries) {
      rows.forEach((row, idx) => {
        if (!row || typeof row !== "object") return;
        const xVal = row[cfg.xKey];
        const yVal = row[s.id];
        if (!finite(xVal) || !finite(yVal)) return;
        const sizeVal = row[cfg.sizeKey] ?? row.r ?? row.size;
        rawPoints.push({
          rowIndex: idx,
          seriesId: s.id,
          seriesName: s.name,
          color: s.color,
          label: String(row.label ?? row.name ?? `(${xVal}, ${yVal})`),
          xValue: xVal,
          yValue: yVal,
          sizeValue: finite(sizeVal) && sizeVal >= 0 ? sizeVal : null,
        });
      });
    }
  } else {
    const groups = new Map();
    const seriesById = new Map(
      (Array.isArray(cfg.series) ? cfg.series : []).map((s, i) => [
        s.id ?? s.name,
        { id: s.id ?? s.name, name: s.name ?? s.id, color: s.color ?? paletteColor(i, cfg.colors) },
      ]),
    );

    rows.forEach((row, idx) => {
      if (!row || typeof row !== "object") return;
      const xVal = row[cfg.xKey];
      const yVal = row[cfg.yKey];
      if (!finite(xVal) || !finite(yVal)) return;
      const rawGroup = row[cfg.groupKey] ?? row.series ?? "default";
      const gid = String(rawGroup);
      if (!groups.has(gid)) {
        const meta = seriesById.get(gid);
        groups.set(gid, {
          id: gid,
          name: meta?.name ?? (gid === "default" ? "Points" : gid),
          color: row.color ?? meta?.color ?? paletteColor(groups.size, cfg.colors),
        });
      }
      const g = groups.get(gid);
      const sizeVal = row[cfg.sizeKey] ?? row.r ?? row.size;
      rawPoints.push({
        rowIndex: idx,
        seriesId: g.id,
        seriesName: g.name,
        color: row.color ?? g.color,
        label: String(row.label ?? row.name ?? `Point ${idx + 1}`),
        xValue: xVal,
        yValue: yVal,
        sizeValue: finite(sizeVal) && sizeVal >= 0 ? sizeVal : null,
      });
    });

    allSeries = groups.size
      ? [...groups.values()]
      : normalizeSeriesList(cfg.series, [cfg.yKey], cfg.colors);
  }

  const series = allSeries.filter(s => !hiddenSeries.has(s.id));
  const visibleIds = new Set(series.map(s => s.id));
  const visiblePoints = rawPoints.filter(p => visibleIds.has(p.seriesId));

  const xValues = visiblePoints.map(p => p.xValue);
  const yValues = visiblePoints.map(p => p.yValue);
  for (const ref of cfg.referenceLines) yValues.push(ref.value);
  if (cfg.referenceBand) yValues.push(cfg.referenceBand.from, cfg.referenceBand.to);

  const xScale = computeLinearScale(xValues, {
    domain: cfg.xDomain,
    includeZero: false,
    padding: 0.06,
    tickCount: layout.maxXTicks,
  });
  const yScale = computeLinearScale(yValues, {
    domain: cfg.domain,
    includeZero: false,
    padding: 0.08,
    tickCount: layout.maxYTicks,
  });

  const sizes = visiblePoints.map(p => p.sizeValue).filter(finite);
  const maxSize = sizes.length ? Math.max(...sizes) : 0;

  const marks = visiblePoints.map((pt, index) => {
    const radius =
      pt.sizeValue != null && maxSize > 0
        ? cleanNumber(clamp(Math.sqrt(pt.sizeValue / maxSize) * 12, 3, 14))
        : 5;
    return {
      id: `${cfg.id}-pt-${index}`,
      index,
      kind: "point",
      rowIndex: pt.rowIndex,
      seriesId: pt.seriesId,
      seriesName: pt.seriesName,
      color: pt.color,
      label: pt.label,
      xValue: pt.xValue,
      yValue: pt.yValue,
      value: pt.yValue,
      sizeValue: pt.sizeValue,
      r: pt.sizeValue,
      radius,
      x: xScale.scale(pt.xValue),
      y: yScale.yPos(pt.yValue),
      formattedValue: formatChartValue(pt.yValue, cfg),
    };
  });

  // Compute summary stats + OLS linear trend
  let stats = {
    count: visiblePoints.length,
    meanX: null,
    meanY: null,
    minX: null,
    maxX: null,
    minY: null,
    maxY: null,
    slope: null,
    intercept: null,
    correlation: null,
    rSquared: null,
  };
  let trendLine = null;

  if (visiblePoints.length > 0) {
    const n = visiblePoints.length;
    const sumX = visiblePoints.reduce((acc, p) => acc + p.xValue, 0);
    const sumY = visiblePoints.reduce((acc, p) => acc + p.yValue, 0);
    const meanX = sumX / n;
    const meanY = sumY / n;
    const minX = Math.min(...xValues);
    const maxX = Math.max(...xValues);
    const minY = Math.min(...visiblePoints.map(p => p.yValue));
    const maxY = Math.max(...visiblePoints.map(p => p.yValue));

    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const p of visiblePoints) {
      const dx = p.xValue - meanX;
      const dy = p.yValue - meanY;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }

    let slope = null;
    let intercept = null;
    let correlation = null;
    let rSquared = null;

    if (n >= 2 && sxx > 0) {
      slope = cleanNumber(sxy / sxx);
      intercept = cleanNumber(meanY - slope * meanX);
      if (syy > 0) {
        correlation = cleanNumber(sxy / Math.sqrt(sxx * syy));
        rSquared = cleanNumber(correlation * correlation);
      } else {
        correlation = 0;
        rSquared = 0;
      }
      if (cfg.showTrend) {
        const yAtMin = slope * minX + intercept;
        const yAtMax = slope * maxX + intercept;
        trendLine = [
          { x: xScale.scale(minX), y: clamp(yScale.yPos(yAtMin), 0, 1), xValue: minX, yValue: yAtMin },
          { x: xScale.scale(maxX), y: clamp(yScale.yPos(yAtMax), 0, 1), xValue: maxX, yValue: yAtMax },
        ];
      }
    }

    stats = {
      count: n,
      meanX: cleanNumber(meanX),
      meanY: cleanNumber(meanY),
      minX: cleanNumber(minX),
      maxX: cleanNumber(maxX),
      minY: cleanNumber(minY),
      maxY: cleanNumber(maxY),
      slope,
      intercept,
      correlation,
      rSquared,
    };
  }

  const { referenceLines, referenceBand } = buildReferenceOverlays(yScale, cfg, false);

  return {
    type: "scatter",
    xScale,
    yScale,
    series,
    allSeries,
    stats,
    trendLine,
    marks,
    referenceLines,
    referenceBand,
    isEmpty: marks.length === 0,
  };
}

/**
 * 4. Histogram Binning & Geometry (Freedman-Diaconis / Sturges / explicit binCount).
 */
export function computeHistogramBins(input, options = {}) {
  const isArrayInput = Array.isArray(input);
  const cfg = isArrayInput
    ? normalizeChartConfig({ ...options, type: "histogram", data: input })
    : normalizeChartConfig({ ...(input ?? {}), ...options, type: "histogram" });

  const layout = resolveResponsiveLayout(cfg.width);
  const rawList = isArrayInput ? input : cfg.data;
  const samples = (Array.isArray(rawList) ? rawList : [])
    .map(item => (item && typeof item === "object" ? item[cfg.valueKey] : item))
    .filter(finite);

  const color = cfg.series?.[0]?.color ?? cfg.colors?.[0] ?? CHART_PALETTE[0];
  const seriesName = cfg.series?.[0]?.name ?? "Frequency";
  const allSeries = [{ id: "count", name: seriesName, color }];

  if (!samples.length) {
    const emptyScale = computeLinearScale([], { includeZero: true, tickCount: layout.maxYTicks });
    return {
      type: "histogram",
      method: "empty",
      binCount: 0,
      binWidth: 0,
      totalSamples: 0,
      stats: { count: 0, min: null, max: null, mean: null, median: null, q1: null, q3: null, iqr: null, stdDev: null },
      xScale: computeLinearScale([], { tickCount: layout.maxXTicks }),
      yScale: emptyScale,
      bins: [],
      marks: [],
      series: allSeries,
      allSeries,
      referenceLines: [],
      referenceBand: null,
      isEmpty: true,
    };
  }

  const sorted = samples.slice().sort((a, b) => a - b);
  const n = sorted.length;
  const minVal = sorted[0];
  const maxVal = sorted[n - 1];
  const mean = sorted.reduce((acc, v) => acc + v, 0) / n;
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / n;
  const stdDev = Math.sqrt(variance);
  const q1 = quantile(sorted, 0.25);
  const median = quantile(sorted, 0.5);
  const q3 = quantile(sorted, 0.75);
  const iqr = q3 - q1;

  const hasExplicitDomain =
    Array.isArray(cfg.xDomain) &&
    cfg.xDomain.length === 2 &&
    finite(cfg.xDomain[0]) &&
    finite(cfg.xDomain[1]) &&
    cfg.xDomain[1] > cfg.xDomain[0];
  let domainMin = hasExplicitDomain ? cfg.xDomain[0] : minVal;
  let domainMax = hasExplicitDomain ? cfg.xDomain[1] : maxVal;

  let binCount;
  let method;
  const requestedBins = options?.binCount ?? cfg.binCount;

  if (Number.isInteger(requestedBins) && requestedBins >= 1) {
    binCount = clamp(requestedBins, 1, 100);
    method = "explicit";
  } else if (domainMax === domainMin) {
    binCount = 1;
    method = "single-value";
  } else if ((options?.binMethod ?? cfg.binMethod) !== "sturges" && n >= 2 && iqr > 0) {
    const fdWidth = 2 * iqr * n ** (-1 / 3);
    binCount = clamp(Math.ceil((domainMax - domainMin) / fdWidth), 2, 30);
    method = "freedman-diaconis";
  } else {
    binCount = clamp(Math.ceil(Math.log2(n) + 1), 1, 30);
    method = "sturges";
  }

  if (domainMax === domainMin) {
    const pad = Math.max(0.5, Math.abs(domainMin) * 0.05);
    domainMin = cleanNumber(domainMin - pad);
    domainMax = cleanNumber(domainMax + pad);
  }

  const binWidth = (domainMax - domainMin) / binCount;
  const counts = new Array(binCount).fill(0);

  for (const val of sorted) {
    if (val < domainMin || val > domainMax) continue;
    let idx = Math.floor((val - domainMin) / binWidth);
    if (idx >= binCount) idx = binCount - 1;
    if (idx < 0) idx = 0;
    counts[idx]++;
  }

  const xScale = computeLinearScale([domainMin, domainMax], {
    domain: [domainMin, domainMax],
    nice: false,
    tickCount: Math.min(binCount + 1, layout.maxXTicks),
  });

  const yVals = [...counts, ...cfg.referenceLines.map(r => r.value)];
  if (cfg.referenceBand) yVals.push(cfg.referenceBand.from, cfg.referenceBand.to);
  const yScale = computeLinearScale(yVals, {
    domain: cfg.domain,
    includeZero: true,
    tickCount: layout.maxYTicks,
  });

  const bins = counts.map((count, index) => {
    const x0 = cleanNumber(domainMin + index * binWidth);
    const x1 = cleanNumber(index === binCount - 1 ? domainMax : domainMin + (index + 1) * binWidth);
    const frequency = cleanNumber(count / n);
    const density = binWidth > 0 ? cleanNumber(frequency / binWidth) : 0;
    const x = xScale.scale(x0);
    const nextX = xScale.scale(x1);
    const gap = Math.min(0.012, (nextX - x) * 0.08);
    const y = yScale.yPos(count);
    const h = Math.max(0, yScale.zeroY - y);
    const label = `${formatChartValue(x0, cfg)} – ${formatChartValue(x1, cfg)}`;

    return {
      index,
      x0,
      x1,
      count,
      frequency,
      density,
      label,
      x: x + gap / 2,
      y,
      w: Math.max(0, nextX - x - gap),
      h,
    };
  });

  const marks = bins.map(bin => ({
    id: `${cfg.id}-bin-${bin.index}`,
    index: bin.index,
    kind: "rect",
    binIndex: bin.index,
    x0: bin.x0,
    x1: bin.x1,
    count: bin.count,
    value: bin.count,
    frequency: bin.frequency,
    density: bin.density,
    label: bin.label,
    seriesId: "count",
    seriesName,
    color,
    x: bin.x,
    y: bin.y,
    w: bin.w,
    h: bin.h,
    formattedValue: `${bin.count} (${(bin.frequency * 100).toFixed(1)}%)`,
  }));

  const { referenceLines, referenceBand } = buildReferenceOverlays(yScale, cfg, false);

  return {
    type: "histogram",
    method,
    binCount,
    binWidth: cleanNumber(binWidth),
    totalSamples: n,
    stats: {
      count: n,
      min: cleanNumber(minVal),
      max: cleanNumber(maxVal),
      mean: cleanNumber(mean),
      median: cleanNumber(median),
      q1: cleanNumber(q1),
      q3: cleanNumber(q3),
      iqr: cleanNumber(iqr),
      stdDev: cleanNumber(stdDev),
    },
    xScale,
    yScale,
    bins,
    marks,
    series: allSeries,
    allSeries,
    referenceLines,
    referenceBand,
    isEmpty: false,
  };
}

/**
 * 5. Waterfall Chart Geometry (sequential deltas + total/subtotal bars + connectors).
 */
export function computeWaterfallGeometry(input = {}) {
  const cfg = normalizeChartConfig({ ...input, type: "waterfall" });
  const layout = resolveResponsiveLayout(cfg.width);
  const rows = Array.isArray(cfg.data) ? cfg.data : [];

  const allSeries = [
    { id: "positive", name: "Increase", color: "ansi2" },
    { id: "negative", name: "Decrease", color: "ansi1" },
    { id: "total", name: "Total", color: "ansi4" },
  ];

  let running = 0;
  const computed = [];
  const scaleValues = [0];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") continue;
    const label = String(row[cfg.xKey] ?? row.label ?? row.name ?? `Step ${i + 1}`);
    const rawKind = String(row.type ?? row.role ?? "").toLowerCase();
    const isSubtotal = Boolean(row.isSubtotal || rawKind === "subtotal");
    const isTotal = Boolean(row.isTotal || rawKind === "total");
    const rawVal = row[cfg.valueKey];

    let start;
    let end;
    let delta;
    let role;

    if (isTotal || isSubtotal) {
      start = 0;
      end = finite(rawVal) ? rawVal : running;
      delta = end - running;
      running = end;
      role = isSubtotal ? "subtotal" : "total";
    } else {
      if (!finite(rawVal)) continue;
      start = running;
      end = running + rawVal;
      delta = rawVal;
      running = end;
      role = rawVal > 0 ? "positive" : rawVal < 0 ? "negative" : "neutral";
    }

    scaleValues.push(start, end);
    const color =
      row.color ??
      (role === "positive"
        ? "ansi2"
        : role === "negative"
          ? "ansi1"
          : role === "subtotal"
            ? "ansi6"
            : role === "total"
              ? "ansi4"
              : "muted");

    computed.push({
      rowIndex: i,
      label,
      value: isTotal || isSubtotal ? end : delta,
      delta: cleanNumber(delta),
      start: cleanNumber(start),
      end: cleanNumber(end),
      cumulative: cleanNumber(end),
      role,
      color,
    });
  }

  for (const ref of cfg.referenceLines) scaleValues.push(ref.value);
  if (cfg.referenceBand) scaleValues.push(cfg.referenceBand.from, cfg.referenceBand.to);

  const valueScale = computeLinearScale(scaleValues, {
    domain: cfg.domain,
    includeZero: true,
    tickCount: layout.maxYTicks,
  });

  const n = Math.max(1, computed.length);
  const band = 1 / n;
  const barW = band * 0.66;
  const pad = (band - barW) / 2;

  const marks = computed.map((item, index) => {
    const x = index * band + pad;
    const y0 = valueScale.yPos(item.start);
    const y1 = valueScale.yPos(item.end);
    const y = Math.min(y0, y1);
    const h = Math.abs(y1 - y0);
    const prefixSign =
      item.role === "positive" ? "+" : item.role === "negative" ? "" : "";
    return {
      id: `${cfg.id}-wf-${index}`,
      index,
      kind: "rect",
      rowIndex: item.rowIndex,
      label: item.label,
      role: item.role,
      seriesId: item.role === "subtotal" ? "total" : item.role,
      seriesName:
        item.role === "positive"
          ? "Increase"
          : item.role === "negative"
            ? "Decrease"
            : item.role === "subtotal"
              ? "Subtotal"
              : item.role === "total"
                ? "Total"
                : "Neutral",
      color: item.color,
      value: item.value,
      delta: item.delta,
      start: item.start,
      end: item.end,
      cumulative: item.cumulative,
      x,
      y,
      w: barW,
      h,
      formattedValue: `${prefixSign}${formatChartValue(item.value, cfg)}`,
    };
  });

  const connectors = [];
  for (let i = 0; i < marks.length - 1; i++) {
    const curr = marks[i];
    const next = marks[i + 1];
    connectors.push({
      fromIndex: i,
      toIndex: i + 1,
      x1: curr.x + curr.w,
      x2: next.x,
      y: valueScale.yPos(curr.end),
      value: curr.end,
    });
  }

  const { referenceLines, referenceBand } = buildReferenceOverlays(valueScale, cfg, false);

  return {
    type: "waterfall",
    categories: marks.map(m => m.label),
    valueScale,
    zero: valueScale.zeroY,
    finalTotal: marks.length ? marks[marks.length - 1].end : 0,
    series: allSeries,
    allSeries,
    connectors,
    marks,
    referenceLines,
    referenceBand,
    isEmpty: marks.length === 0,
  };
}

function flattenTreemapNodes(nodes, cfg, parentGroup = null, path = [], depth = 0, out = []) {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (!node || typeof node !== "object") continue;
    const label = String(node.label ?? node.name ?? node[cfg.xKey] ?? `Item ${i + 1}`);
    const group = node.group ?? node.category ?? parentGroup ?? label;
    const nextPath = [...path, label];
    if (Array.isArray(node.children) && node.children.length > 0) {
      flattenTreemapNodes(node.children, cfg, depth === 0 ? label : group, nextPath, depth + 1, out);
    } else {
      const value = node[cfg.valueKey] ?? node.weight ?? node.size;
      if (finite(value) && value > 0) {
        out.push({
          id: node.id ?? null,
          label,
          group: String(group),
          path: nextPath,
          depth,
          value,
          color: node.color ?? null,
        });
      }
    }
  }
  return out;
}

function worstAspectRatio(rowAreas, shortSide) {
  if (!rowAreas.length || shortSide <= 0) return Infinity;
  const sum = rowAreas.reduce((a, b) => a + b, 0);
  if (sum <= 0) return Infinity;
  const max = Math.max(...rowAreas);
  const min = Math.min(...rowAreas);
  const s2 = shortSide * shortSide;
  const sum2 = sum * sum;
  return Math.max((s2 * max) / sum2, sum2 / (s2 * min));
}

function layoutSquarified(items, rect, out) {
  let remaining = items.slice();
  let { x, y, w, h } = rect;

  while (remaining.length > 0 && w > 0 && h > 0) {
    const horizontalStrip = w >= h;
    const shortSide = horizontalStrip ? h : w;
    const row = [remaining[0]];
    let i = 1;

    while (i < remaining.length) {
      const currentWorst = worstAspectRatio(
        row.map(item => item.area),
        shortSide,
      );
      const nextWorst = worstAspectRatio(
        [...row.map(item => item.area), remaining[i].area],
        shortSide,
      );
      if (nextWorst <= currentWorst) {
        row.push(remaining[i]);
        i++;
      } else {
        break;
      }
    }

    const rowArea = row.reduce((acc, item) => acc + item.area, 0);
    if (horizontalStrip) {
      const stripW = shortSide > 0 ? Math.min(w, rowArea / shortSide) : 0;
      let cy = y;
      for (let r = 0; r < row.length; r++) {
        const tileH = r === row.length - 1 ? Math.max(0, y + h - cy) : stripW > 0 ? row[r].area / stripW : 0;
        out.push({ ...row[r], x, y: cy, w: stripW, h: tileH });
        cy += tileH;
      }
      x += stripW;
      w = Math.max(0, w - stripW);
    } else {
      const stripH = shortSide > 0 ? Math.min(h, rowArea / shortSide) : 0;
      let cx = x;
      for (let r = 0; r < row.length; r++) {
        const tileW = r === row.length - 1 ? Math.max(0, x + w - cx) : stripH > 0 ? row[r].area / stripH : 0;
        out.push({ ...row[r], x: cx, y, w: tileW, h: stripH });
        cx += tileW;
      }
      y += stripH;
      h = Math.max(0, h - stripH);
    }

    remaining = remaining.slice(row.length);
  }
}

function layoutSliceAndDice(items, rect, out) {
  let { x, y, w, h } = rect;
  const horizontal = w >= h;
  const totalArea = items.reduce((acc, item) => acc + item.area, 0) || 1;
  let offset = 0;

  for (let i = 0; i < items.length; i++) {
    const frac = items[i].area / totalArea;
    if (horizontal) {
      const tw = i === items.length - 1 ? Math.max(0, w - offset) : w * frac;
      out.push({ ...items[i], x: x + offset, y, w: tw, h });
      offset += tw;
    } else {
      const th = i === items.length - 1 ? Math.max(0, h - offset) : h * frac;
      out.push({ ...items[i], x, y: y + offset, w, h: th });
      offset += th;
    }
  }
}

/**
 * 6. Treemap Geometry (flat or hierarchical weighted items -> normalized [0..1] rectangles).
 */
export function computeTreemapGeometry(input = {}, hiddenSeries = new Set()) {
  const cfg = normalizeChartConfig({ ...input, type: "treemap" });
  const rawNodes = Array.isArray(cfg.data)
    ? cfg.data
    : input?.root && Array.isArray(input.root.children)
      ? input.root.children
      : [];

  const flat = flattenTreemapNodes(rawNodes, cfg);
  const groupColors = new Map();
  const allSeries = [];
  for (const item of flat) {
    if (!groupColors.has(item.group)) {
      const color = item.color ?? paletteColor(allSeries.length, cfg.colors);
      groupColors.set(item.group, color);
      allSeries.push({ id: item.group, name: item.group, color });
    }
  }

  const series = allSeries.filter(s => !hiddenSeries.has(s.id));
  const visibleGroups = new Set(series.map(s => s.id));
  const visibleItems = flat.filter(item => visibleGroups.has(item.group));

  const total = visibleItems.reduce((acc, item) => acc + item.value, 0);
  if (!visibleItems.length || total <= 0) {
    return {
      type: "treemap",
      layout: cfg.layout === "slice-and-dice" ? "slice-and-dice" : "squarified",
      total: 0,
      series,
      allSeries,
      marks: [],
      isEmpty: true,
    };
  }

  const prepared = visibleItems
    .map(item => ({
      ...item,
      share: item.value / total,
      area: item.value / total,
      color: item.color ?? groupColors.get(item.group) ?? CHART_PALETTE[0],
    }))
    .sort((a, b) => b.value - a.value);

  const laidOut = [];
  const mode = cfg.layout === "slice-and-dice" ? "slice-and-dice" : "squarified";
  if (mode === "slice-and-dice") {
    layoutSliceAndDice(prepared, { x: 0, y: 0, w: 1, h: 1 }, laidOut);
  } else {
    layoutSquarified(prepared, { x: 0, y: 0, w: 1, h: 1 }, laidOut);
  }

  const marks = laidOut.map((tile, index) => ({
    id: tile.id ? `${cfg.id}-tile-${tile.id}` : `${cfg.id}-tile-${index}`,
    index,
    kind: "tile",
    label: tile.label,
    group: tile.group,
    path: tile.path,
    depth: tile.depth,
    seriesId: tile.group,
    seriesName: tile.group,
    color: tile.color,
    value: tile.value,
    share: cleanNumber(tile.share),
    x: cleanNumber(tile.x),
    y: cleanNumber(tile.y),
    w: cleanNumber(tile.w),
    h: cleanNumber(tile.h),
    formattedValue: formatChartValue(tile.value, cfg),
  }));

  return {
    type: "treemap",
    layout: mode,
    total: cleanNumber(total),
    series,
    allSeries,
    marks,
    isEmpty: marks.length === 0,
  };
}

/**
 * 7a. Box-and-Whisker Statistics (computes from raw samples OR normalizes precomputed stats).
 */
export function computeBoxPlotStats(input, options = {}) {
  const whiskerMultiplier =
    finite(options?.whiskerMultiplier) && options.whiskerMultiplier > 0
      ? options.whiskerMultiplier
      : 1.5;

  if (Array.isArray(input)) {
    const sorted = input.filter(finite).slice().sort((a, b) => a - b);
    if (!sorted.length) return null;
    const min = sorted[0];
    const max = sorted[sorted.length - 1];
    const q1 = quantile(sorted, 0.25);
    const median = quantile(sorted, 0.5);
    const q3 = quantile(sorted, 0.75);
    const iqr = q3 - q1;
    const fenceLow = q1 - whiskerMultiplier * iqr;
    const fenceHigh = q3 + whiskerMultiplier * iqr;
    const inliers = sorted.filter(v => v >= fenceLow && v <= fenceHigh);
    const outliers = sorted.filter(v => v < fenceLow || v > fenceHigh);
    const whiskerLow = inliers.length ? inliers[0] : min;
    const whiskerHigh = inliers.length ? inliers[inliers.length - 1] : max;
    const mean = sorted.reduce((acc, v) => acc + v, 0) / sorted.length;

    return {
      count: sorted.length,
      min: cleanNumber(min),
      q1: cleanNumber(q1),
      median: cleanNumber(median),
      q3: cleanNumber(q3),
      max: cleanNumber(max),
      iqr: cleanNumber(iqr),
      whiskerLow: cleanNumber(whiskerLow),
      whiskerHigh: cleanNumber(whiskerHigh),
      outliers: outliers.map(cleanNumber),
      mean: cleanNumber(mean),
    };
  }

  if (input && typeof input === "object") {
    if (Array.isArray(input.values)) {
      return computeBoxPlotStats(input.values, options);
    }
    if (Array.isArray(input.samples)) {
      return computeBoxPlotStats(input.samples, options);
    }
    if (finite(input.q1) && finite(input.median) && finite(input.q3)) {
      const q1 = input.q1;
      const median = input.median;
      const q3 = input.q3;
      const iqr = q3 - q1;
      const whiskerLow = finite(input.whiskerLow) ? input.whiskerLow : finite(input.min) ? input.min : q1;
      const whiskerHigh = finite(input.whiskerHigh) ? input.whiskerHigh : finite(input.max) ? input.max : q3;
      const outliers = Array.isArray(input.outliers) ? input.outliers.filter(finite).map(cleanNumber) : [];
      const allPoints = [whiskerLow, q1, median, q3, whiskerHigh, ...outliers];
      const min = finite(input.min) ? input.min : Math.min(...allPoints);
      const max = finite(input.max) ? input.max : Math.max(...allPoints);
      return {
        count: Number.isInteger(input.count) ? input.count : null,
        min: cleanNumber(min),
        q1: cleanNumber(q1),
        median: cleanNumber(median),
        q3: cleanNumber(q3),
        max: cleanNumber(max),
        iqr: cleanNumber(iqr),
        whiskerLow: cleanNumber(whiskerLow),
        whiskerHigh: cleanNumber(whiskerHigh),
        outliers,
        mean: finite(input.mean) ? cleanNumber(input.mean) : null,
      };
    }
  }

  return null;
}

/**
 * 7b. Full-size Box-and-Whisker Plot Geometry per category.
 */
export function computeBoxPlotGeometry(input = {}, hiddenSeries = new Set()) {
  const cfg = normalizeChartConfig({ ...input, type: "boxplot" });
  const layout = resolveResponsiveLayout(cfg.width);
  const rows = Array.isArray(cfg.data) ? cfg.data : [];
  const horizontal = cfg.orientation === "horizontal";

  const groups = new Map();
  const parsed = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== "object") continue;
    const stats = computeBoxPlotStats(row, { whiskerMultiplier: cfg.whiskerMultiplier });
    if (!stats) continue;
    const label = String(row[cfg.xKey] ?? row.label ?? row.name ?? `Group ${i + 1}`);
    const sid = String(row[cfg.groupKey] ?? row.series ?? "default");
    if (!groups.has(sid)) {
      const explicit = Array.isArray(cfg.series) ? cfg.series.find(s => s.id === sid) : null;
      groups.set(sid, {
        id: sid,
        name: explicit?.name ?? (sid === "default" ? "Distribution" : sid),
        color: row.color ?? explicit?.color ?? paletteColor(groups.size, cfg.colors),
      });
    }
    const s = groups.get(sid);
    parsed.push({
      rowIndex: i,
      label,
      seriesId: s.id,
      seriesName: s.name,
      color: row.color ?? s.color,
      stats,
    });
  }

  const allSeries = groups.size
    ? [...groups.values()]
    : normalizeSeriesList(cfg.series, ["default"], cfg.colors);
  const series = allSeries.filter(s => !hiddenSeries.has(s.id));
  const visibleIds = new Set(series.map(s => s.id));
  const visible = parsed.filter(item => visibleIds.has(item.seriesId));

  const scaleVals = [];
  for (const item of visible) {
    scaleVals.push(item.stats.min, item.stats.whiskerLow, item.stats.whiskerHigh, item.stats.max, ...item.stats.outliers);
  }
  for (const ref of cfg.referenceLines) scaleVals.push(ref.value);
  if (cfg.referenceBand) scaleVals.push(cfg.referenceBand.from, cfg.referenceBand.to);

  const valueScale = computeLinearScale(scaleVals, {
    domain: cfg.domain,
    includeZero: false,
    padding: 0.08,
    tickCount: horizontal ? layout.maxXTicks : layout.maxYTicks,
  });

  const n = Math.max(1, visible.length);
  const band = 1 / n;
  const boxWidth = band * 0.48;
  const pad = (band - boxWidth) / 2;

  const marks = visible.map((item, index) => {
    const st = item.stats;
    const bandStart = index * band + pad;
    const bandCenter = index * band + band / 2;

    if (horizontal) {
      const xWhiskerLow = valueScale.scale(st.whiskerLow);
      const xWhiskerHigh = valueScale.scale(st.whiskerHigh);
      const xQ1 = valueScale.scale(st.q1);
      const xQ3 = valueScale.scale(st.q3);
      const xMedian = valueScale.scale(st.median);
      return {
        id: `${cfg.id}-box-${index}`,
        index,
        kind: "boxplot",
        rowIndex: item.rowIndex,
        label: item.label,
        seriesId: item.seriesId,
        seriesName: item.seriesName,
        color: item.color,
        value: st.median,
        stats: st,
        x: Math.min(xQ1, xQ3),
        y: bandStart,
        w: Math.abs(xQ3 - xQ1),
        h: boxWidth,
        center: bandCenter,
        whiskerLowPos: xWhiskerLow,
        whiskerHighPos: xWhiskerHigh,
        q1Pos: xQ1,
        medianPos: xMedian,
        q3Pos: xQ3,
        outlierPositions: st.outliers.map(v => ({ value: v, x: valueScale.scale(v), y: bandCenter })),
        formattedValue: formatChartValue(st.median, cfg),
      };
    }

    const yWhiskerLow = valueScale.yPos(st.whiskerLow);
    const yWhiskerHigh = valueScale.yPos(st.whiskerHigh);
    const yQ1 = valueScale.yPos(st.q1);
    const yQ3 = valueScale.yPos(st.q3);
    const yMedian = valueScale.yPos(st.median);

    return {
      id: `${cfg.id}-box-${index}`,
      index,
      kind: "boxplot",
      rowIndex: item.rowIndex,
      label: item.label,
      seriesId: item.seriesId,
      seriesName: item.seriesName,
      color: item.color,
      value: st.median,
      stats: st,
      x: bandStart,
      y: Math.min(yQ1, yQ3),
      w: boxWidth,
      h: Math.abs(yQ1 - yQ3),
      center: bandCenter,
      whiskerLowPos: yWhiskerLow,
      whiskerHighPos: yWhiskerHigh,
      q1Pos: yQ1,
      medianPos: yMedian,
      q3Pos: yQ3,
      outlierPositions: st.outliers.map(v => ({ value: v, x: bandCenter, y: valueScale.yPos(v) })),
      formattedValue: formatChartValue(st.median, cfg),
    };
  });

  const { referenceLines, referenceBand } = buildReferenceOverlays(valueScale, cfg, horizontal);

  return {
    type: "boxplot",
    orientation: horizontal ? "horizontal" : "vertical",
    categories: marks.map(m => m.label),
    valueScale,
    series,
    allSeries,
    marks,
    referenceLines,
    referenceBand,
    isEmpty: marks.length === 0,
  };
}

/**
 * 8. Multi-Series Line & Area Geometry (gap-safe, optional stacked area, categorical or numeric x).
 */
export function computeLineAreaGeometry(input = {}, hiddenSeries = new Set()) {
  const cfg = normalizeChartConfig({
    ...input,
    type: input?.type === "area" ? "area" : "line",
  });
  const layout = resolveResponsiveLayout(cfg.width);
  const rows = Array.isArray(cfg.data) ? cfg.data : [];
  const isArea = cfg.type === "area";
  const stacked = isArea && cfg.mode === "stacked";

  const allSeries = normalizeSeriesList(cfg.series, [cfg.valueKey], cfg.colors);
  const series = allSeries.filter(s => !hiddenSeries.has(s.id));

  // Determine numeric vs categorical x-axis
  const xField = rows.length && rows.every(r => finite(r?.time)) && !rows.some(r => r?.[cfg.xKey] != null && cfg.xKey !== "time")
    ? "time"
    : cfg.xKey;
  const numericX = rows.length >= 2 && rows.every(r => finite(r?.[xField]));
  const categories = rows.map((r, i) => {
    const raw = r?.[xField] ?? r?.label ?? r?.time;
    if (xField === "time" && finite(raw) && raw > 1e11) {
      return new Date(raw).toISOString().slice(11, 16);
    }
    return raw != null ? String(raw) : `#${i + 1}`;
  });

  const xScale = numericX
    ? computeLinearScale(
        rows.map(r => r[xField]),
        { domain: cfg.xDomain, nice: false, tickCount: layout.maxXTicks },
      )
    : null;

  const yValues = [];
  for (const row of rows) {
    if (stacked) {
      let sum = 0;
      for (const s of series) {
        const v = row?.[s.id];
        if (finite(v)) sum += Math.max(0, v);
      }
      yValues.push(0, sum);
    } else {
      for (const s of series) {
        const v = row?.[s.id];
        if (finite(v)) yValues.push(v);
      }
    }
  }
  for (const ref of cfg.referenceLines) yValues.push(ref.value);
  if (cfg.referenceBand) yValues.push(cfg.referenceBand.from, cfg.referenceBand.to);

  const yScale = computeLinearScale(yValues, {
    domain: cfg.domain,
    includeZero: isArea,
    padding: isArea ? 0.04 : 0.08,
    tickCount: layout.maxYTicks,
  });

  const xAt = rowIdx => {
    if (numericX && xScale) return xScale.scale(rows[rowIdx][xField]);
    if (rows.length <= 1) return 0.5;
    return rowIdx / (rows.length - 1);
  };

  const cumulativeByRow = new Array(rows.length).fill(0);
  const marks = [];
  const lines = [];

  for (const s of series) {
    const segments = [];
    let segment = [];

    for (let rowIdx = 0; rowIdx < rows.length; rowIdx++) {
      const val = rows[rowIdx]?.[s.id];
      if (!finite(val)) {
        if (segment.length) {
          segments.push(segment);
          segment = [];
        }
        continue;
      }

      const baseVal = stacked ? cumulativeByRow[rowIdx] : 0;
      const topVal = stacked ? baseVal + Math.max(0, val) : val;
      if (stacked) cumulativeByRow[rowIdx] = topVal;

      const x = xAt(rowIdx);
      const y = yScale.yPos(topVal);
      const baselineY = stacked ? yScale.yPos(baseVal) : yScale.zeroY;
      const markIndex = marks.length;

      const point = {
        id: `${cfg.id}-pt-${s.id}-${rowIdx}`,
        index: markIndex,
        kind: "point",
        rowIndex: rowIdx,
        categoryIndex: rowIdx,
        label: categories[rowIdx],
        xValue: numericX ? rows[rowIdx][xField] : rowIdx,
        value: val,
        stackedTop: topVal,
        stackedBase: baseVal,
        seriesId: s.id,
        seriesName: s.name,
        color: s.color,
        x,
        y,
        baselineY,
        radius: 4,
        formattedValue: formatChartValue(val, { ...cfg, unit: s.unit ?? cfg.unit }),
      };

      marks.push(point);
      segment.push(point);
    }

    if (segment.length) segments.push(segment);
    lines.push({
      seriesId: s.id,
      seriesName: s.name,
      color: s.color,
      fill: isArea,
      segments,
    });
  }

  const { referenceLines, referenceBand } = buildReferenceOverlays(yScale, cfg, false);

  return {
    type: cfg.type,
    mode: stacked ? "stacked" : "default",
    categories,
    numericX,
    xScale,
    yScale,
    zero: yScale.zeroY,
    series,
    allSeries,
    lines,
    marks,
    referenceLines,
    referenceBand,
    isEmpty: marks.length === 0,
  };
}

/**
 * Unified Geometry Dispatcher: routes any supported chart type through the single shared engine.
 */
export function computeChartGeometry(config = {}, state = {}) {
  const cfg = normalizeChartConfig(config);
  const hiddenSeries = state?.hiddenSeries instanceof Set ? state.hiddenSeries : new Set(state?.hiddenSeries ?? []);
  const width = finite(state?.width) && state.width > 0 ? state.width : cfg.width;
  const effectiveCfg = { ...cfg, width };
  const layout = resolveResponsiveLayout(width);

  let geometry;
  switch (effectiveCfg.type) {
    case "bar":
      geometry = computeBarGeometry(effectiveCfg, hiddenSeries);
      break;
    case "heatmap":
      geometry = computeHeatmapGeometry(effectiveCfg);
      break;
    case "scatter":
      geometry = computeScatterGeometry(effectiveCfg, hiddenSeries);
      break;
    case "histogram":
      geometry = computeHistogramBins(effectiveCfg);
      break;
    case "waterfall":
      geometry = computeWaterfallGeometry(effectiveCfg);
      break;
    case "treemap":
      geometry = computeTreemapGeometry(effectiveCfg, hiddenSeries);
      break;
    case "boxplot":
      geometry = computeBoxPlotGeometry(effectiveCfg, hiddenSeries);
      break;
    case "line":
    case "area":
      geometry = computeLineAreaGeometry(effectiveCfg, hiddenSeries);
      break;
    default:
      geometry = computeBarGeometry(effectiveCfg, hiddenSeries);
      break;
  }

  return {
    ...geometry,
    id: effectiveCfg.id,
    title: effectiveCfg.title,
    subtitle: effectiveCfg.subtitle,
    layout,
    hiddenSeries: [...hiddenSeries],
    inspectable: geometry.marks.map(m => m.index),
  };
}

/**
 * Unified pointer hit testing in normalized [0..1] surface coordinates.
 */
export function hitChart(geometry, fx, fy, width = 300, height = 200) {
  if (!geometry || !Array.isArray(geometry.marks) || !geometry.marks.length) return null;
  if (!finite(fx) || !finite(fy) || fx < 0 || fx > 1 || fy < 0 || fy > 1) return null;

  const marks = geometry.marks;

  if (geometry.type === "treemap" || geometry.type === "heatmap") {
    const direct = marks.find(
      m => fx >= m.x && fx <= m.x + m.w && fy >= m.y && fy <= m.y + m.h,
    );
    return direct ? direct.index : null;
  }

  if (geometry.type === "scatter") {
    let best = null;
    let bestDist = Infinity;
    for (const m of marks) {
      const dist = Math.hypot((fx - m.x) * width, (fy - m.y) * height);
      const threshold = Math.max(12, (m.radius ?? 5) + 6);
      if (dist <= threshold && dist < bestDist) {
        best = m.index;
        bestDist = dist;
      }
    }
    return best;
  }

  if (geometry.type === "line" || geometry.type === "area") {
    let best = null;
    let bestDist = Infinity;
    for (const m of marks) {
      const dx = Math.abs(fx - m.x) * width;
      const dy = Math.abs(fy - m.y) * height;
      const dist = Math.hypot(dx, dy * 0.5);
      if (dist < bestDist) {
        bestDist = dist;
        best = m.index;
      }
    }
    return best;
  }

  if (geometry.type === "boxplot") {
    const horizontal = geometry.orientation === "horizontal";
    const band = 1 / marks.length;
    const coord = horizontal ? fy : fx;
    const idx = clamp(Math.floor(coord / band), 0, marks.length - 1);
    return marks[idx]?.index ?? null;
  }

  // Bar, Histogram, Waterfall: direct rectangle hit first, then closest band/center fallback
  const direct = marks.find(
    m => fx >= m.x && fx <= m.x + Math.max(m.w, 0.01) && fy >= m.y && fy <= m.y + Math.max(m.h, 0.01),
  );
  if (direct) return direct.index;

  const horizontal = geometry.orientation === "horizontal";
  let best = null;
  let bestDist = Infinity;
  for (const m of marks) {
    const cx = m.x + m.w / 2;
    const cy = m.y + m.h / 2;
    const dist = horizontal
      ? Math.abs(fy - cy) * height + Math.abs(fx - cx) * width * 0.2
      : Math.abs(fx - cx) * width + Math.abs(fy - cy) * height * 0.2;
    if (dist < bestDist) {
      bestDist = dist;
      best = m.index;
    }
  }
  return best;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function rowsToCsv(columns, rows) {
  const header = columns.map(escapeCsvCell).join(",");
  const lines = rows.map(row => columns.map(col => escapeCsvCell(row[col])).join(","));
  return [header, ...lines].join("\n");
}

/**
 * Export chart data as RFC-4180 CSV or structured JSON.
 * Accepts a ChartController, a computed geometry object, or a raw chart config.
 */
export function exportChartData(source, format = "csv", options = {}) {
  const fmt = String(format ?? "csv").trim().toLowerCase();
  if (fmt !== "csv" && fmt !== "json") {
    throw new Error(`Unsupported export format "${format}". Use "csv" or "json".`);
  }

  const includeHidden = Boolean(options?.includeHidden);
  let cfg;
  let geometry;

  if (source && typeof source.computeGeometry === "function") {
    cfg = source.config;
    geometry = includeHidden
      ? computeChartGeometry(source.config, { hiddenSeries: new Set(), width: source.width })
      : source.computeGeometry();
  } else if (source && Array.isArray(source.marks) && CHART_TYPES.includes(source.type)) {
    cfg = normalizeChartConfig(source);
    geometry = source;
  } else {
    cfg = normalizeChartConfig(source ?? {});
    geometry = computeChartGeometry(cfg);
  }

  let columns = [];
  let rows = [];

  switch (geometry.type) {
    case "bar":
    case "line":
    case "area": {
      const seriesList = geometry.series ?? [];
      const xCol = cfg.xKey || "label";
      columns = [xCol, ...seriesList.map(s => s.id)];
      const rawData = Array.isArray(cfg.data) ? cfg.data : [];
      rows = rawData.map((item, idx) => {
        const row = { [xCol]: geometry.categories?.[idx] ?? item?.[xCol] ?? `#${idx + 1}` };
        for (const s of seriesList) {
          row[s.id] = finite(item?.[s.id]) ? item[s.id] : "";
        }
        return row;
      });
      break;
    }
    case "heatmap": {
      columns = ["x", "y", "value", "intensity"];
      rows = geometry.marks.map(m => ({
        x: m.xLabel,
        y: m.yLabel,
        value: m.value,
        intensity: m.intensity,
      }));
      break;
    }
    case "scatter": {
      columns = ["label", "series", "x", "y", "size"];
      rows = geometry.marks.map(m => ({
        label: m.label,
        series: m.seriesName,
        x: m.xValue,
        y: m.yValue,
        size: m.sizeValue ?? "",
      }));
      break;
    }
    case "histogram": {
      columns = ["bin", "x0", "x1", "count", "frequency"];
      rows = (geometry.bins ?? []).map(b => ({
        bin: b.label,
        x0: b.x0,
        x1: b.x1,
        count: b.count,
        frequency: b.frequency,
      }));
      break;
    }
    case "waterfall": {
      columns = ["label", "role", "value", "start", "end", "cumulative"];
      rows = geometry.marks.map(m => ({
        label: m.label,
        role: m.role,
        value: m.value,
        start: m.start,
        end: m.end,
        cumulative: m.cumulative,
      }));
      break;
    }
    case "treemap": {
      columns = ["label", "group", "value", "share"];
      rows = geometry.marks.map(m => ({
        label: m.label,
        group: m.group,
        value: m.value,
        share: m.share,
      }));
      break;
    }
    case "boxplot": {
      columns = ["label", "series", "count", "min", "whisker_low", "q1", "median", "q3", "whisker_high", "max", "mean", "outliers"];
      rows = geometry.marks.map(m => ({
        label: m.label,
        series: m.seriesName,
        count: m.stats.count ?? "",
        min: m.stats.min,
        whisker_low: m.stats.whiskerLow,
        q1: m.stats.q1,
        median: m.stats.median,
        q3: m.stats.q3,
        whisker_high: m.stats.whiskerHigh,
        max: m.stats.max,
        mean: m.stats.mean ?? "",
        outliers: m.stats.outliers.join(";"),
      }));
      break;
    }
    default: {
      columns = ["label", "value"];
      rows = geometry.marks.map(m => ({ label: m.label, value: m.value }));
      break;
    }
  }

  if (fmt === "json") {
    return JSON.stringify(
      {
        id: geometry.id ?? cfg.id,
        type: geometry.type,
        title: geometry.title ?? cfg.title,
        series: (geometry.series ?? []).map(s => ({ id: s.id, name: s.name, color: s.color })),
        columns,
        rows,
      },
      null,
      2,
    );
  }

  return rowsToCsv(columns, rows);
}

/**
 * Unified Pure-JS Analytical Chart Controller.
 * Manages configuration, responsive width, legend toggling, keyboard/pointer mark inspection,
 * geometry caching, tooltip readout, CSV/JSON export, and deterministic state snapshots.
 */
export class ChartController {
  constructor(config = null) {
    this.id = "chart";
    this.config = normalizeChartConfig({});
    this.hiddenSeries = new Set();
    this.hoveredIndex = null;
    this.selectedIndex = null;
    this.width = 600;
    this.plotWidth = 540;
    this.plotHeight = 220;
    this.expose = false;
    this.scope = null;
    this._geometryCache = null;
    if (config) {
      this.configure(config);
    }
  }

  init(config = {}) {
    this.configure(config);
    return this;
  }

  configure(config = {}) {
    const next = normalizeChartConfig(config);
    const sameId = this.id === next.id;
    this.id = next.id;
    this.config = next;
    this.width = next.width;
    this.expose = next.expose;
    this.scope = next.scope;
    if (!sameId) {
      this.hiddenSeries = new Set();
    }
    this._geometryCache = null;

    const geom = this.computeGeometry();
    const validIds = new Set((geom.allSeries ?? []).map(s => s.id));
    this.hiddenSeries = new Set([...this.hiddenSeries].filter(id => validIds.has(id)));
    if (this.hoveredIndex != null && !geom.marks[this.hoveredIndex]) this.hoveredIndex = null;
    if (this.selectedIndex != null && !geom.marks[this.selectedIndex]) this.selectedIndex = null;
    this._geometryCache = null;
    return this;
  }

  update(props = {}) {
    if (!props || typeof props !== "object") return this;
    if (props.action === "reset") {
      this.reset();
      return this;
    }
    if (props.action === "blur") {
      this.blur();
      return this;
    }
    return this.configure({ ...this.config, ...props });
  }

  reset() {
    this.hiddenSeries.clear();
    this.hoveredIndex = null;
    this.selectedIndex = null;
    this._geometryCache = null;
    return this;
  }

  setWidth(logicalWidth) {
    if (!finite(logicalWidth) || logicalWidth <= 0) return false;
    const prevTier = resolveResponsiveLayout(this.width).tier;
    const nextTier = resolveResponsiveLayout(logicalWidth).tier;
    if (Math.abs(this.width - logicalWidth) <= 0.5) return false;
    this.width = logicalWidth;
    if (prevTier !== nextTier) {
      this._geometryCache = null;
      return true;
    }
    return false;
  }

  get activeIndex() {
    return this.hoveredIndex ?? this.selectedIndex;
  }

  computeGeometry(overrides = null) {
    if (overrides && typeof overrides === "object") {
      return computeChartGeometry(
        { ...this.config, ...overrides },
        { hiddenSeries: this.hiddenSeries, width: overrides.width ?? this.width },
      );
    }
    if (!this._geometryCache) {
      this._geometryCache = computeChartGeometry(this.config, {
        hiddenSeries: this.hiddenSeries,
        width: this.width,
      });
    }
    return this._geometryCache;
  }

  // ---- Legend / Series Toggling ----

  isSeriesVisible(seriesId) {
    return !this.hiddenSeries.has(seriesId);
  }

  getVisibleSeries() {
    return this.computeGeometry().series;
  }

  toggleSeries(seriesId) {
    const geom = this.computeGeometry();
    const exists = (geom.allSeries ?? []).some(s => s.id === seriesId);
    if (!exists) return false;

    if (this.hiddenSeries.has(seriesId)) {
      this.hiddenSeries.delete(seriesId);
    } else {
      this.hiddenSeries.add(seriesId);
    }
    this._geometryCache = null;
    this.hoveredIndex = null;
    this.selectedIndex = null;
    const visible = !this.hiddenSeries.has(seriesId);
    this.config.onSeriesToggle?.(seriesId, visible);
    return visible;
  }

  setSeriesVisible(seriesId, visible) {
    const geom = this.computeGeometry();
    const exists = (geom.allSeries ?? []).some(s => s.id === seriesId);
    if (!exists) return false;
    const currentlyVisible = !this.hiddenSeries.has(seriesId);
    if (currentlyVisible === Boolean(visible)) return currentlyVisible;
    return this.toggleSeries(seriesId);
  }

  showAllSeries() {
    if (this.hiddenSeries.size === 0) return false;
    this.hiddenSeries.clear();
    this._geometryCache = null;
    return true;
  }

  // ---- Mark Inspection & Keyboard Navigation ----

  hoverMark(index) {
    const marks = this.computeGeometry().marks;
    if (index == null || !Number.isInteger(index) || index < 0 || index >= marks.length) {
      if (this.hoveredIndex === null) return null;
      this.hoveredIndex = null;
      this.config.onInspect?.(null);
      return null;
    }
    if (this.hoveredIndex !== index) {
      this.hoveredIndex = index;
      this.config.onInspect?.(marks[index]);
    }
    return marks[index];
  }

  inspectMark(index) {
    return this.hoverMark(index);
  }

  nextMark({ wrap = false } = {}) {
    const marks = this.computeGeometry().marks;
    if (!marks.length) return null;
    const current = this.activeIndex;
    let next;
    if (current == null) {
      next = 0;
    } else if (current + 1 < marks.length) {
      next = current + 1;
    } else {
      next = wrap ? 0 : marks.length - 1;
    }
    return this.hoverMark(next);
  }

  prevMark({ wrap = false } = {}) {
    const marks = this.computeGeometry().marks;
    if (!marks.length) return null;
    const current = this.activeIndex;
    let prev;
    if (current == null) {
      prev = marks.length - 1;
    } else if (current - 1 >= 0) {
      prev = current - 1;
    } else {
      prev = wrap ? marks.length - 1 : 0;
    }
    return this.hoverMark(prev);
  }

  firstMark() {
    const marks = this.computeGeometry().marks;
    return marks.length ? this.hoverMark(0) : null;
  }

  lastMark() {
    const marks = this.computeGeometry().marks;
    return marks.length ? this.hoverMark(marks.length - 1) : null;
  }

  selectMark(index = undefined) {
    const marks = this.computeGeometry().marks;
    if (!marks.length) {
      this.selectedIndex = null;
      return null;
    }
    const target = index === undefined ? (this.hoveredIndex ?? this.selectedIndex ?? 0) : index;
    if (target == null || !Number.isInteger(target) || target < 0 || target >= marks.length) {
      this.selectedIndex = null;
      this.config.onSelect?.(null);
      return null;
    }
    this.selectedIndex = target;
    this.config.onSelect?.(marks[target]);
    return marks[target];
  }

  toggleSelectMark(index = undefined) {
    const target = index === undefined ? this.activeIndex : index;
    if (target != null && this.selectedIndex === target) {
      this.selectedIndex = null;
      this.config.onSelect?.(null);
      return null;
    }
    return this.selectMark(target);
  }

  clearSelection() {
    const hadAny = this.selectedIndex !== null || this.hoveredIndex !== null;
    this.selectedIndex = null;
    this.hoveredIndex = null;
    if (hadAny) {
      this.config.onSelect?.(null);
      this.config.onInspect?.(null);
    }
    return hadAny;
  }

  blur() {
    if (this.hoveredIndex !== null) {
      this.hoveredIndex = null;
      this.config.onInspect?.(null);
    }
  }

  handleKey(rawKey) {
    const key = String(rawKey ?? "").toLowerCase();
    if (key === "arrowright" || key === "right" || key === "arrowdown" || key === "down") {
      this.nextMark();
      return true;
    }
    if (key === "arrowleft" || key === "left" || key === "arrowup" || key === "up") {
      this.prevMark();
      return true;
    }
    if (key === "home") {
      this.firstMark();
      return true;
    }
    if (key === "end") {
      this.lastMark();
      return true;
    }
    if (key === "enter" || key === " " || key === "space") {
      if (this.activeIndex != null) {
        this.toggleSelectMark(this.activeIndex);
      } else {
        this.selectMark(0);
      }
      return true;
    }
    if (key === "escape") {
      this.clearSelection();
      return true;
    }
    return false;
  }

  hitTest(fx, fy, width = this.plotWidth, height = this.plotHeight) {
    return hitChart(this.computeGeometry(), fx, fy, width, height);
  }

  getInspectedMark() {
    const geom = this.computeGeometry();
    return this.hoveredIndex != null ? geom.marks[this.hoveredIndex] ?? null : null;
  }

  getSelectedMark() {
    const geom = this.computeGeometry();
    return this.selectedIndex != null ? geom.marks[this.selectedIndex] ?? null : null;
  }

  getActiveMark() {
    const geom = this.computeGeometry();
    const idx = this.activeIndex;
    return idx != null ? geom.marks[idx] ?? null : null;
  }

  getTooltipData(index = this.activeIndex) {
    const geom = this.computeGeometry();
    if (index == null || !geom.marks[index]) return null;
    const mark = geom.marks[index];
    const cfg = this.config;
    const rows = [];

    switch (geom.type) {
      case "heatmap":
        rows.push({ label: "Cell", value: `${mark.xLabel} × ${mark.yLabel}`, color: mark.color });
        rows.push({ label: mark.seriesName, value: mark.formattedValue, color: mark.color });
        rows.push({ label: "Intensity", value: `${Math.round(mark.intensity * 100)}%`, color: "muted" });
        break;
      case "scatter":
        rows.push({ label: cfg.xLabel || cfg.xKey, value: formatChartValue(mark.xValue, { format: "number" }), color: "muted" });
        rows.push({ label: mark.seriesName, value: mark.formattedValue, color: mark.color });
        if (mark.sizeValue != null) {
          rows.push({ label: cfg.sizeKey, value: formatChartValue(mark.sizeValue, { format: "number" }), color: "muted" });
        }
        break;
      case "histogram":
        rows.push({ label: "Range", value: mark.label, color: "muted" });
        rows.push({ label: "Count", value: String(mark.count), color: mark.color });
        rows.push({ label: "Share", value: `${(mark.frequency * 100).toFixed(1)}%`, color: "muted" });
        break;
      case "waterfall":
        rows.push({ label: mark.seriesName, value: mark.formattedValue, color: mark.color });
        rows.push({ label: "Cumulative", value: formatChartValue(mark.cumulative, cfg), color: "foreground" });
        break;
      case "treemap":
        rows.push({ label: "Group", value: mark.group, color: mark.color });
        rows.push({ label: "Value", value: mark.formattedValue, color: "foreground" });
        rows.push({ label: "Share", value: `${(mark.share * 100).toFixed(1)}%`, color: "muted" });
        break;
      case "boxplot":
        rows.push({ label: "Max / High", value: formatChartValue(mark.stats.whiskerHigh, cfg), color: "muted" });
        rows.push({ label: "Q3 (75%)", value: formatChartValue(mark.stats.q3, cfg), color: mark.color });
        rows.push({ label: "Median", value: formatChartValue(mark.stats.median, cfg), color: "foreground" });
        rows.push({ label: "Q1 (25%)", value: formatChartValue(mark.stats.q1, cfg), color: mark.color });
        rows.push({ label: "Min / Low", value: formatChartValue(mark.stats.whiskerLow, cfg), color: "muted" });
        if (mark.stats.outliers.length) {
          rows.push({ label: "Outliers", value: String(mark.stats.outliers.length), color: "ansi1" });
        }
        break;
      default:
        rows.push({ label: mark.seriesName, value: mark.formattedValue, color: mark.color });
        break;
    }

    return {
      index: mark.index,
      title: mark.label,
      subtitle: geom.title || geom.type,
      rows,
      pinned: this.selectedIndex === mark.index,
      footer: this.selectedIndex === mark.index ? "Pinned · Esc to clear" : "Click or Enter to pin · ←/→ inspect",
    };
  }

  exportChartData(format = "csv", options = {}) {
    return exportChartData(this, format, options);
  }

  snapshot() {
    const geom = this.computeGeometry();
    const active = this.getActiveMark();
    return plainState({
      id: this.id,
      type: geom.type,
      mode: geom.mode ?? null,
      orientation: geom.orientation ?? "vertical",
      title: this.config.title,
      width: Math.round(this.width),
      layout_tier: geom.layout.tier,
      series_count: (geom.allSeries ?? []).length,
      visible_series: (geom.series ?? []).map(s => s.id),
      hidden_series: [...this.hiddenSeries],
      mark_count: geom.marks.length,
      hovered_index: this.hoveredIndex,
      selected_index: this.selectedIndex,
      active_mark: active
        ? {
            index: active.index,
            label: active.label,
            series_id: active.seriesId,
            value: active.value,
            formatted: active.formattedValue,
          }
        : null,
      is_empty: geom.isEmpty,
    });
  }

  close() {
    this.blur();
  }
}
