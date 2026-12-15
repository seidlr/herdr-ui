// Pure JS cross-cutting data infrastructure: async states, pull-based data-source
// adapters, cross-widget LinkBus, WidgetApiController, ViewStateStore, and NotificationInbox.
// Zero gpui/herdr imports and zero JS timers — 100% unit-testable in Node.

import { plainState } from "./ui-state-model.js";

export const DATA_STATES = Object.freeze([
  "loading",
  "warming-up",
  "ready",
  "empty",
  "error",
  "stale",
]);

export const DATA_SOURCES = Object.freeze(["live", "snapshot", "sample"]);

export const NOTIFICATION_LEVELS = Object.freeze(["info", "success", "warning", "error"]);

export const WIDGET_API_VERSION = 1;
export const MAX_WIDGET_API_RECEIPTS = 16;

export const WIDGET_API_ERRORS = Object.freeze({
  CONFLICT: "CONFLICT",
  BUSY: "BUSY",
  CONTEXT_CHANGED: "CONTEXT_CHANGED",
  INVALID_ACTION: "INVALID_ACTION",
  INVALID_ARGUMENT: "INVALID_ARGUMENT",
  REVISION_REQUIRED: "REVISION_REQUIRED",
  EXPIRED: "EXPIRED",
  ID_REUSED: "ID_REUSED",
  ASYNC_UNSUPPORTED: "ASYNC_UNSUPPORTED",
  ACTION_FAILED: "ACTION_FAILED",
});

const RESERVED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function deepCopy(value) {
  if (value === undefined) return undefined;
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasReservedKey(value) {
  if (!value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some(hasReservedKey);
  for (const key of Object.keys(value)) {
    if (RESERVED_KEYS.has(key)) return true;
    if (hasReservedKey(value[key])) return true;
  }
  return false;
}

function defaultIsEmpty(data) {
  if (data == null) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === "string") return data.trim().length === 0;
  if (isPlainObject(data)) return Object.keys(data).length === 0;
  return false;
}

/** Normalize a data state string against DATA_STATES. */
export function normalizeDataState(state, fallback = "warming-up") {
  return DATA_STATES.includes(state) ? state : fallback;
}

/** Format an elapsed age in milliseconds into a concise human-readable label. */
export function formatAge(ageMs) {
  if (!Number.isFinite(ageMs) || ageMs < 0) return "unknown";
  if (ageMs < 5_000) return "just now";
  const seconds = Math.floor(ageMs / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/**
 * Compute freshness and source metadata for any data-backed widget.
 * Sample data is strictly opt-in via `{ isSample: true }` (or explicit `source: "sample"`).
 */
export function computeFreshness({
  updatedAt = null,
  staleAfterMs = 60_000,
  now = Date.now(),
  source = "live",
  isSample = false,
} = {}) {
  const sampleFlag = Boolean(isSample || source === "sample");
  const effectiveSource = sampleFlag
    ? "sample"
    : DATA_SOURCES.includes(source)
      ? source
      : "live";
  const threshold = Number.isFinite(staleAfterMs) && staleAfterMs > 0 ? staleAfterMs : null;
  const ts = updatedAt != null && Number.isFinite(Number(updatedAt)) ? Number(updatedAt) : null;
  const sourceLabel =
    effectiveSource === "sample"
      ? "Sample"
      : effectiveSource === "snapshot"
        ? "Snapshot"
        : "Live";

  if (ts === null) {
    return {
      source: effectiveSource,
      sourceLabel,
      isSample: sampleFlag,
      updatedAt: null,
      staleAfterMs: threshold,
      ageMs: null,
      ageLabel: sampleFlag ? "sample" : "waiting",
      isStale: false,
      label: sampleFlag ? "Sample data" : `${sourceLabel} · waiting`,
    };
  }

  const currentNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const ageMs = Math.max(0, currentNow - ts);
  const ageLabel = formatAge(ageMs);
  const isStale = threshold !== null ? ageMs > threshold : false;
  const label = sampleFlag
    ? `Sample · ${ageLabel}`
    : isStale
      ? `${sourceLabel} · Stale (${ageLabel})`
      : `${sourceLabel} · ${ageLabel}`;

  return {
    source: effectiveSource,
    sourceLabel,
    isSample: sampleFlag,
    updatedAt: ts,
    staleAfterMs: threshold,
    ageMs,
    ageLabel,
    isStale,
    label,
  };
}

/** Create a normalized async data-state envelope with live-first defaults. */
export function createDataEnvelope({
  status = null,
  monitoring = true,
  source = "live",
  isSample = false,
  updatedAt = null,
  staleAfterMs = 60_000,
  message = "",
  error = null,
  samplesNeeded = 1,
  sampleCount = 0,
  now = Date.now(),
} = {}) {
  const defaultStatus = monitoring ? "warming-up" : "loading";
  const resolvedStatus = status ? normalizeDataState(status, defaultStatus) : defaultStatus;
  const freshness = computeFreshness({ updatedAt, staleAfterMs, now, source, isSample });
  return {
    status: resolvedStatus,
    source: freshness.source,
    isSample: freshness.isSample,
    updatedAt: freshness.updatedAt,
    staleAfterMs: freshness.staleAfterMs,
    freshness,
    message: String(message ?? ""),
    error: error == null ? null : String(error),
    samplesNeeded: Math.max(1, Math.floor(Number(samplesNeeded) || 1)),
    sampleCount: Math.max(0, Math.floor(Number(sampleCount) || 0)),
  };
}

/**
 * Pull-based data-source adapter controller with zero JS timers.
 * Defaults to live-first (`warming-up` for monitoring widgets); sample data is strictly opt-in.
 * Refresh is triggered explicitly by host or user events.
 */
export class DataSourceController {
  constructor({
    id = "data-source",
    monitoring = true,
    source = "live",
    isSample = false,
    staleAfterMs = 60_000,
    samplesNeeded = 1,
    initialData = undefined,
    sampleData = undefined,
    reader = null,
    isEmpty = defaultIsEmpty,
    now = () => Date.now(),
  } = {}) {
    this.id = String(id || "data-source");
    this.monitoring = Boolean(monitoring);
    this.staleAfterMs = Number.isFinite(staleAfterMs) && staleAfterMs > 0 ? staleAfterMs : 60_000;
    this.samplesNeeded = Math.max(1, Math.floor(Number(samplesNeeded) || 1));
    this._reader = reader;
    this._isEmpty = typeof isEmpty === "function" ? isEmpty : defaultIsEmpty;
    this._now = typeof now === "function" ? now : () => Date.now();
    this._sampleData = sampleData;
    this._listeners = new Set();

    this.revision = 0;
    this.retryCount = 0;
    this.error = null;
    this.message = "";
    this.refreshing = false;
    this.sampleCount = 0;
    this.updatedAt = null;
    this.lastRefreshAt = null;
    this.data = null;

    // Live-first default: sample data is ONLY activated when `{ isSample: true }` is explicitly set.
    const optedInSample = Boolean(isSample);
    this.isSample = optedInSample;
    this.source = optedInSample ? "sample" : (source === "snapshot" ? "snapshot" : "live");
    this.status = this.monitoring ? "warming-up" : "loading";

    if (initialData !== undefined) {
      this.setData(initialData, {
        source: this.source,
        isSample: this.isSample,
        sampleCount: this.samplesNeeded,
      });
    } else if (optedInSample && sampleData !== undefined) {
      this.setData(sampleData, {
        source: "sample",
        isSample: true,
        sampleCount: this.samplesNeeded,
        message: "Sample data enabled",
      });
    }
  }

  _emit(type) {
    const snap = this.snapshot();
    for (const listener of [...this._listeners]) {
      try {
        listener(snap, { type, id: this.id });
      } catch {
        // Isolate subscriber failures so all observers receive updates.
      }
    }
    return snap;
  }

  subscribe(listener) {
    if (typeof listener !== "function") throw new TypeError("Listener must be a function");
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  read() {
    return this.data;
  }

  getFreshness(now = this._now()) {
    return computeFreshness({
      updatedAt: this.updatedAt,
      staleAfterMs: this.staleAfterMs,
      now,
      source: this.source,
      isSample: this.isSample,
    });
  }

  /** Pull-based freshness check: transitions `ready` -> `stale` when age exceeds `staleAfterMs`. */
  checkFreshness(now = this._now()) {
    const freshness = this.getFreshness(now);
    if (this.status === "ready" && freshness.isStale) {
      this.status = "stale";
      if (!this.message) this.message = `Data is stale (${freshness.ageLabel})`;
      this.revision += 1;
      this._emit("stale");
    }
    return freshness;
  }

  beginLoading({ warmingUp = false, message = "" } = {}) {
    this.refreshing = true;
    this.error = null;
    if (this.data == null || this._isEmpty(this.data)) {
      this.status = warmingUp ? "warming-up" : "loading";
    }
    if (message) this.message = String(message);
    this.revision += 1;
    return this._emit("loading");
  }

  setData(
    data,
    {
      source = undefined,
      isSample = undefined,
      updatedAt = undefined,
      message = "",
      sampleCount = undefined,
    } = {},
  ) {
    if (isSample === true) {
      this.isSample = true;
      this.source = "sample";
    } else if (isSample === false) {
      this.isSample = false;
      this.source = source && source !== "sample" && DATA_SOURCES.includes(source) ? source : "live";
    } else if (source !== undefined) {
      this.isSample = source === "sample";
      this.source = DATA_SOURCES.includes(source) ? source : "live";
    }

    this.data = data;
    this.updatedAt = updatedAt !== undefined ? Number(updatedAt) : this._now();
    this.error = null;
    this.retryCount = 0;
    this.refreshing = false;
    this.message = String(message ?? "");

    if (sampleCount !== undefined) {
      this.sampleCount = Math.max(0, Math.floor(Number(sampleCount) || 0));
    } else if (!this._isEmpty(data)) {
      this.sampleCount = Math.max(this.sampleCount + 1, this.samplesNeeded);
    }

    if (this.sampleCount < this.samplesNeeded && !this.isSample) {
      this.status = "warming-up";
    } else if (this._isEmpty(data)) {
      this.status = "empty";
    } else {
      this.status = "ready";
    }

    this.revision += 1;
    return this._emit("data");
  }

  /** Record a live observation; remains in `warming-up` until `samplesNeeded` arrive. */
  pushSample(sample, { updatedAt = undefined, message = "" } = {}) {
    this.isSample = false;
    this.source = "live";
    this.sampleCount += 1;
    const nextData = Array.isArray(this.data) ? [...this.data, sample] : [sample];
    return this.setData(nextData, {
      source: "live",
      isSample: false,
      updatedAt,
      message:
        message ||
        (this.sampleCount < this.samplesNeeded
          ? `Collecting live samples (${this.sampleCount}/${this.samplesNeeded})`
          : ""),
      sampleCount: this.sampleCount,
    });
  }

  /** Explicitly opt in to sample data (never enabled automatically). */
  useSampleData(data = this._sampleData, { message = "Showing opt-in sample data" } = {}) {
    if (data === undefined) {
      throw new Error("No sample data supplied");
    }
    return this.setData(data, {
      source: "sample",
      isSample: true,
      message,
      sampleCount: this.samplesNeeded,
    });
  }

  setEmpty(message = "") {
    this.data = null;
    this.status = "empty";
    this.error = null;
    this.refreshing = false;
    this.updatedAt = this._now();
    this.message = String(message ?? "");
    this.revision += 1;
    return this._emit("empty");
  }

  markStale(message = "Showing last known data") {
    this.status = "stale";
    this.refreshing = false;
    this.message = String(message ?? "");
    this.revision += 1;
    return this._emit("stale");
  }

  /**
   * Record a refresh/load error. Preserves last-known data in `stale` state by default
   * rather than blanking the panel.
   */
  setError(error, { preserveStale = true, message = undefined } = {}) {
    const errorMessage =
      typeof error === "string" ? error : String(error?.message ?? error ?? "Unknown error");
    this.retryCount += 1;
    this.error = errorMessage;
    this.message = message !== undefined ? String(message) : errorMessage;
    this.refreshing = false;
    const hasPriorData = this.data != null && !this._isEmpty(this.data);
    this.status = preserveStale && hasPriorData ? "stale" : "error";
    this.revision += 1;
    return this._emit("error");
  }

  /** Pull-based refresh triggered by host or user interaction (never scheduled by a timer). */
  refresh(options = {}) {
    const fn =
      typeof options.reader === "function"
        ? options.reader
        : typeof this._reader === "function"
          ? this._reader
          : typeof this._reader?.refresh === "function"
            ? () => this._reader.refresh(options)
            : typeof this._reader?.read === "function"
              ? () => this._reader.read(options)
              : null;

    if (!fn) {
      this.checkFreshness();
      return { ok: true, state: this.snapshot(), data: this.data };
    }

    this.lastRefreshAt = this._now();
    this.beginLoading({ warmingUp: this.monitoring && this.updatedAt === null });

    const applyResult = value => {
      if (value && typeof value === "object" && Object.hasOwn(value, "data") && (Object.hasOwn(value, "source") || Object.hasOwn(value, "updatedAt") || Object.hasOwn(value, "isSample"))) {
        this.setData(value.data, {
          source: value.source ?? (value.isSample ? "sample" : "live"),
          isSample: Boolean(value.isSample),
          updatedAt: value.updatedAt,
          message: value.message ?? "",
          sampleCount: value.sampleCount,
        });
      } else {
        this.setData(value, {
          source: options.isSample ? "sample" : (options.source ?? "live"),
          isSample: Boolean(options.isSample),
        });
      }
      return { ok: true, state: this.snapshot(), data: this.data };
    };

    const applyError = err => {
      this.setError(err, { preserveStale: options.preserveStale !== false });
      return { ok: false, state: this.snapshot(), error: this.error };
    };

    try {
      const result = fn(options);
      if (result && typeof result.then === "function") {
        return result.then(applyResult, applyError);
      }
      return applyResult(result);
    } catch (err) {
      return applyError(err);
    }
  }

  reset() {
    this.data = null;
    this.isSample = false;
    this.source = "live";
    this.status = this.monitoring ? "warming-up" : "loading";
    this.updatedAt = null;
    this.retryCount = 0;
    this.error = null;
    this.message = "";
    this.refreshing = false;
    this.sampleCount = 0;
    this.revision += 1;
    return this._emit("reset");
  }

  snapshot(now = this._now()) {
    const freshness = this.getFreshness(now);
    const hasData = this.data != null && !this._isEmpty(this.data);
    return plainState({
      id: this.id,
      status: this.status,
      source: this.source,
      isSample: this.isSample,
      updatedAt: this.updatedAt,
      staleAfterMs: this.staleAfterMs,
      freshness,
      retryCount: this.retryCount,
      error: this.error,
      message: this.message,
      refreshing: this.refreshing,
      sampleCount: this.sampleCount,
      samplesNeeded: this.samplesNeeded,
      hasData,
      revision: this.revision,
    });
  }

  close() {
    this._listeners.clear();
  }
}

export function createDataSource(options = {}) {
  return new DataSourceController(options);
}

/**
 * Cross-widget selection, filter, and focus pub/sub bus with deterministic cycle prevention.
 */
export class LinkBus {
  constructor(id = "link-bus", { maxDepth = 4, now = () => Date.now() } = {}) {
    this.id = String(id || "link-bus");
    this.maxDepth = Math.max(1, Math.floor(Number(maxDepth) || 4));
    this._now = typeof now === "function" ? now : () => Date.now();
    this._subscribers = new Set();
    this._seq = 0;
    this.revision = 0;
    this.droppedCycles = 0;
    this._dispatchDepth = 0;
    this._activeSources = new Set();
    this._selection = null;
    this._filters = {};
    this._focused = null;
    this._lastEvent = null;
  }

  /**
   * Subscribe to bus events.
   * Forms:
   * - `subscribe(listener, options?)` (wildcard "*")
   * - `subscribe(channelOrChannels, listener, options?)`
   */
  subscribe(channelOrListener, listenerOrOptions = null, maybeOptions = {}) {
    let channels;
    let listener;
    let options;
    if (typeof channelOrListener === "function") {
      channels = null;
      listener = channelOrListener;
      options = listenerOrOptions && typeof listenerOrOptions === "object" ? listenerOrOptions : {};
    } else {
      channels = Array.isArray(channelOrListener)
        ? new Set(channelOrListener.map(String))
        : channelOrListener === "*" || channelOrListener == null
          ? null
          : new Set([String(channelOrListener)]);
      listener = listenerOrOptions;
      options = maybeOptions && typeof maybeOptions === "object" ? maybeOptions : {};
    }
    if (typeof listener !== "function") {
      throw new TypeError("LinkBus subscriber must be a function");
    }
    const entry = {
      channels,
      listener,
      source: options.source ?? null,
      includeSelf: Boolean(options.includeSelf),
    };
    this._subscribers.add(entry);
    return () => {
      this._subscribers.delete(entry);
    };
  }

  publish(channel, payload = {}, meta = {}) {
    const topic = String(channel || "event");
    const source = meta.source ?? (isPlainObject(payload) ? payload.source : null) ?? null;

    // Cycle prevention: reject re-entry beyond maxDepth or loops returning to an active source.
    if (this._dispatchDepth >= this.maxDepth) {
      this.droppedCycles += 1;
      return { delivered: 0, dropped: true, reason: "max_depth", event: null };
    }
    if (source && this._activeSources.has(source)) {
      this.droppedCycles += 1;
      return { delivered: 0, dropped: true, reason: "cycle", event: null };
    }

    const event = {
      seq: ++this._seq,
      busId: this.id,
      channel: topic,
      source,
      payload: plainState(payload),
      depth: this._dispatchDepth,
      at: this._now(),
    };
    this._lastEvent = event;
    this.revision += 1;

    this._dispatchDepth += 1;
    if (source) this._activeSources.add(source);
    let delivered = 0;
    try {
      for (const sub of [...this._subscribers]) {
        if (sub.channels && !sub.channels.has(topic)) continue;
        if (!sub.includeSelf && source && sub.source && sub.source === source) continue;
        delivered += 1;
        sub.listener(event);
      }
    } finally {
      this._dispatchDepth -= 1;
      if (source) this._activeSources.delete(source);
    }

    return { delivered, dropped: false, reason: null, event };
  }

  select(source, idsOrPayload = [], meta = {}) {
    let ids;
    let item = null;
    let kind = meta.kind ?? "row";
    let extra = {};
    if (Array.isArray(idsOrPayload)) {
      ids = idsOrPayload.filter(v => v != null).map(String);
    } else if (isPlainObject(idsOrPayload)) {
      ids = Array.isArray(idsOrPayload.ids)
        ? idsOrPayload.ids.filter(v => v != null).map(String)
        : idsOrPayload.id != null
          ? [String(idsOrPayload.id)]
          : [];
      item = idsOrPayload.item ?? null;
      kind = idsOrPayload.kind ?? kind;
      extra = idsOrPayload;
    } else if (idsOrPayload != null) {
      ids = [String(idsOrPayload)];
    } else {
      ids = [];
    }

    const payload = { ...extra, ids, item, kind, source };
    if (this._dispatchDepth >= this.maxDepth || (source && this._activeSources.has(source))) {
      return this.publish("select", payload, { ...meta, source });
    }
    this._selection = plainState({ source, ids, item, kind, at: this._now() });
    return this.publish("select", payload, { ...meta, source });
  }

  filter(source, keyOrMap, valueOrMeta = undefined, maybeMeta = {}) {
    let entries;
    let meta;
    if (isPlainObject(keyOrMap)) {
      entries = Object.entries(keyOrMap);
      meta = valueOrMeta && typeof valueOrMeta === "object" ? valueOrMeta : {};
    } else {
      entries = [[String(keyOrMap), valueOrMeta]];
      meta = maybeMeta && typeof maybeMeta === "object" ? maybeMeta : {};
    }

    if (this._dispatchDepth >= this.maxDepth || (source && this._activeSources.has(source))) {
      return this.publish("filter", { filters: this._filters, source }, { ...meta, source });
    }

    const nextFilters = { ...this._filters };
    for (const [key, val] of entries) {
      if (RESERVED_KEYS.has(key)) continue;
      if (val === undefined || val === null || val === "" || val === "all" || (Array.isArray(val) && val.length === 0)) {
        delete nextFilters[key];
      } else {
        nextFilters[key] = plainState(val);
      }
    }
    this._filters = nextFilters;
    return this.publish(
      "filter",
      { source, filters: nextFilters, changed: entries.map(([k]) => k) },
      { ...meta, source },
    );
  }

  focus(source, targetOrPayload = null, meta = {}) {
    const payload = isPlainObject(targetOrPayload)
      ? { ...targetOrPayload, source }
      : { target: targetOrPayload, source };
    if (this._dispatchDepth >= this.maxDepth || (source && this._activeSources.has(source))) {
      return this.publish("focus", payload, { ...meta, source });
    }
    this._focused = targetOrPayload == null ? null : plainState({ ...payload, at: this._now() });
    return this.publish("focus", payload, { ...meta, source });
  }

  clear(source = null, channel = null) {
    if (this._dispatchDepth >= this.maxDepth || (source && this._activeSources.has(source))) {
      return this.publish("clear", { source, channel }, { source });
    }
    if (!channel || channel === "select") this._selection = null;
    if (!channel || channel === "filter") this._filters = {};
    if (!channel || channel === "focus") this._focused = null;
    return this.publish("clear", { source, channel: channel ?? "all" }, { source });
  }

  getSelection() {
    return this._selection ? deepCopy(this._selection) : null;
  }

  getFilters() {
    return deepCopy(this._filters);
  }

  getFocused() {
    return this._focused ? deepCopy(this._focused) : null;
  }

  snapshot() {
    return plainState({
      id: this.id,
      revision: this.revision,
      selection: this._selection,
      filters: this._filters,
      focused: this._focused,
      subscriberCount: this._subscribers.size,
      droppedCycles: this.droppedCycles,
      lastEvent: this._lastEvent,
    });
  }

  close() {
    this._subscribers.clear();
  }
}

export function createLinkBus(id = "link-bus", options = {}) {
  return new LinkBus(id, options);
}

/** Validate a value against a lightweight JSON schema (matching gallery WIDGET_API.md). */
function validateSchema(value, schema, path = "args") {
  if (!schema) return null;
  if (schema.anyOf) {
    const valid = schema.anyOf.some(sub => validateSchema(value, sub, path) === null);
    return valid ? null : `${path}: unsupported value`;
  }
  if (schema.type === "null") {
    return value === null ? null : `${path}: expected null`;
  }
  if (schema.type === "object") {
    if (!value || Array.isArray(value) || typeof value !== "object") return `${path}: expected object`;
    for (const key of schema.required ?? []) {
      if (!Object.hasOwn(value, key)) return `${path}.${key}: required`;
    }
    for (const [key, item] of Object.entries(value)) {
      if (RESERVED_KEYS.has(key)) return `${path}.${key}: reserved key`;
      const child = schema.properties && Object.hasOwn(schema.properties, key) ? schema.properties[key] : null;
      if (!child && schema.additionalProperties === false) return `${path}.${key}: unknown field`;
      if (child) {
        const err = validateSchema(item, child, `${path}.${key}`);
        if (err) return err;
      }
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(value)) return `${path}: expected array`;
    if (value.length > (schema.maxItems ?? 10000)) return `${path}: too many entries`;
    for (let i = 0; i < value.length; i += 1) {
      const err = validateSchema(value[i], schema.items, `${path}[${i}]`);
      if (err) return err;
    }
  } else if (schema.type === "number" || schema.type === "integer") {
    if (!Number.isFinite(value) || (schema.type === "integer" && !Number.isInteger(value))) {
      return `${path}: expected ${schema.type}`;
    }
    if (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity)) {
      return `${path}: out of range`;
    }
  } else if (schema.type && typeof value !== schema.type) {
    return `${path}: expected ${schema.type}`;
  }
  if (schema.type === "string" && (value.length < (schema.minLength ?? 0) || value.length > (schema.maxLength ?? 20000))) {
    return `${path}: invalid length`;
  }
  if (schema.enum && !schema.enum.includes(value)) {
    return `${path}: expected one of ${schema.enum.join(", ")}`;
  }
  return null;
}

/**
 * Native Widget API controller extending gallery WIDGET_API.md conventions:
 * monotonic revisions, `if_revision` optimistic concurrency, `CONFLICT`/`BUSY`/`CONTEXT_CHANGED`/
 * `INVALID_ACTION` error codes, synchronous action dispatch, 16-receipt `request_id` idempotency cache,
 * and deterministic `snapshot()` for `workbench.ui.*` state exposure.
 */
export class WidgetApiController {
  constructor({
    id = "widget",
    instance = null,
    type = "widget",
    title = "",
    initialState = {},
    read = null,
    handlers = {},
    context = () => ({}),
    isBusy = null,
    requireRevision = false,
    maxReceipts = MAX_WIDGET_API_RECEIPTS,
    maxAgeMs = 30_000,
    now = () => Date.now(),
  } = {}) {
    this.id = String(id || "widget");
    this.instance = String(instance || this.id);
    this.type = String(type || "widget");
    this.title = String(title || this.id);
    this._read = typeof read === "function" ? read : null;
    this._context = typeof context === "function" ? context : () => ({ ...(context ?? {}) });
    this._isBusyFn = typeof isBusy === "function" ? isBusy : null;
    this._busy = false;
    this.requireRevision = Boolean(requireRevision);
    this.maxReceipts = Math.max(1, Math.floor(Number(maxReceipts) || MAX_WIDGET_API_RECEIPTS));
    this.maxAgeMs = Number.isFinite(maxAgeMs) && maxAgeMs > 0 ? maxAgeMs : 30_000;
    this._now = typeof now === "function" ? now : () => Date.now();
    this._handlers = new Map();
    this._receipts = new Map();

    this._state = plainState(initialState ?? {});
    this._serialized = JSON.stringify(this._state);
    this.revision = 1;

    for (const [name, handler] of Object.entries(handlers ?? {})) {
      this.registerHandler(name, handler);
    }
  }

  registerHandler(name, handler) {
    if (!name || typeof name !== "string") {
      throw new TypeError("Action name must be a non-empty string");
    }
    const descriptor = typeof handler === "function" ? { run: handler } : handler;
    if (!descriptor || typeof descriptor.run !== "function") {
      throw new TypeError(`Action '${name}' must provide a synchronous run function`);
    }
    if (descriptor.run.constructor.name === "AsyncFunction") {
      throw new TypeError(`Action '${name}' must be synchronous (async actions are unsupported)`);
    }
    this._handlers.set(name, {
      run: descriptor.run,
      schema: descriptor.schema ?? null,
      description: descriptor.description ?? "",
      requireRevision: descriptor.requireRevision,
    });
    return this;
  }

  setBusy(busy) {
    this._busy = Boolean(busy);
  }

  isBusy() {
    return Boolean(this._busy || this._isBusyFn?.());
  }

  setContext(context) {
    this._context = typeof context === "function" ? context : () => ({ ...(context ?? {}) });
  }

  getContext() {
    return plainState(this._context() ?? {});
  }

  _syncState() {
    if (this._read) {
      const next = plainState(this._read());
      const serialized = JSON.stringify(next);
      if (serialized !== this._serialized) {
        this._state = next;
        this._serialized = serialized;
        this.revision += 1;
      }
    }
    return this._state;
  }

  setState(nextState) {
    const normalized = plainState(nextState ?? {});
    const serialized = JSON.stringify(normalized);
    if (serialized !== this._serialized) {
      this._state = normalized;
      this._serialized = serialized;
      this.revision += 1;
    }
    return this.revision;
  }

  /** Live acknowledged read returning `{ ok, target, revision, state, context }`. */
  get() {
    const state = this._syncState();
    return {
      schema_version: WIDGET_API_VERSION,
      ok: true,
      target: this.id,
      instance: this.instance,
      revision: this.revision,
      state: deepCopy(state),
      context: this.getContext(),
      at: this._now(),
    };
  }

  describe() {
    const actions = {};
    for (const [name, entry] of this._handlers) {
      actions[name] = {
        description: entry.description,
        args: entry.schema,
      };
    }
    return {
      id: this.id,
      type: this.type,
      title: this.title,
      actions,
    };
  }

  getReceipt(requestId) {
    if (!requestId) return null;
    const entry = this._receipts.get(String(requestId));
    return entry ? deepCopy(entry.reply) : null;
  }

  listReceipts() {
    return [...this._receipts.entries()].map(([request_id, entry]) => ({
      request_id,
      ok: Boolean(entry.reply?.ok),
      at: entry.reply?.at ?? null,
    }));
  }

  _storeReceipt(requestId, fingerprint, reply) {
    if (!requestId) return;
    this._receipts.set(requestId, { fingerprint, reply: deepCopy(reply) });
    while (this._receipts.size > this.maxReceipts) {
      const oldest = this._receipts.keys().next().value;
      this._receipts.delete(oldest);
    }
  }

  _errorReply(code, message, { requestId = null, at = this._now(), details = null } = {}) {
    return {
      schema_version: WIDGET_API_VERSION,
      ok: false,
      target: this.id,
      instance: this.instance,
      ...(requestId ? { request_id: requestId } : {}),
      revision: this.revision,
      at,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
    };
  }

  /**
   * Synchronous action dispatch with optimistic concurrency (`if_revision`),
   * context/busy guards, and 16-receipt `request_id` idempotency cache.
   *
   * Supports both:
   * - `dispatch({ action, args?, payload?, if_revision?, request_id?, context?, sent_at? })`
   * - `dispatch(action, args?, { if_revision?, request_id?, context?, sent_at? })`
   */
  dispatch(actionOrRequest, maybeArgs = undefined, maybeOptions = {}) {
    const now = this._now();
    let req;
    if (typeof actionOrRequest === "string") {
      req = {
        action: actionOrRequest,
        args: maybeArgs ?? {},
        ...(maybeOptions ?? {}),
      };
    } else if (actionOrRequest && typeof actionOrRequest === "object") {
      req = {
        ...actionOrRequest,
        args: actionOrRequest.args !== undefined ? actionOrRequest.args : (actionOrRequest.payload ?? {}),
      };
    } else {
      return this._errorReply(WIDGET_API_ERRORS.INVALID_ACTION, "Action request must be a string or object", { at: now });
    }

    const requestId = req.request_id ?? req.requestId ?? req.id ?? null;
    const reqIdStr = requestId != null ? String(requestId) : null;
    const ifRevision = req.if_revision !== undefined ? req.if_revision : req.ifRevision;
    const fingerprint = JSON.stringify(
      plainState({
        action: req.action ?? null,
        args: req.args ?? {},
        if_revision: ifRevision ?? null,
        context: req.context ?? null,
      }),
    );

    // 1. Idempotency receipt lookup
    if (reqIdStr && this._receipts.has(reqIdStr)) {
      const cached = this._receipts.get(reqIdStr);
      if (cached.fingerprint === fingerprint) {
        return deepCopy(cached.reply);
      }
      return this._errorReply(
        WIDGET_API_ERRORS.ID_REUSED,
        `Request ID '${reqIdStr}' was already used for a different payload.`,
        { requestId: reqIdStr, at: now },
      );
    }

    const finish = reply => {
      if (reqIdStr) this._storeReceipt(reqIdStr, fingerprint, reply);
      return reply;
    };

    // 2. Sync external state before preconditions
    this._syncState();

    // 3. Expiry check (if sent_at supplied)
    if (req.sent_at != null) {
      const sentAt = Number(req.sent_at);
      if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > this.maxAgeMs) {
        return finish(
          this._errorReply(
            WIDGET_API_ERRORS.EXPIRED,
            "Request expired; inspect current state before retrying.",
            { requestId: reqIdStr, at: now },
          ),
        );
      }
    }

    // 4. Context check
    const activeContext = this.getContext();
    if (req.context && typeof req.context === "object") {
      if (Object.hasOwn(req.context, "space") && req.context.space !== activeContext.space) {
        return finish(
          this._errorReply(
            WIDGET_API_ERRORS.CONTEXT_CHANGED,
            `Context space mismatch: expected '${req.context.space}', active '${activeContext.space ?? null}'.`,
            {
              requestId: reqIdStr,
              at: now,
              details: { expected: req.context.space, active: activeContext.space ?? null },
            },
          ),
        );
      }
    }

    // 5. Action lookup
    const actionName = typeof req.action === "string" ? req.action : "";
    const handler = actionName && this._handlers.has(actionName) ? this._handlers.get(actionName) : null;
    if (!handler) {
      return finish(
        this._errorReply(
          WIDGET_API_ERRORS.INVALID_ACTION,
          `Unknown widget action: '${actionName || ""}'.`,
          { requestId: reqIdStr, at: now },
        ),
      );
    }

    // 6. Security & schema validation
    if (hasReservedKey(req.args)) {
      return finish(
        this._errorReply(
          WIDGET_API_ERRORS.INVALID_ARGUMENT,
          "Action arguments contain a reserved prototype key.",
          { requestId: reqIdStr, at: now },
        ),
      );
    }
    if (handler.schema) {
      const schemaError = validateSchema(req.args ?? {}, handler.schema);
      if (schemaError) {
        return finish(
          this._errorReply(WIDGET_API_ERRORS.INVALID_ARGUMENT, schemaError, {
            requestId: reqIdStr,
            at: now,
          }),
        );
      }
    }

    // 7. Optimistic concurrency (`if_revision`)
    const needsRevision =
      handler.requireRevision !== undefined ? Boolean(handler.requireRevision) : this.requireRevision;
    if (needsRevision && ifRevision == null) {
      return finish(
        this._errorReply(
          WIDGET_API_ERRORS.REVISION_REQUIRED,
          "Mutation requires if_revision from a fresh read.",
          { requestId: reqIdStr, at: now, details: { current_revision: this.revision } },
        ),
      );
    }
    if (ifRevision != null && ifRevision !== this.revision) {
      return finish(
        this._errorReply(
          WIDGET_API_ERRORS.CONFLICT,
          `Revision conflict: expected ${ifRevision}, current ${this.revision}.`,
          {
            requestId: reqIdStr,
            at: now,
            details: { expected_revision: ifRevision, current_revision: this.revision },
          },
        ),
      );
    }

    // 8. Busy guard
    if (this.isBusy()) {
      return finish(
        this._errorReply(
          WIDGET_API_ERRORS.BUSY,
          "Widget is busy with an active interaction or unsaved edit.",
          { requestId: reqIdStr, at: now },
        ),
      );
    }

    // 9. Execute synchronous action
    let setStateCalled = false;
    const prevState = deepCopy(this._state);
    const prevSerialized = this._serialized;
    const prevRevision = this.revision;

    const actionCtx = {
      id: this.id,
      revision: this.revision,
      context: activeContext,
      setState: next => {
        setStateCalled = true;
        return this.setState(next);
      },
    };

    try {
      const returned = handler.run(deepCopy(this._state), deepCopy(req.args ?? {}), actionCtx);
      if (returned && typeof returned.then === "function") {
        this._state = prevState;
        this._serialized = prevSerialized;
        this.revision = prevRevision;
        return finish(
          this._errorReply(
            WIDGET_API_ERRORS.ASYNC_UNSUPPORTED,
            "Widget actions must complete synchronously; use DataSourceController for async work.",
            { requestId: reqIdStr, at: now },
          ),
        );
      }

      let resultValue;
      if (setStateCalled) {
        resultValue = returned;
      } else if (isPlainObject(returned)) {
        this.setState(returned);
      } else if (returned !== undefined) {
        resultValue = returned;
      }

      // Sync external reader if attached
      this._syncState();

      const reply = {
        schema_version: WIDGET_API_VERSION,
        ok: true,
        target: this.id,
        instance: this.instance,
        ...(reqIdStr ? { request_id: reqIdStr } : {}),
        revision: this.revision,
        state: deepCopy(this._state),
        context: activeContext,
        at: now,
        ...(resultValue !== undefined ? { result: deepCopy(resultValue) } : {}),
      };
      return finish(reply);
    } catch (err) {
      this._state = prevState;
      this._serialized = prevSerialized;
      this.revision = prevRevision;
      return finish(
        this._errorReply(
          err?.code && WIDGET_API_ERRORS[err.code] ? err.code : WIDGET_API_ERRORS.ACTION_FAILED,
          String(err?.message ?? err),
          { requestId: reqIdStr, at: now },
        ),
      );
    }
  }

  /** Deterministic snapshot suitable for `workbench.ui.*` state exposure. */
  snapshot() {
    this._syncState();
    return plainState({
      schema_version: WIDGET_API_VERSION,
      id: this.id,
      instance: this.instance,
      type: this.type,
      title: this.title,
      revision: this.revision,
      busy: this.isBusy(),
      context: this.getContext(),
      actions: [...this._handlers.keys()].sort(),
      receipt_count: this._receipts.size,
      state: this._state,
    });
  }
}

export function createWidgetApi(options = {}) {
  return new WidgetApiController(options);
}

/**
 * Per-artifact / per-view serializable view state store (active tab, column widths,
 * sort order, collapsed groups, hidden series) kept separate from document data.
 */
export class ViewStateStore {
  constructor(
    id = "view-state",
    { defaults = {}, version = 1, storage = null, storageKey = null, now = () => Date.now() } = {},
  ) {
    this.id = String(id || "view-state");
    this.version = Number.isInteger(version) ? version : 1;
    this._defaults = plainState(isPlainObject(defaults) ? defaults : {});
    this._state = deepCopy(this._defaults);
    this._storage = storage;
    this._storageKey = storageKey ?? `herdr-ui.view-state.${this.id}`;
    this._now = typeof now === "function" ? now : () => Date.now();
    this._listeners = new Set();
    this.revision = 0;
    this.updatedAt = null;

    if (this._storage && typeof this._storage.getItem === "function") {
      try {
        const stored = this._storage.getItem(this._storageKey);
        if (stored) this.hydrate(stored, { merge: true, persist: false });
      } catch {
        // Ignore corrupted external storage on init and fall back to defaults.
      }
    }
  }

  _persist() {
    if (this._storage && typeof this._storage.setItem === "function") {
      try {
        this._storage.setItem(this._storageKey, this.serialize());
      } catch {
        // Storage persistence is best-effort.
      }
    }
  }

  _emit(type) {
    const snap = this.snapshot();
    for (const listener of [...this._listeners]) {
      try {
        listener(snap, { type, id: this.id });
      } catch {
        // Isolate subscriber failures.
      }
    }
    return snap;
  }

  subscribe(listener) {
    if (typeof listener !== "function") throw new TypeError("Listener must be a function");
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  get(key = undefined, fallback = undefined) {
    if (key === undefined) return deepCopy(this._state);
    if (Object.hasOwn(this._state, key)) return deepCopy(this._state[key]);
    if (Object.hasOwn(this._defaults, key)) return deepCopy(this._defaults[key]);
    return fallback;
  }

  set(key, value) {
    const k = String(key ?? "");
    if (!k || RESERVED_KEYS.has(k)) {
      throw new Error(`Invalid view-state key: '${k}'`);
    }
    const next = plainState(value);
    if (JSON.stringify(this._state[k]) === JSON.stringify(next) && Object.hasOwn(this._state, k)) {
      return this.snapshot();
    }
    this._state[k] = next;
    this.revision += 1;
    this.updatedAt = this._now();
    this._persist();
    return this._emit("set");
  }

  patch(partial = {}) {
    if (!isPlainObject(partial)) {
      throw new TypeError("ViewStateStore.patch expects a plain object");
    }
    let changed = false;
    const next = { ...this._state };
    for (const [key, raw] of Object.entries(partial)) {
      if (RESERVED_KEYS.has(key)) {
        throw new Error(`Invalid view-state key: '${key}'`);
      }
      if (raw === undefined) {
        if (Object.hasOwn(next, key)) {
          delete next[key];
          changed = true;
        }
      } else {
        const normalized = plainState(raw);
        if (JSON.stringify(next[key]) !== JSON.stringify(normalized) || !Object.hasOwn(next, key)) {
          next[key] = normalized;
          changed = true;
        }
      }
    }
    if (changed) {
      this._state = next;
      this.revision += 1;
      this.updatedAt = this._now();
      this._persist();
      this._emit("patch");
    }
    return this.snapshot();
  }

  reset(keys = null) {
    if (Array.isArray(keys)) {
      for (const key of keys) {
        if (RESERVED_KEYS.has(key)) continue;
        if (Object.hasOwn(this._defaults, key)) this._state[key] = deepCopy(this._defaults[key]);
        else delete this._state[key];
      }
    } else {
      this._state = deepCopy(this._defaults);
    }
    this.revision += 1;
    this.updatedAt = this._now();
    this._persist();
    return this._emit("reset");
  }

  serialize() {
    return JSON.stringify(
      plainState({
        schema_version: 1,
        id: this.id,
        version: this.version,
        revision: this.revision,
        updatedAt: this.updatedAt,
        state: this._state,
      }),
    );
  }

  hydrate(raw, { merge = false, persist = true } = {}) {
    let parsed;
    try {
      parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (err) {
      return { ok: false, error: `Invalid JSON: ${err.message}`, state: this.get() };
    }
    if (!isPlainObject(parsed)) {
      return { ok: false, error: "Hydration payload must be an object", state: this.get() };
    }
    if (hasReservedKey(parsed)) {
      return { ok: false, error: "Hydration payload contains reserved keys", state: this.get() };
    }
    const incoming = isPlainObject(parsed.state) ? parsed.state : parsed;
    const sanitized = plainState(incoming);
    this._state = merge
      ? { ...deepCopy(this._defaults), ...this._state, ...sanitized }
      : { ...deepCopy(this._defaults), ...sanitized };
    this.revision += 1;
    this.updatedAt = this._now();
    if (persist) this._persist();
    this._emit("hydrate");
    return { ok: true, state: this.get() };
  }

  snapshot() {
    return plainState({
      id: this.id,
      version: this.version,
      revision: this.revision,
      updatedAt: this.updatedAt,
      state: this._state,
    });
  }

  close() {
    this._listeners.clear();
  }
}

export function createViewStateStore(id = "view-state", options = {}) {
  return new ViewStateStore(id, options);
}

/**
 * Persistent notification / attention inbox controller layered cleanly beside ToastCenter.
 * Maintains bounded history, unread tracking, severity filtering, and multi-instance IDs.
 */
export class NotificationInboxController {
  constructor({ id = "notifications", maxItems = 100, now = () => Date.now() } = {}) {
    this.id = String(id || "notifications");
    this.maxItems = Math.max(1, Math.floor(Number(maxItems) || 100));
    this._now = typeof now === "function" ? now : () => Date.now();
    this._items = [];
    this._listeners = new Set();
    this._seq = 0;
    this.revision = 0;
  }

  _emit(type) {
    const snap = this.snapshot();
    for (const listener of [...this._listeners]) {
      try {
        listener(snap, { type, id: this.id });
      } catch {
        // Isolate subscriber failures.
      }
    }
    return snap;
  }

  subscribe(listener) {
    if (typeof listener !== "function") throw new TypeError("Listener must be a function");
    this._listeners.add(listener);
    return () => {
      this._listeners.delete(listener);
    };
  }

  get unreadCount() {
    let count = 0;
    for (const item of this._items) if (!item.read) count += 1;
    return count;
  }

  get count() {
    return this._items.length;
  }

  get items() {
    return this._items.map(item => deepCopy(item));
  }

  countsByLevel() {
    const counts = { all: this._items.length, unread: 0, info: 0, success: 0, warning: 0, error: 0 };
    for (const item of this._items) {
      if (!item.read) counts.unread += 1;
      if (Object.hasOwn(counts, item.level)) counts[item.level] += 1;
    }
    return counts;
  }

  push({
    id = null,
    title,
    description = "",
    level = "info",
    source = "",
    action = null,
    meta = null,
    read = false,
    createdAt = undefined,
  } = {}) {
    if (typeof title !== "string" || !title.trim()) {
      throw new Error("Notification requires a non-empty title");
    }
    if (!NOTIFICATION_LEVELS.includes(level)) {
      throw new Error(`Unknown notification level: '${level}'`);
    }
    const itemId = id ? String(id) : `${this.id}-n-${++this._seq}`;
    const item = {
      id: itemId,
      title: title.trim(),
      description: String(description ?? ""),
      level,
      source: String(source ?? ""),
      read: Boolean(read),
      createdAt: createdAt !== undefined && Number.isFinite(Number(createdAt)) ? Number(createdAt) : this._now(),
      action: action ? plainState(action) : null,
      meta: meta ? plainState(meta) : null,
    };

    // Replace existing item with identical ID if present, otherwise prepend newest-first.
    const existingIdx = this._items.findIndex(entry => entry.id === itemId);
    if (existingIdx >= 0) this._items.splice(existingIdx, 1);
    this._items.unshift(item);

    // Enforce bounded max history.
    if (this._items.length > this.maxItems) {
      this._items.length = this.maxItems;
    }

    this.revision += 1;
    this._emit("push");
    return deepCopy(item);
  }

  markRead(itemId) {
    const item = this._items.find(entry => entry.id === String(itemId));
    if (!item || item.read) return false;
    item.read = true;
    this.revision += 1;
    this._emit("markRead");
    return true;
  }

  markUnread(itemId) {
    const item = this._items.find(entry => entry.id === String(itemId));
    if (!item || !item.read) return false;
    item.read = false;
    this.revision += 1;
    this._emit("markUnread");
    return true;
  }

  markAllRead({ level = null } = {}) {
    let changed = 0;
    for (const item of this._items) {
      if (level && level !== "all" && item.level !== level) continue;
      if (!item.read) {
        item.read = true;
        changed += 1;
      }
    }
    if (changed > 0) {
      this.revision += 1;
      this._emit("markAllRead");
    }
    return changed;
  }

  dismiss(itemId) {
    const idx = this._items.findIndex(entry => entry.id === String(itemId));
    if (idx < 0) return false;
    this._items.splice(idx, 1);
    this.revision += 1;
    this._emit("dismiss");
    return true;
  }

  clear({ onlyRead = false, level = null } = {}) {
    const before = this._items.length;
    this._items = this._items.filter(item => {
      if (onlyRead && !item.read) return true;
      if (level && level !== "all" && item.level !== level) return true;
      return false;
    });
    const removed = before - this._items.length;
    if (removed > 0) {
      this.revision += 1;
      this._emit("clear");
    }
    return removed;
  }

  filter({ level = "all", unreadOnly = false, query = "", source = null } = {}) {
    const terms = String(query ?? "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return this._items
      .filter(item => {
        if (level && level !== "all" && item.level !== level) return false;
        if (unreadOnly && item.read) return false;
        if (source && item.source !== source) return false;
        if (terms.length > 0) {
          const hay = `${item.title} ${item.description} ${item.source} ${item.level}`.toLowerCase();
          if (!terms.every(term => hay.includes(term))) return false;
        }
        return true;
      })
      .map(item => deepCopy(item));
  }

  snapshot() {
    return plainState({
      id: this.id,
      maxItems: this.maxItems,
      total: this._items.length,
      unreadCount: this.unreadCount,
      counts: this.countsByLevel(),
      revision: this.revision,
      items: this._items,
    });
  }

  close() {
    this._listeners.clear();
  }
}

export function createNotificationInbox(options = {}) {
  return new NotificationInboxController(options);
}
