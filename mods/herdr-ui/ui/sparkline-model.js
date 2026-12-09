// Pure geometry shared by standalone sparklines and table cells. No host state.
const finite = Number.isFinite;
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
export const SPARKLINE_TYPES = ["line", "area", "column", "bar", "winLoss", "stackedColumn", "bullet", "pie", "donut", "boxPlot"];
const aliases = { "win-loss": "winLoss", tristate: "winLoss", stacked: "stackedColumn", boxplot: "boxPlot" };

export function quantile(sorted, fraction) {
  if (!sorted.length) return null;
  const index = (sorted.length - 1) * fraction, low = Math.floor(index);
  return sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low);
}

export function formatSparkValue(value, options = {}) {
  if (!finite(value)) return "No value";
  if (typeof options.formatValue === "function") return String(options.formatValue(value));
  if (options.valueFormat === "outcome") return value > 0 ? "Win" : value < 0 ? "Loss" : "Draw";
  if (options.valueFormat === "duration") {
    const rounded = Math.max(0, Math.round(value));
    return rounded >= 60 ? `${Math.floor(rounded / 60)}m ${rounded % 60}s` : `${rounded}s`;
  }
  const decimals = Number.isInteger(options.decimals) ? clamp(options.decimals, 0, 8) : (Number.isInteger(value) ? 0 : 1);
  return `${options.prefix ?? ""}${value.toFixed(decimals)}${options.suffix ?? options.unit ?? (options.valueFormat === "percent" ? "%" : "")}`;
}

export function sparklineModel(values = [], options = {}) {
  const requested = aliases[options.type] ?? options.type ?? (options.fill ? "area" : "line");
  const type = SPARKLINE_TYPES.includes(requested) ? requested : "line";
  const list = Array.isArray(values) ? values : [];
  let points = list.map((item, index) => {
    const object = item && !Array.isArray(item) && typeof item === "object";
    const raw = object ? item[options.valueKey ?? "value"] : item;
    const parts = Array.isArray(raw) ? raw.map(v => finite(v) ? v : null) : null;
    const value = parts ? (parts.some(finite) ? parts.reduce((s, v) => s + (v ?? 0), 0) : null) : finite(raw) ? raw : null;
    const rawX = object ? item[options.xKey ?? "x"] : index;
    return { index, value, parts, rawX: finite(rawX) ? rawX : index,
      label: String(options.labels?.[index] ?? (object ? item.label : null) ?? (options.xKey && finite(rawX) ? rawX : `Sample ${index + 1}`)) };
  });
  let box = null;
  if (type === "boxPlot") {
    const sorted = points.map(p => p.value).filter(finite).sort((a, b) => a - b);
    if (sorted.length) {
      const q1 = quantile(sorted, .25), median = quantile(sorted, .5), q3 = quantile(sorted, .75), iqr = q3 - q1;
      const inliers = sorted.filter(v => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr);
      box = { low: inliers[0], q1, median, q3, high: inliers[inliers.length - 1], outliers: sorted.filter(v => v < q1 - 1.5 * iqr || v > q3 + 1.5 * iqr) };
      points = [box.low, q1, median, q3, box.high, ...box.outliers].map((value, index) => ({ index, value, label: ["Lower whisker", "Lower quartile", "Median", "Upper quartile", "Upper whisker"][index] ?? "Outlier" }));
    }
  }
  if (type === "bullet") {
    const source = Array.isArray(values) ? { value: values[0], target: values[1], ranges: values.slice(2) } : (values ?? {});
    points = [{ label: "Actual", value: source.value }, { label: "Target", value: source.target }, ...(source.ranges ?? []).map((value, i) => ({ label: `Range ${i + 1}`, value }))]
      .map((p, index) => ({ ...p, index, value: finite(p.value) && p.value >= 0 ? p.value : null }));
  }
  if (type === "pie" || type === "donut") {
    const total = points.reduce((s, p) => s + (p.value > 0 ? p.value : 0), 0);
    let angle = -Math.PI / 2;
    points = points.map(p => { const fraction = total ? Math.max(0, p.value ?? 0) / total : 0, start = angle; angle += fraction * Math.PI * 2; return { ...p, value: p.value > 0 ? p.value : null, fraction, start, end: angle }; });
  }
  const numbers = points.flatMap(p => type === "stackedColumn" && p.parts ? [p.parts.reduce((s, v) => s + Math.max(0, v ?? 0), 0), p.parts.reduce((s, v) => s + Math.min(0, v ?? 0), 0)] : finite(p.value) ? [p.value] : []);
  const includesZero = ["bar", "column", "stackedColumn", "bullet"].includes(type);
  let low = numbers.length ? Math.min(...numbers, ...(includesZero ? [0] : [])) : 0;
  let high = numbers.length ? Math.max(...numbers, ...(includesZero ? [0] : [])) : 1;
  if (type === "winLoss") { low = -1; high = 1; }
  else if (options.domain?.length === 2 && finite(options.domain[0]) && finite(options.domain[1]) && options.domain[1] > options.domain[0]) [low, high] = options.domain;
  else if (low === high) { const pad = Math.max(1, Math.abs(low) * .05); low -= pad; high += pad; }
  else if (!includesZero) { const pad = (high - low) * .12; low -= pad; high += pad; }
  const position = v => clamp((v - low) / (high - low) * 100);
  const rawXs = points.map(p => p.rawX).filter(finite), firstX = Math.min(...rawXs), lastX = Math.max(...rawXs);
  points = points.map((p, i) => ({ ...p, x: type === "boxPlot" || type === "bullet" ? position(p.value) : lastX > firstX ? (p.rawX - firstX) / (lastX - firstX) * 100 : 50,
    y: finite(p.value) ? 100 - position(type === "winLoss" ? Math.sign(p.value) : p.value) : null }));
  const segments = []; let segment = [];
  for (const p of points) {
    if (!finite(p.value)) { if (segment.length) segments.push(segment); segment = []; }
    else segment.push(p);
  }
  if (segment.length) segments.push(segment);
  const known = points.filter(p => finite(p.value));
  return { type, points, segments, box, domain: [low, high], zero: 100 - position(0), position, known,
    last: known[known.length - 1] ?? null, min: known.reduce((a, p) => !a || p.value < a.value ? p : a, null), max: known.reduce((a, p) => !a || p.value > a.value ? p : a, null) };
}

export function hitSparkline(model, x, y = .5) {
  if (!model.known.length || !finite(x) || !finite(y)) return null;
  x = clamp(x, 0, 1); y = clamp(y, 0, 1);
  if (["pie", "donut"].includes(model.type)) {
    const dx = x - .5, dy = y - .5, radius = Math.hypot(dx, dy);
    if (radius > .49 || (model.type === "donut" && radius < .25)) return null;
    let angle = Math.atan2(dy, dx); if (angle < -Math.PI / 2) angle += Math.PI * 2;
    return model.points.find(p => p.fraction > 0 && angle >= p.start && angle <= p.end)?.index ?? null;
  }
  if (["bar", "column", "winLoss", "stackedColumn"].includes(model.type)) {
    const p = model.points[Math.min(model.points.length - 1, Math.floor((model.type === "bar" ? y : x) * model.points.length))];
    return finite(p?.value) ? p.index : null;
  }
  // Leave gaps empty rather than pretending they contain a measured sample.
  const candidates = ["boxPlot", "bullet"].includes(model.type) ? model.known : model.points;
  const point = candidates.reduce((a, p) => !a || Math.abs(p.x - x * 100) < Math.abs(a.x - x * 100) ? p : a, null);
  return finite(point?.value) ? point.index : null;
}

export function sparklineMetric(values, options = {}) {
  const known = sparklineModel(values, options).known.map(p => p.value);
  if (!known.length) return null;
  switch (options.sortBy) {
    case "sum": return known.reduce((s, v) => s + v, 0);
    case "mean": return known.reduce((s, v) => s + v, 0) / known.length;
    case "min": return Math.min(...known);
    case "max": return Math.max(...known);
    case "median": return quantile(known.slice().sort((a, b) => a - b), .5);
    default: return known[known.length - 1];
  }
}
