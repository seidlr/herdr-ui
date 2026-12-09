/**
 * Pure-JS Timeline / Gantt geometry, time-window zoom/pan, milestone layout,
 * status semantics, and keyboard inspection model.
 * Zero GPUI or Herdr host imports — runs directly in `node --test` and Herdr mods.
 */
import { plainState } from "./ui-state-model.js";

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export const TIMELINE_STATUSES = Object.freeze({
  running: { key: "running", label: "Running", themeToken: "working", fallbackToken: "ansi4", badgeVariant: "working", icon: "spinner" },
  done: { key: "done", label: "Done", themeToken: "done", fallbackToken: "ansi2", badgeVariant: "done", icon: "check" },
  failed: { key: "failed", label: "Failed", themeToken: "ansi1", fallbackToken: "blocked", badgeVariant: "error", icon: "close" },
  blocked: { key: "blocked", label: "Blocked", themeToken: "blocked", fallbackToken: "ansi1", badgeVariant: "blocked", icon: "alert" },
  queued: { key: "queued", label: "Queued", themeToken: "ansi4", fallbackToken: "muted", badgeVariant: "info", icon: "clock" },
  warning: { key: "warning", label: "Warning", themeToken: "ansi3", fallbackToken: "working", badgeVariant: "warning", icon: "alert" },
});

/**
 * Resolves metadata for a timeline status key (defaults cleanly to `queued` / neutral).
 */
export function getTimelineStatusMeta(status) {
  const key = String(status ?? "queued").trim().toLowerCase();
  if (TIMELINE_STATUSES[key]) return TIMELINE_STATUSES[key];
  if (key === "success" || key === "completed" || key === "passed") return TIMELINE_STATUSES.done;
  if (key === "error" || key === "crashed") return TIMELINE_STATUSES.failed;
  if (key === "working" || key === "active" || key === "in_progress") return TIMELINE_STATUSES.running;
  if (key === "pending" || key === "waiting") return TIMELINE_STATUSES.queued;
  if (key === "warn" || key === "degraded") return TIMELINE_STATUSES.warning;
  return {
    key: key || "neutral",
    label: key ? key.charAt(0).toUpperCase() + key.slice(1) : "Queued",
    themeToken: "muted",
    fallbackToken: "accent",
    badgeVariant: "neutral",
    icon: "circle",
  };
}

/**
 * Converts epoch ms, numeric strings, Date instances, or ISO timestamps to finite numbers.
 */
export function toEpochMs(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const num = Number(value);
    if (Number.isFinite(num)) return num;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Formats a duration in milliseconds into concise human-readable text.
 */
export function formatTimelineDuration(ms) {
  if (!Number.isFinite(ms)) return "—";
  const abs = Math.max(0, ms);
  if (abs < 1000) return `${Math.round(abs)}ms`;
  if (abs < 60_000) {
    const secs = abs / 1000;
    return secs >= 10 ? `${Math.round(secs)}s` : `${secs.toFixed(1)}s`;
  }
  if (abs < 3_600_000) {
    const totalSec = Math.round(abs / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return s > 0 ? `${m}m ${s}s` : `${m}m`;
  }
  const totalMin = Math.round(abs / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

/**
 * Formats a timestamp or relative offset for axis tick labels.
 */
export function formatTimelineTick(value, windowSpan, origin = 0) {
  if (!Number.isFinite(value)) return "";
  // Epoch ms timestamps (roughly after year 1973)
  if (Math.abs(value) > 1e11) {
    const d = new Date(value);
    if (windowSpan >= 48 * 3_600_000) {
      return d.toISOString().slice(5, 10); // MM-DD
    }
    if (windowSpan < 120_000) {
      return d.toISOString().slice(11, 19); // HH:MM:SS
    }
    return d.toISOString().slice(11, 16); // HH:MM
  }
  // Relative offsets (e.g., 0ms..60000ms)
  const rel = value - origin;
  if (Math.abs(rel) < 1e-6) return "0s";
  const sign = rel < 0 ? "-" : "+";
  return `${sign}${formatTimelineDuration(Math.abs(rel))}`;
}

/**
 * Normalizes an interval item (`start`, `end`, `laneId`, `status`, `label`).
 */
export function normalizeTimelineItem(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const start = toEpochMs(raw.start ?? raw.startAt ?? raw.from ?? raw.at);
  const endRaw = toEpochMs(raw.end ?? raw.endAt ?? raw.to);
  if (start == null && endRaw == null) return null;
  const s = start ?? endRaw;
  const e = endRaw != null ? Math.max(s, endRaw) : s;
  const isMilestone = raw.type === "milestone" || (raw.end == null && raw.endAt == null && raw.to == null && raw.at != null);
  return {
    ...raw,
    id: String(raw.id ?? `item-${index}`),
    label: String(raw.label ?? raw.name ?? raw.title ?? raw.id ?? `Item ${index + 1}`),
    laneId: String(raw.laneId ?? raw.trackId ?? raw.lane ?? raw.track ?? "default"),
    status: String(raw.status ?? "queued").toLowerCase(),
    start: s,
    end: e,
    at: isMilestone ? s : null,
    kind: isMilestone ? "milestone" : "interval",
  };
}

/**
 * Normalizes a milestone point-in-time marker.
 */
export function normalizeMilestone(raw, index = 0) {
  if (!raw || typeof raw !== "object") return null;
  const at = toEpochMs(raw.at ?? raw.time ?? raw.start ?? raw.timestamp);
  if (at == null) return null;
  return {
    ...raw,
    id: String(raw.id ?? `milestone-${index}`),
    label: String(raw.label ?? raw.name ?? raw.title ?? `Milestone ${index + 1}`),
    laneId: raw.laneId ?? raw.trackId ?? raw.lane ?? raw.track ?? null,
    status: String(raw.status ?? "done").toLowerCase(),
    at,
    start: at,
    end: at,
    kind: "milestone",
  };
}

/**
 * Computes overall time bounds across all items and milestones.
 * Applies optional symmetric padding (`paddingRatio`) when span > 0.
 */
export function computeTimeBounds(items = [], milestones = [], paddingRatio = 0) {
  let min = Infinity;
  let max = -Infinity;

  for (const raw of Array.isArray(items) ? items : []) {
    const item = raw?.kind ? raw : normalizeTimelineItem(raw);
    if (!item) continue;
    if (item.start < min) min = item.start;
    if (item.end > max) max = item.end;
  }

  for (const raw of Array.isArray(milestones) ? milestones : []) {
    const ms = raw?.kind === "milestone" ? raw : normalizeMilestone(raw);
    if (!ms) continue;
    if (ms.at < min) min = ms.at;
    if (ms.at > max) max = ms.at;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { min: 0, max: 60_000, span: 60_000, empty: true };
  }

  if (max <= min) {
    const half = 5000;
    return { min: min - half, max: max + half, span: half * 2, empty: false };
  }

  const rawSpan = max - min;
  const pad = paddingRatio > 0 ? rawSpan * paddingRatio : 0;
  return {
    min: min - pad,
    max: max + pad,
    span: rawSpan + pad * 2,
    empty: false,
  };
}

/**
 * Computes normalized bar geometry within `[windowStart, windowEnd]`.
 * Returns `{ leftPct, widthPct, rightPct, visible, clippedLeft, clippedRight, durationMs }`.
 */
export function computeBarGeometry(start, end, windowStart, windowEnd, options = {}) {
  const minWidthPct = Number.isFinite(options.minWidthPct) ? options.minWidthPct : 1.0;
  const s = Number(start);
  const e = Math.max(s, Number(end));
  const span = windowEnd - windowStart;

  if (!Number.isFinite(s) || !Number.isFinite(e) || !Number.isFinite(span) || span <= 0) {
    return {
      leftPct: 0,
      widthPct: 0,
      rightPct: 0,
      visible: false,
      clippedLeft: false,
      clippedRight: false,
      durationMs: 0,
    };
  }

  const durationMs = Math.max(0, e - s);
  if (e < windowStart || s > windowEnd) {
    return {
      leftPct: e < windowStart ? 0 : 100,
      widthPct: 0,
      rightPct: e < windowStart ? 0 : 100,
      visible: false,
      clippedLeft: e < windowStart,
      clippedRight: s > windowEnd,
      durationMs,
    };
  }

  const clippedLeft = s < windowStart;
  const clippedRight = e > windowEnd;
  const clampedStart = clamp(s, windowStart, windowEnd);
  const clampedEnd = clamp(e, windowStart, windowEnd);

  let leftPct = ((clampedStart - windowStart) / span) * 100;
  const rightPct = ((clampedEnd - windowStart) / span) * 100;
  let widthPct = Math.max(minWidthPct, rightPct - leftPct);

  if (leftPct + widthPct > 100) {
    leftPct = Math.max(0, 100 - widthPct);
    widthPct = Math.min(100, widthPct);
  }

  return {
    leftPct: Number(leftPct.toFixed(4)),
    widthPct: Number(widthPct.toFixed(4)),
    rightPct: Number(Math.min(100, leftPct + widthPct).toFixed(4)),
    visible: true,
    clippedLeft,
    clippedRight,
    durationMs,
  };
}

/**
 * Computes normalized point-in-time milestone geometry within `[windowStart, windowEnd]`.
 */
export function computeMilestoneGeometry(at, windowStart, windowEnd) {
  const t = Number(at);
  const span = windowEnd - windowStart;
  if (!Number.isFinite(t) || !Number.isFinite(span) || span <= 0) {
    return { leftPct: 0, visible: false, at: t };
  }
  const visible = t >= windowStart && t <= windowEnd;
  const leftPct = clamp(((t - windowStart) / span) * 100, 0, 100);
  return {
    leftPct: Number(leftPct.toFixed(4)),
    visible,
    at: t,
  };
}

/**
 * Computes evenly spaced axis ticks across `[windowStart, windowEnd]`.
 */
export function computeTimeTicks(windowStart, windowEnd, count = 5, origin = windowStart) {
  const n = Math.max(2, Math.floor(Number(count) || 5));
  const span = windowEnd - windowStart;
  if (!Number.isFinite(span) || span <= 0) return [];
  const ticks = [];
  for (let i = 0; i < n; i++) {
    const frac = i / (n - 1);
    const value = windowStart + frac * span;
    ticks.push({
      value,
      pct: Number((frac * 100).toFixed(4)),
      label: formatTimelineTick(value, span, origin),
    });
  }
  return ticks;
}

/**
 * Zooms a `[start, end]` window around `anchorFraction` (`0..1`).
 * `factor < 1` zooms in; `factor > 1` zooms out (clamped to `bounds`).
 */
export function zoomWindow(windowRange, bounds, factor, anchorFraction = 0.5, minSpan = 100) {
  const bMin = bounds.min;
  const bMax = bounds.max;
  const maxSpan = Math.max(minSpan, bMax - bMin);
  const [curStart, curEnd] = Array.isArray(windowRange) && windowRange.length === 2
    ? windowRange
    : [bMin, bMax];
  const curSpan = Math.max(minSpan, curEnd - curStart);
  const anchor = clamp(anchorFraction, 0, 1);
  const focusTime = curStart + curSpan * anchor;

  const nextSpan = clamp(curSpan * factor, Math.min(minSpan, maxSpan), maxSpan);
  let nextStart = focusTime - nextSpan * anchor;
  let nextEnd = nextStart + nextSpan;

  if (nextStart < bMin) {
    nextStart = bMin;
    nextEnd = Math.min(bMax, bMin + nextSpan);
  }
  if (nextEnd > bMax) {
    nextEnd = bMax;
    nextStart = Math.max(bMin, bMax - nextSpan);
  }

  return [nextStart, nextEnd];
}

/**
 * Pans a `[start, end]` window by `deltaFraction * currentSpan`, clamped within `bounds`.
 */
export function panWindow(windowRange, bounds, deltaFraction) {
  const bMin = bounds.min;
  const bMax = bounds.max;
  const [curStart, curEnd] = Array.isArray(windowRange) && windowRange.length === 2
    ? windowRange
    : [bMin, bMax];
  const span = Math.max(0, curEnd - curStart);
  if (span >= bMax - bMin) return [bMin, bMax];

  const shift = span * (Number(deltaFraction) || 0);
  let nextStart = curStart + shift;
  let nextEnd = curEnd + shift;

  if (nextStart < bMin) {
    nextStart = bMin;
    nextEnd = bMin + span;
  } else if (nextEnd > bMax) {
    nextEnd = bMax;
    nextStart = bMax - span;
  }
  return [nextStart, nextEnd];
}

/**
 * Normalizes keys from GPUI and DOM events for timeline navigation.
 */
export function normalizeTimelineKey(key) {
  const raw = String(key ?? "");
  switch (raw) {
    case "ArrowRight":
    case "right":
      return "right";
    case "ArrowLeft":
    case "left":
      return "left";
    case "ArrowDown":
    case "down":
      return "down";
    case "ArrowUp":
    case "up":
      return "up";
    case "Home":
    case "home":
      return "home";
    case "End":
    case "end":
      return "end";
    case "Enter":
    case "enter":
      return "enter";
    case " ":
    case "Space":
    case "space":
      return "space";
    case "Escape":
    case "escape":
      return "escape";
    default:
      return raw;
  }
}

/**
 * Pure-JS Timeline / Gantt state and layout controller model.
 */
export class TimelineGanttModel {
  constructor(options = {}) {
    this.id = options.id ?? "timeline-gantt";
    this.compactBreakpoint = Number.isFinite(options.compactBreakpoint) ? options.compactBreakpoint : 420;
    this.containerWidth = Number.isFinite(options.containerWidth) ? options.containerWidth : 640;
    this.minSpan = Number.isFinite(options.minSpan) ? options.minSpan : 100;
    this.statusFilter = options.statusFilter ?? "all";
    this.hoveredId = options.hoveredId ?? null;
    this.selectedId = options.selectedId ?? null;

    this.tracks = [];
    this.items = [];
    this.milestones = [];
    this.bounds = { min: 0, max: 60_000, span: 60_000, empty: true };
    this.window = [0, 60_000];

    this.setData({
      tracks: options.tracks ?? options.lanes ?? [],
      items: options.items ?? [],
      milestones: options.milestones ?? [],
    });

    if (Array.isArray(options.window) && options.window.length === 2) {
      this.setWindow(options.window[0], options.window[1]);
    }
  }

  setData({ tracks, lanes, items, milestones } = {}) {
    const rawTracks = Array.isArray(tracks) ? tracks : (Array.isArray(lanes) ? lanes : this.tracks);
    this.tracks = rawTracks.map((tr, i) =>
      typeof tr === "string"
        ? { id: tr, label: tr }
        : { ...tr, id: String(tr?.id ?? `lane-${i}`), label: String(tr?.label ?? tr?.name ?? tr?.id ?? `Lane ${i + 1}`) },
    );

    const normalizedItems = (Array.isArray(items) ? items : this.items)
      .map((item, i) => normalizeTimelineItem(item, i))
      .filter(Boolean);

    const inlineMilestones = normalizedItems.filter(item => item.kind === "milestone");
    this.items = normalizedItems.filter(item => item.kind === "interval");

    const explicitMilestones = (Array.isArray(milestones) ? milestones : [])
      .map((m, i) => normalizeMilestone(m, i))
      .filter(Boolean);
    this.milestones = [...inlineMilestones, ...explicitMilestones];

    this.bounds = computeTimeBounds(this.items, this.milestones, 0);
    this.window = [this.bounds.min, this.bounds.max];

    const allIds = new Set([...this.items.map(i => i.id), ...this.milestones.map(m => m.id)]);
    if (this.hoveredId && !allIds.has(this.hoveredId)) this.hoveredId = null;
    if (this.selectedId && !allIds.has(this.selectedId)) this.selectedId = null;
    return this;
  }

  setWidth(width) {
    if (Number.isFinite(width) && width > 0) this.containerWidth = width;
    return this;
  }

  setStatusFilter(status) {
    this.statusFilter = status ?? "all";
    return this;
  }

  setWindow(start, end) {
    const s = toEpochMs(start);
    const e = toEpochMs(end);
    if (s == null || e == null || e <= s) return this.window;
    const clampedStart = clamp(s, this.bounds.min, this.bounds.max);
    const clampedEnd = clamp(e, clampedStart + Math.min(this.minSpan, this.bounds.span), this.bounds.max);
    this.window = [clampedStart, clampedEnd];
    return this.window;
  }

  fitAll() {
    this.window = [this.bounds.min, this.bounds.max];
    return this.window;
  }

  zoomIn(factor = 0.65, anchorFraction = 0.5) {
    this.window = zoomWindow(this.window, this.bounds, factor, anchorFraction, this.minSpan);
    return this.window;
  }

  zoomOut(factor = 1 / 0.65, anchorFraction = 0.5) {
    this.window = zoomWindow(this.window, this.bounds, factor, anchorFraction, this.minSpan);
    return this.window;
  }

  pan(deltaFraction = 0.2) {
    this.window = panWindow(this.window, this.bounds, deltaFraction);
    return this.window;
  }

  zoomLevel() {
    const curSpan = Math.max(1e-6, this.window[1] - this.window[0]);
    const fullSpan = Math.max(1e-6, this.bounds.span);
    return Number((fullSpan / curSpan).toFixed(2));
  }

  _orderedEntries() {
    const layout = this.layout();
    return layout.entries;
  }

  setHover(id) {
    this.hoveredId = id ?? null;
    return this.hoveredId;
  }

  selectItem(id) {
    if (id == null) {
      this.selectedId = null;
      return null;
    }
    const entries = this._orderedEntries();
    const match = entries.find(e => e.id === id);
    if (!match) return null;
    this.selectedId = match.id;
    this.hoveredId = match.id;
    return match;
  }

  nextItem() {
    const entries = this._orderedEntries();
    if (!entries.length) return null;
    const currentId = this.hoveredId ?? this.selectedId;
    const idx = entries.findIndex(e => e.id === currentId);
    const nextIdx = idx < 0 ? 0 : (idx + 1) % entries.length;
    this.hoveredId = entries[nextIdx].id;
    return entries[nextIdx];
  }

  prevItem() {
    const entries = this._orderedEntries();
    if (!entries.length) return null;
    const currentId = this.hoveredId ?? this.selectedId;
    const idx = entries.findIndex(e => e.id === currentId);
    const prevIdx = idx < 0 ? entries.length - 1 : (idx - 1 + entries.length) % entries.length;
    this.hoveredId = entries[prevIdx].id;
    return entries[prevIdx];
  }

  firstItem() {
    const entries = this._orderedEntries();
    if (!entries.length) return null;
    this.hoveredId = entries[0].id;
    return entries[0];
  }

  lastItem() {
    const entries = this._orderedEntries();
    if (!entries.length) return null;
    this.hoveredId = entries[entries.length - 1].id;
    return entries[entries.length - 1];
  }

  handleKey(key) {
    const k = normalizeTimelineKey(key);
    if (k === "right" || k === "down") {
      const entry = this.nextItem();
      return { handled: true, action: "next_item", entry };
    }
    if (k === "left" || k === "up") {
      const entry = this.prevItem();
      return { handled: true, action: "prev_item", entry };
    }
    if (k === "home") {
      const entry = this.firstItem();
      return { handled: true, action: "first_item", entry };
    }
    if (k === "end") {
      const entry = this.lastItem();
      return { handled: true, action: "last_item", entry };
    }
    if (k === "enter" || k === "space") {
      const targetId = this.hoveredId ?? this.selectedId ?? this._orderedEntries()[0]?.id ?? null;
      const entry = targetId ? this.selectItem(targetId) : null;
      return { handled: true, action: "select_item", entry };
    }
    if (k === "escape") {
      this.hoveredId = null;
      this.selectedId = null;
      return { handled: true, action: "clear", entry: null };
    }
    if (k === "+" || k === "=") {
      this.zoomIn();
      return { handled: true, action: "zoom_in", window: this.window };
    }
    if (k === "-" || k === "_") {
      this.zoomOut();
      return { handled: true, action: "zoom_out", window: this.window };
    }
    if (k === "0") {
      this.fitAll();
      return { handled: true, action: "fit_all", window: this.window };
    }
    return { handled: false, action: null, entry: null };
  }

  layout() {
    const [wStart, wEnd] = this.window;
    const compact = this.containerWidth <= this.compactBreakpoint;
    const statusFilter = this.statusFilter && this.statusFilter !== "all"
      ? String(this.statusFilter).toLowerCase()
      : null;

    const filteredItems = statusFilter
      ? this.items.filter(item => item.status === statusFilter)
      : this.items;
    const filteredMilestones = statusFilter
      ? this.milestones.filter(ms => ms.status === statusFilter)
      : this.milestones;

    // Build ordered lane list (declared tracks + any undeclared lanes referenced by items)
    const laneMap = new Map();
    for (const track of this.tracks) {
      laneMap.set(track.id, {
        ...track,
        bars: [],
        milestones: [],
      });
    }
    for (const item of filteredItems) {
      if (!laneMap.has(item.laneId)) {
        laneMap.set(item.laneId, {
          id: item.laneId,
          label: item.laneLabel ?? item.laneId,
          bars: [],
          milestones: [],
        });
      }
    }

    const globalMilestones = [];
    for (const item of filteredItems) {
      const geom = computeBarGeometry(item.start, item.end, wStart, wEnd);
      const lane = laneMap.get(item.laneId);
      lane.bars.push({
        ...item,
        statusMeta: getTimelineStatusMeta(item.status),
        geometry: geom,
      });
    }

    for (const ms of filteredMilestones) {
      const geom = computeMilestoneGeometry(ms.at, wStart, wEnd);
      const enriched = {
        ...ms,
        statusMeta: getTimelineStatusMeta(ms.status),
        geometry: geom,
      };
      if (ms.laneId && laneMap.has(ms.laneId)) {
        laneMap.get(ms.laneId).milestones.push(enriched);
      } else {
        globalMilestones.push(enriched);
      }
    }

    const lanes = [...laneMap.values()].map(lane => {
      lane.bars.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
      lane.milestones.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
      return lane;
    });
    globalMilestones.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));

    const entries = [];
    for (const lane of lanes) {
      for (const bar of lane.bars) entries.push(bar);
      for (const ms of lane.milestones) entries.push(ms);
    }
    for (const ms of globalMilestones) entries.push(ms);

    const ticks = computeTimeTicks(wStart, wEnd, compact ? 3 : 5, this.bounds.min);
    const inspectedId = this.hoveredId ?? this.selectedId;
    const inspectedEntry = inspectedId ? entries.find(e => e.id === inspectedId) ?? null : null;
    const selectedEntry = this.selectedId ? entries.find(e => e.id === this.selectedId) ?? null : null;

    return {
      compact,
      window: [wStart, wEnd],
      bounds: this.bounds,
      zoomLevel: this.zoomLevel(),
      ticks,
      lanes,
      globalMilestones,
      entries,
      inspectedEntry,
      selectedEntry,
    };
  }

  snapshot() {
    const view = this.layout();
    const visibleBarCount = view.lanes.reduce(
      (sum, lane) => sum + lane.bars.filter(b => b.geometry.visible).length,
      0,
    );
    const visibleMilestoneCount =
      view.globalMilestones.filter(m => m.geometry.visible).length +
      view.lanes.reduce((sum, lane) => sum + lane.milestones.filter(m => m.geometry.visible).length, 0);

    return plainState({
      id: this.id,
      compact: view.compact,
      lane_count: view.lanes.length,
      item_count: this.items.length,
      milestone_count: this.milestones.length,
      visible_bar_count: visibleBarCount,
      visible_milestone_count: visibleMilestoneCount,
      status_filter: this.statusFilter,
      window: view.window,
      bounds: [view.bounds.min, view.bounds.max],
      zoom_level: view.zoomLevel,
      hovered_id: this.hoveredId,
      selected_id: this.selectedId,
      inspected_item: view.inspectedEntry
        ? {
            id: view.inspectedEntry.id,
            kind: view.inspectedEntry.kind,
            label: view.inspectedEntry.label,
            lane_id: view.inspectedEntry.laneId,
            status: view.inspectedEntry.status,
            start: view.inspectedEntry.start,
            end: view.inspectedEntry.end,
          }
        : null,
    });
  }
}
