// Pure-JS model for MasterDetail (zero GPUI/Herdr imports; directly testable in node --test).
import { plainState } from "./ui-state-model.js";

export const DEFAULT_SPLIT_BREAKPOINT = 640;
export const DEFAULT_SPLIT_RATIO = 0.44;
export const MIN_SPLIT_RATIO = 0.25;
export const MAX_SPLIT_RATIO = 0.75;
export const DETAIL_FIELD_TYPES = Object.freeze([
  "text",
  "badge",
  "code",
  "kv",
  "metric",
  "list",
  "link",
]);

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Resolve responsive layout mode from container logical width.
 * Side-by-side split pane above breakpoint (>640px by default); stacked/drill-in at or below.
 */
export function resolveLayoutMode(width, breakpoint = DEFAULT_SPLIT_BREAKPOINT) {
  const bp = Number.isFinite(breakpoint) && breakpoint > 0 ? breakpoint : DEFAULT_SPLIT_BREAKPOINT;
  if (!Number.isFinite(width)) return "stacked";
  return width > bp ? "split" : "stacked";
}

/**
 * Compute concrete split widths for split vs. stacked modes.
 */
export function resolveSplitLayout(
  width,
  ratio = DEFAULT_SPLIT_RATIO,
  { breakpoint = DEFAULT_SPLIT_BREAKPOINT, minMaster = 180, minDetail = 200, gap = 12 } = {},
) {
  const safeRatio = clamp(Number.isFinite(ratio) ? ratio : DEFAULT_SPLIT_RATIO, MIN_SPLIT_RATIO, MAX_SPLIT_RATIO);
  const mode = resolveLayoutMode(width, breakpoint);
  if (mode !== "split") {
    const full = Number.isFinite(width) && width > 0 ? Math.round(width) : 420;
    return { mode, ratio: safeRatio, masterWidth: full, detailWidth: full };
  }
  const available = Math.max(minMaster + minDetail, width - gap);
  const rawMaster = Math.round(available * safeRatio);
  const masterWidth = clamp(rawMaster, minMaster, Math.max(minMaster, available - minDetail));
  const detailWidth = Math.max(minDetail, Math.round(available - masterWidth));
  return { mode, ratio: safeRatio, masterWidth, detailWidth };
}

/**
 * Normalize DOM and GPUI key strings or keyboard events into canonical lowercase tokens.
 */
export function normalizeKey(input) {
  const raw = typeof input === "string" ? input : input?.key;
  if (typeof raw !== "string") return "";
  switch (raw.toLowerCase()) {
    case "arrowdown":
    case "down":
      return "down";
    case "arrowup":
    case "up":
      return "up";
    case "arrowleft":
    case "left":
      return "left";
    case "arrowright":
    case "right":
      return "right";
    case "enter":
    case "return":
      return "enter";
    case " ":
    case "space":
    case "spacebar":
      return "space";
    case "escape":
    case "esc":
      return "escape";
    case "home":
      return "home";
    case "end":
      return "end";
    default:
      return raw.toLowerCase();
  }
}

/**
 * Safe nested property lookup supporting dotted paths (e.g. "meta.region").
 */
export function getFieldValue(record, key) {
  if (!record || typeof record !== "object" || !key) return undefined;
  if (Object.prototype.hasOwnProperty.call(record, key)) return record[key];
  const parts = String(key).split(".");
  let current = record;
  for (const part of parts) {
    if (!part || FORBIDDEN_KEYS.has(part)) return undefined;
    if (current == null || typeof current !== "object") return undefined;
    current = current[part];
  }
  return current;
}

/**
 * Normalize detail field definitions into canonical descriptors.
 */
export function normalizeDetailFields(fields = []) {
  if (!Array.isArray(fields)) return [];
  return fields
    .filter(item => item != null)
    .map((raw, index) => {
      if (typeof raw === "string") {
        return {
          key: raw,
          label: humanizeKey(raw),
          type: "text",
          mono: false,
          tone: null,
          language: "",
          copyable: true,
          unit: "",
          comparisonKey: null,
          badgeKey: null,
          hrefKey: null,
          empty: "—",
          hideEmpty: false,
          formatter: null,
          onClick: null,
        };
      }
      const key = String(raw.key ?? `field-${index}`);
      const type = DETAIL_FIELD_TYPES.includes(raw.type) ? raw.type : "text";
      return {
        key,
        label: raw.label != null ? String(raw.label) : humanizeKey(key),
        type,
        mono: Boolean(raw.mono),
        tone: raw.tone ?? null,
        language: raw.language ?? "",
        copyable: raw.copyable !== false,
        unit: raw.unit ?? "",
        comparisonKey: raw.comparisonKey ?? raw.comparison_key ?? null,
        badgeKey: raw.badgeKey ?? raw.badge_key ?? null,
        hrefKey: raw.hrefKey ?? raw.href_key ?? null,
        empty: raw.empty ?? "—",
        hideEmpty: Boolean(raw.hideEmpty ?? raw.hide_empty),
        formatter: typeof raw.formatter === "function" ? raw.formatter : null,
        onClick: typeof raw.onClick === "function" ? raw.onClick : null,
      };
    });
}

function humanizeKey(key) {
  return String(key ?? "")
    .replace(/[_.-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, char => char.toUpperCase())
    .trim();
}

function inferStatusTone(value) {
  const key = String(value ?? "").trim().toLowerCase();
  if (["success", "passed", "ok", "healthy", "active", "ready", "done", "completed", "merged"].includes(key)) {
    return "success";
  }
  if (["failed", "error", "down", "critical", "rejected", "blocked"].includes(key)) {
    return "error";
  }
  if (["warning", "degraded", "paused", "stale"].includes(key)) {
    return "warning";
  }
  if (["running", "working", "in_progress", "building", "syncing"].includes(key)) {
    return "working";
  }
  if (["info", "queued", "scheduled", "open", "pending"].includes(key)) {
    return "info";
  }
  return "neutral";
}

function normalizeKvEntries(value) {
  if (Array.isArray(value)) {
    return value.map(item => {
      if (Array.isArray(item)) return { label: String(item[0] ?? ""), value: item[1] };
      if (item && typeof item === "object") {
        return {
          label: String(item.label ?? item.key ?? ""),
          value: item.value ?? "—",
          tone: item.tone ?? null,
          mono: Boolean(item.mono),
        };
      }
      return { label: String(item ?? ""), value: "—" };
    });
  }
  if (value && typeof value === "object") {
    return Object.entries(value)
      .filter(([k]) => !FORBIDDEN_KEYS.has(k))
      .map(([k, v]) => ({
        label: humanizeKey(k),
        value: v == null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v),
      }));
  }
  return [];
}

function normalizeListItems(value) {
  if (!Array.isArray(value)) {
    return value == null || value === "" ? [] : [{ label: String(value), badge: null, tone: null }];
  }
  return value.map(item => {
    if (item && typeof item === "object") {
      return {
        label: String(item.label ?? item.title ?? item.name ?? item.value ?? ""),
        detail: item.detail ?? item.description ?? item.subtitle ?? "",
        badge: item.badge ?? item.status ?? null,
        tone: item.tone ?? (item.status ? inferStatusTone(item.status) : null),
      };
    }
    return { label: String(item ?? ""), detail: "", badge: null, tone: null };
  });
}

function normalizeLinkValue(value, record, field) {
  if (value && typeof value === "object") {
    return {
      linkLabel: String(value.label ?? value.title ?? value.href ?? value.url ?? field.empty),
      href: String(value.href ?? value.url ?? value.target ?? ""),
      description: value.description ?? "",
      tone: value.tone ?? field.tone ?? "info",
    };
  }
  const href = field.hrefKey ? getFieldValue(record, field.hrefKey) : value;
  return {
    linkLabel: value == null || value === "" ? field.empty : String(value),
    href: href == null ? "" : String(href),
    description: "",
    tone: field.tone ?? "info",
  };
}

/**
 * Project a selected record into typed detail field descriptors ready for rendering or inspection.
 */
export function projectDetail(record, spec = {}) {
  if (!record || typeof record !== "object") return null;
  const idKey = spec.idKey ?? spec.id_key ?? "id";
  const titleKey = spec.titleField ?? spec.title_field ?? spec.titleKey ?? "title";
  const subtitleKey = spec.subtitleField ?? spec.subtitle_field ?? spec.subtitleKey ?? "subtitle";
  const statusKey = spec.statusField ?? spec.status_field ?? spec.statusKey ?? "status";

  const rawTitle = getFieldValue(record, titleKey) ?? record.name ?? getFieldValue(record, idKey);
  const rawSubtitle = getFieldValue(record, subtitleKey);
  const rawStatus = getFieldValue(record, statusKey);

  const normalizedFields = normalizeDetailFields(spec.fields ?? []);
  const projected = [];

  for (const field of normalizedFields) {
    const rawValue = getFieldValue(record, field.key);
    const formatted = field.formatter ? field.formatter(rawValue, record) : rawValue;
    const isEmpty =
      formatted === undefined ||
      formatted === null ||
      formatted === "" ||
      (Array.isArray(formatted) && formatted.length === 0);

    if (isEmpty && field.hideEmpty) continue;

    switch (field.type) {
      case "badge": {
        const val =
          formatted && typeof formatted === "object"
            ? String(formatted.label ?? formatted.value ?? field.empty)
            : isEmpty
              ? field.empty
              : String(formatted);
        const variant =
          (formatted && typeof formatted === "object" ? formatted.variant ?? formatted.tone : null) ??
          field.tone ??
          inferStatusTone(val);
        projected.push({ ...field, value: val, variant, dot: true, isEmpty });
        break;
      }
      case "code": {
        const code =
          formatted == null
            ? ""
            : typeof formatted === "string"
              ? formatted
              : JSON.stringify(formatted, null, 2);
        projected.push({ ...field, code, isEmpty: code.length === 0 });
        break;
      }
      case "kv": {
        const entries = normalizeKvEntries(formatted);
        projected.push({ ...field, entries, isEmpty: entries.length === 0 });
        break;
      }
      case "metric": {
        const metricObj = formatted && typeof formatted === "object" ? formatted : null;
        const baseValue = metricObj ? metricObj.value : formatted;
        const displayValue =
          baseValue === undefined || baseValue === null || baseValue === ""
            ? field.empty
            : `${baseValue}${field.unit ?? ""}`;
        const comparison =
          metricObj?.comparison ??
          metricObj?.delta ??
          (field.comparisonKey ? getFieldValue(record, field.comparisonKey) : "") ??
          "";
        const badge =
          metricObj?.badge ??
          (field.badgeKey ? getFieldValue(record, field.badgeKey) : null) ??
          null;
        const tone = metricObj?.tone ?? field.tone ?? null;
        projected.push({
          ...field,
          displayValue,
          rawValue: baseValue,
          comparison: comparison == null ? "" : String(comparison),
          badge,
          tone,
          isEmpty,
        });
        break;
      }
      case "list": {
        const items = normalizeListItems(formatted);
        projected.push({ ...field, items, isEmpty: items.length === 0 });
        break;
      }
      case "link": {
        const link = normalizeLinkValue(formatted, record, field);
        projected.push({ ...field, ...link, isEmpty: !link.href && isEmpty });
        break;
      }
      case "text":
      default: {
        const displayValue = isEmpty
          ? field.empty
          : typeof formatted === "object"
            ? JSON.stringify(formatted)
            : String(formatted);
        projected.push({ ...field, type: "text", value: displayValue, isEmpty });
        break;
      }
    }
  }

  return {
    id: getFieldValue(record, idKey) != null ? String(getFieldValue(record, idKey)) : "",
    title: rawTitle != null && rawTitle !== "" ? String(rawTitle) : "Untitled",
    subtitle: rawSubtitle != null && rawSubtitle !== "" ? String(rawSubtitle) : "",
    status: rawStatus != null && rawStatus !== "" ? String(rawStatus) : null,
    statusTone: rawStatus != null && rawStatus !== "" ? inferStatusTone(rawStatus) : "neutral",
    fields: projected,
  };
}

/**
 * Filter and sort master records deterministically.
 */
export function filterSortMasterRecords(
  records = [],
  {
    query = "",
    searchKeys = [],
    statusFilter = "all",
    statusKey = "status",
    idKey = "id",
    titleKey = "title",
    subtitleKey = "subtitle",
    sort = null,
  } = {},
) {
  const list = Array.isArray(records) ? records : [];
  const terms = String(query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  const effectiveSearchKeys = [
    ...new Set([
      ...(Array.isArray(searchKeys) ? searchKeys : []),
      titleKey,
      "name",
      subtitleKey,
      statusKey,
      idKey,
    ]),
  ].filter(Boolean);

  const filtered = list
    .map((record, index) => ({ record, index }))
    .filter(({ record }) => {
      if (!record || typeof record !== "object") return false;
      if (statusFilter != null && statusFilter !== "all" && statusFilter !== "") {
        const recStatus = getFieldValue(record, statusKey);
        if (String(recStatus ?? "").toLowerCase() !== String(statusFilter).toLowerCase()) {
          return false;
        }
      }
      if (!terms.length) return true;
      const haystack = effectiveSearchKeys
        .map(key => {
          const v = getFieldValue(record, key);
          if (v == null) return "";
          if (Array.isArray(v)) return v.join(" ");
          if (typeof v === "object") return JSON.stringify(v);
          return String(v);
        })
        .join(" ")
        .toLowerCase();
      return terms.every(term => haystack.includes(term));
    });

  const sortKey = sort?.key;
  const direction = sort?.direction === "desc" ? "desc" : "asc";
  if (sortKey) {
    filtered.sort((a, b) => {
      const left = getFieldValue(a.record, sortKey);
      const right = getFieldValue(b.record, sortKey);
      if (left == null && right != null) return 1;
      if (right == null && left != null) return -1;
      let cmp = 0;
      if (left != null && right != null) {
        if (typeof left === "number" && typeof right === "number" && Number.isFinite(left) && Number.isFinite(right)) {
          cmp = left - right;
        } else {
          cmp = String(left).toLowerCase().localeCompare(String(right).toLowerCase());
        }
      }
      return (direction === "desc" ? -cmp : cmp) || a.index - b.index;
    });
  }

  return filtered.map(entry => entry.record);
}

/**
 * Pure-JS state model for MasterDetail.
 * Handles responsive split/stacked mode, filtering, sorting, selection,
 * keyboard navigation, optional LinkBus sync, and deterministic snapshots.
 */
export class MasterDetailModel {
  constructor(options = {}) {
    this.id = String(options.id ?? "master-detail");
    this.idKey = options.idKey ?? options.id_key ?? "id";
    this.titleKey =
      options.detail?.title_field ??
      options.detail?.titleField ??
      options.titleKey ??
      options.titleField ??
      "title";
    this.subtitleKey =
      options.detail?.subtitle_field ??
      options.detail?.subtitleField ??
      options.subtitleKey ??
      options.subtitleField ??
      "subtitle";
    this.statusKey =
      options.detail?.status_field ??
      options.detail?.statusField ??
      options.statusKey ??
      options.statusField ??
      "status";

    this.fields = normalizeDetailFields(options.fields ?? options.detail?.fields ?? []);
    this.searchKeys = Array.isArray(options.searchKeys ?? options.search_keys)
      ? [...(options.searchKeys ?? options.search_keys)]
      : this.fields.map(f => f.key);

    this.records = Array.isArray(options.records ?? options.items)
      ? [...(options.records ?? options.items)]
      : [];

    this.width = Number.isFinite(options.width) ? options.width : 420;
    this.breakpoint = Number.isFinite(options.breakpoint) ? options.breakpoint : DEFAULT_SPLIT_BREAKPOINT;
    this.splitRatio = clamp(
      Number.isFinite(options.splitRatio ?? options.split_ratio)
        ? Number(options.splitRatio ?? options.split_ratio)
        : DEFAULT_SPLIT_RATIO,
      MIN_SPLIT_RATIO,
      MAX_SPLIT_RATIO,
    );

    this.query = String(options.query ?? "");
    this.statusFilter = options.statusFilter ?? options.status_filter ?? "all";
    this.sort = options.sort && options.sort.key
      ? { key: String(options.sort.key), direction: options.sort.direction === "desc" ? "desc" : "asc" }
      : null;

    this.autoSelectFirst = options.autoSelectFirst !== false;
    this.onSelect = typeof options.onSelect === "function" ? options.onSelect : null;
    this.onChange = typeof options.onChange === "function" ? options.onChange : null;

    this.linkTopic = options.linkTopic ?? options.linkChannel ?? "selection";
    this._linkBus = null;
    this._linkUnsubscribe = null;
    this._applyingExternalLink = false;

    const visible = this.getVisibleRecords();
    const requestedId = options.selectedId ?? options.selected_id ?? null;
    if (requestedId != null && this._findRecordById(requestedId)) {
      this.selectedId = String(requestedId);
    } else if (this.autoSelectFirst && visible.length > 0 && this.getLayoutMode() === "split") {
      this.selectedId = this.getRecordId(visible[0]);
    } else {
      this.selectedId = null;
    }

    this.activePane =
      options.activePane === "detail" && this.selectedId != null
        ? "detail"
        : "master";

    this.focusedIndex = this._indexOfId(visible, this.selectedId);
    if (this.focusedIndex < 0 && visible.length > 0) this.focusedIndex = 0;

    if (options.linkBus) {
      this.attachLinkBus(options.linkBus, {
        channel: this.linkTopic,
        onExternalUpdate: options.onExternalLinkUpdate ?? null,
      });
    }
  }

  getRecordId(record) {
    const val = getFieldValue(record, this.idKey);
    return val != null ? String(val) : "";
  }

  _findRecordById(id) {
    if (id == null) return null;
    const target = String(id);
    return this.records.find(rec => this.getRecordId(rec) === target) ?? null;
  }

  _indexOfId(list, id) {
    if (id == null) return -1;
    const target = String(id);
    return list.findIndex(rec => this.getRecordId(rec) === target);
  }

  getLayoutMode() {
    return resolveLayoutMode(this.width, this.breakpoint);
  }

  getLayout(options = {}) {
    return resolveSplitLayout(this.width, this.splitRatio, {
      breakpoint: this.breakpoint,
      ...options,
    });
  }

  setWidth(width) {
    if (!Number.isFinite(width) || width <= 0) return false;
    if (Math.abs(this.width - width) <= 0.5) return false;
    const prevMode = this.getLayoutMode();
    this.width = width;
    const nextMode = this.getLayoutMode();
    if (prevMode !== nextMode) {
      if (nextMode === "split" && this.selectedId == null && this.autoSelectFirst) {
        const visible = this.getVisibleRecords();
        if (visible.length > 0) {
          this.selectedId = this.getRecordId(visible[0]);
          this.focusedIndex = 0;
        }
      }
      if (nextMode === "stacked" && this.selectedId == null) {
        this.activePane = "master";
      }
    }
    return true;
  }

  setSplitRatio(ratio) {
    if (!Number.isFinite(ratio)) return this.splitRatio;
    this.splitRatio = clamp(ratio, MIN_SPLIT_RATIO, MAX_SPLIT_RATIO);
    return this.splitRatio;
  }

  setFields(fields) {
    this.fields = normalizeDetailFields(fields);
  }

  setRecords(records) {
    this.records = Array.isArray(records) ? [...records] : [];
    const visible = this.getVisibleRecords();
    if (this.selectedId != null && !this._findRecordById(this.selectedId)) {
      if (this.autoSelectFirst && this.getLayoutMode() === "split" && visible.length > 0) {
        this.selectedId = this.getRecordId(visible[0]);
      } else {
        this.selectedId = null;
        this.activePane = "master";
      }
    }
    this._syncFocusedIndex(visible);
    this._notifyChange("records");
  }

  getVisibleRecords() {
    return filterSortMasterRecords(this.records, {
      query: this.query,
      searchKeys: this.searchKeys,
      statusFilter: this.statusFilter,
      statusKey: this.statusKey,
      idKey: this.idKey,
      titleKey: this.titleKey,
      subtitleKey: this.subtitleKey,
      sort: this.sort,
    });
  }

  getSelectedRecord() {
    return this._findRecordById(this.selectedId);
  }

  getProjectedDetail() {
    const record = this.getSelectedRecord();
    if (!record) return null;
    return projectDetail(record, {
      idKey: this.idKey,
      titleKey: this.titleKey,
      subtitleKey: this.subtitleKey,
      statusKey: this.statusKey,
      fields: this.fields,
    });
  }

  setQuery(query) {
    const next = String(query ?? "");
    if (next === this.query) return false;
    this.query = next;
    const visible = this.getVisibleRecords();
    this._syncFocusedIndex(visible);
    this._notifyChange("query");
    return true;
  }

  setStatusFilter(status) {
    const next = status == null || status === "" ? "all" : String(status);
    if (next === this.statusFilter) return false;
    this.statusFilter = next;
    const visible = this.getVisibleRecords();
    this._syncFocusedIndex(visible);
    this._notifyChange("statusFilter");
    return true;
  }

  setSort(key, direction = null) {
    if (!key) {
      this.sort = null;
    } else {
      const nextDir =
        direction === "asc" || direction === "desc"
          ? direction
          : this.sort?.key === key && this.sort.direction === "asc"
            ? "desc"
            : "asc";
      this.sort = { key: String(key), direction: nextDir };
    }
    const visible = this.getVisibleRecords();
    this._syncFocusedIndex(visible);
    this._notifyChange("sort");
    return this.sort;
  }

  clearFilters() {
    this.query = "";
    this.statusFilter = "all";
    this._syncFocusedIndex(this.getVisibleRecords());
    this._notifyChange("clearFilters");
  }

  select(id, { openDetail = true, emitLink = true } = {}) {
    if (id == null) {
      this.clearSelection({ emitLink });
      return null;
    }
    const record = this._findRecordById(id);
    if (!record) return null;

    const recId = this.getRecordId(record);
    this.selectedId = recId;
    const visible = this.getVisibleRecords();
    const idx = this._indexOfId(visible, recId);
    if (idx >= 0) this.focusedIndex = idx;

    if (this.getLayoutMode() === "stacked" && openDetail) {
      this.activePane = "detail";
    }

    this.onSelect?.(record, recId);
    if (emitLink && !this._applyingExternalLink) {
      this._emitLinkSelection(recId, record);
    }
    this._notifyChange("select");
    return record;
  }

  selectByIndex(index, options = {}) {
    const visible = this.getVisibleRecords();
    if (!visible.length) return null;
    const clamped = clamp(Math.floor(index), 0, visible.length - 1);
    this.focusedIndex = clamped;
    return this.select(this.getRecordId(visible[clamped]), options);
  }

  openDetail(id = null) {
    if (id != null) {
      return Boolean(this.select(id, { openDetail: true }));
    }
    if (this.selectedId == null) {
      const visible = this.getVisibleRecords();
      if (!visible.length) return false;
      const idx = clamp(this.focusedIndex >= 0 ? this.focusedIndex : 0, 0, visible.length - 1);
      return Boolean(this.select(this.getRecordId(visible[idx]), { openDetail: true }));
    }
    this.activePane = "detail";
    this._notifyChange("openDetail");
    return true;
  }

  goBack() {
    if (this.activePane === "master") return false;
    this.activePane = "master";
    this._notifyChange("goBack");
    return true;
  }

  clearSelection({ emitLink = true } = {}) {
    this.selectedId = null;
    this.activePane = "master";
    this.onSelect?.(null, null);
    if (emitLink && !this._applyingExternalLink) {
      this._emitLinkSelection(null, null);
    }
    this._notifyChange("clearSelection");
  }

  /**
   * Keyboard navigation handler supporting ArrowDown/ArrowUp/Home/End/Enter/Space/Escape
   * as well as GPUI lowercase key names.
   */
  handleKey(eventOrKey) {
    const key = normalizeKey(eventOrKey);
    if (!key) return { handled: false, selectedId: this.selectedId, activePane: this.activePane };

    const mode = this.getLayoutMode();
    const visible = this.getVisibleRecords();

    if (key === "escape") {
      if (mode === "stacked" && this.activePane === "detail") {
        this.goBack();
        return { handled: true, action: "back", selectedId: this.selectedId, activePane: this.activePane };
      }
      return { handled: false, selectedId: this.selectedId, activePane: this.activePane };
    }

    if (!visible.length) {
      return { handled: false, selectedId: this.selectedId, activePane: this.activePane };
    }

    if (key === "down" || key === "up" || key === "home" || key === "end") {
      const current = this.focusedIndex >= 0 && this.focusedIndex < visible.length
        ? this.focusedIndex
        : Math.max(0, this._indexOfId(visible, this.selectedId));
      let nextIndex = current;
      if (key === "down") nextIndex = clamp(current + 1, 0, visible.length - 1);
      else if (key === "up") nextIndex = clamp(current - 1, 0, visible.length - 1);
      else if (key === "home") nextIndex = 0;
      else if (key === "end") nextIndex = visible.length - 1;

      this.focusedIndex = nextIndex;
      const targetId = this.getRecordId(visible[nextIndex]);
      // In stacked mode, moving highlight does not drill into detail until Enter/Space.
      this.select(targetId, { openDetail: false });
      return {
        handled: true,
        action: key,
        focusedIndex: this.focusedIndex,
        selectedId: this.selectedId,
        activePane: this.activePane,
      };
    }

    if (key === "enter" || key === "space") {
      const idx = clamp(this.focusedIndex >= 0 ? this.focusedIndex : 0, 0, visible.length - 1);
      const targetId = this.getRecordId(visible[idx]);
      this.select(targetId, { openDetail: true });
      return {
        handled: true,
        action: "open",
        focusedIndex: idx,
        selectedId: this.selectedId,
        activePane: this.activePane,
      };
    }

    return { handled: false, selectedId: this.selectedId, activePane: this.activePane };
  }

  /**
   * Optional LinkBus hook: subscribes to external selection events and emits local selections
   * with source-ID and re-entrancy cycle guards.
   */
  attachLinkBus(bus, { channel = this.linkTopic, onExternalUpdate = null } = {}) {
    this.detachLinkBus();
    if (!bus || typeof bus !== "object") return false;
    this._linkBus = bus;
    this.linkTopic = channel || "selection";

    const handleIncoming = event => {
      if (!event || typeof event !== "object") return;
      const origin = event.source ?? event.sourceId ?? event.source_block ?? event.origin ?? null;
      if (origin === this.id) return;
      const eventChannel = event.channel ?? event.topic ?? null;
      if (eventChannel && this.linkTopic && eventChannel !== this.linkTopic) return;

      const action = event.action ?? event.type ?? "select";
      if (!["select", "inspect", "select_row", "select_node", "clear"].includes(action)) return;

      this._applyingExternalLink = true;
      try {
        if (action === "clear" || event.recordId === null || event.id === null) {
          this.clearSelection({ emitLink: false });
          onExternalUpdate?.(null, event);
        } else {
          const nextId =
            event.recordId ??
            event.id ??
            event.value ??
            (Array.isArray(event.ids) ? event.ids[0] : null) ??
            (event.record ? this.getRecordId(event.record) : null);
          if (nextId != null && this._findRecordById(nextId)) {
            this.select(nextId, { openDetail: action === "inspect", emitLink: false });
            onExternalUpdate?.(this.getSelectedRecord(), event);
          }
        }
      } finally {
        this._applyingExternalLink = false;
      }
    };

    if (typeof bus.subscribe === "function") {
      // Supports both bus.subscribe(fn) and bus.subscribe(channel, fn)
      if (bus.subscribe.length >= 2) {
        this._linkUnsubscribe = bus.subscribe(this.linkTopic, handleIncoming);
      } else {
        this._linkUnsubscribe = bus.subscribe(handleIncoming);
      }
    } else if (typeof bus.on === "function") {
      this._linkUnsubscribe = bus.on(this.linkTopic, handleIncoming);
    }
    return true;
  }

  detachLinkBus() {
    if (typeof this._linkUnsubscribe === "function") {
      try {
        this._linkUnsubscribe();
      } catch {
        // Ignore teardown errors from external bus subscribers.
      }
    }
    this._linkUnsubscribe = null;
    this._linkBus = null;
  }

  _emitLinkSelection(recordId, record) {
    const bus = this._linkBus;
    if (!bus) return;
    const payload = {
      type: recordId == null ? "clear" : "select",
      action: recordId == null ? "clear" : "select",
      channel: this.linkTopic,
      source: this.id,
      sourceId: this.id,
      id: recordId,
      recordId,
      ids: recordId == null ? [] : [recordId],
      record: record ?? null,
    };
    if (typeof bus.publish === "function") {
      bus.publish(payload);
    } else if (typeof bus.emit === "function") {
      if (bus.emit.length >= 2) bus.emit(this.linkTopic, payload);
      else bus.emit(payload);
    } else if (typeof bus.dispatch === "function") {
      bus.dispatch(payload);
    }
  }

  _syncFocusedIndex(visible) {
    if (!visible.length) {
      this.focusedIndex = -1;
      return;
    }
    const selIdx = this._indexOfId(visible, this.selectedId);
    if (selIdx >= 0) {
      this.focusedIndex = selIdx;
    } else {
      this.focusedIndex = clamp(this.focusedIndex < 0 ? 0 : this.focusedIndex, 0, visible.length - 1);
    }
  }

  _notifyChange(reason) {
    this.onChange?.(this.snapshot(), reason);
  }

  /**
   * Deterministic JSON-safe snapshot for opt-in `scopeUI` exposure and testing.
   */
  snapshot() {
    const visible = this.getVisibleRecords();
    return plainState({
      id: this.id,
      layout_mode: this.getLayoutMode(),
      active_pane: this.activePane,
      width: Math.round(this.width),
      breakpoint: this.breakpoint,
      split_ratio: Number(this.splitRatio.toFixed(3)),
      query: this.query,
      status_filter: this.statusFilter,
      sort: this.sort,
      total_count: this.records.length,
      visible_count: visible.length,
      visible_ids: visible.map(rec => this.getRecordId(rec)),
      selected_id: this.selectedId,
      focused_index: this.focusedIndex,
    });
  }

  dispose() {
    this.detachLinkBus();
  }
}
