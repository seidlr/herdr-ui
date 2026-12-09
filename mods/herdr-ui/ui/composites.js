import { View, div, svg, PathBuilder, Background } from "gpui-kit";
import {
  Button as NativeButton,
  Checkbox,
  Input,
  InputState,
  Popover,
  ScrollHandle,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  h_flex,
  v_flex,
} from "gpui-base";
import { settings, theme } from "herdr";
import { iconPath } from "./config.js";
import { scopeUI } from "./lifecycle.js";
import { Badge, Kbd, text } from "./core.js";
import {
  brushWindow,
  clamp,
  columnWidth,
  computeAggregates,
  computeDomain,
  exportTableData,
  filterSort,
  formatDuration,
  formatTime,
  groupRows,
  matchingCommands,
  nearestPoint,
  paginate,
  seriesSegments,
  timeWindow,
} from "./model.js";
import { SparklineController } from "./sparkline.js";

const pct = value => `${value}%`;
const seriesColor = (series, t) => t[series?.color ?? "ansi4"] ?? series?.color ?? t.accent;

function toolbarButton(id, label, onClick, t, selected = false) {
  return NativeButton.new(id)
    .h(28)
    .flex_none()
    .px(9)
    .rounded(6)
    .text_size(11.5)
    .font_medium()
    .bg(selected ? t.selected : t.background)
    .text_color(selected ? t.foreground : t.muted)
    .selected(selected)
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(label)
    .on_click(onClick)
    .child(label);
}

function statusVariant(value) {
  const key = String(value ?? "").trim().toLowerCase();
  if (["success", "passed", "ok", "healthy", "active", "ready"].includes(key)) return { variant: "success", dot: true };
  if (["failed", "error", "down", "critical", "rejected"].includes(key)) return { variant: "error", dot: true };
  if (["running", "working", "in_progress", "building", "syncing"].includes(key)) return { variant: "working", dot: true };
  if (["warning", "degraded", "blocked", "paused"].includes(key)) return { variant: "warning", dot: true };
  if (["done", "completed", "merged"].includes(key)) return { variant: "done", dot: true };
  if (["info", "queued", "scheduled"].includes(key)) return { variant: "info", dot: true };
  return { variant: "neutral", dot: true };
}

function statusLabel(value, labels = null) {
  if (value == null || value === "") return "—";
  if (labels && Object.prototype.hasOwnProperty.call(labels, value)) return String(labels[value]);
  const raw = String(value);
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatAxisNumber(value) {
  if (!Number.isFinite(value)) return "";
  const abs = Math.abs(value);
  if (abs >= 100 || Number.isInteger(value)) return String(Math.round(value));
  if (abs >= 10) return value.toFixed(1);
  return value.toFixed(2);
}

function normalizeStatusFilters(filters) {
  if (!Array.isArray(filters) || !filters.length) return [];
  return filters.map(item =>
    typeof item === "string"
      ? { value: item, label: statusLabel(item) }
      : { value: item.value, label: item.label ?? statusLabel(item.value) }
  );
}

/**
 * Controlled, keyboard-accessible tab strip with pill and underline variants.
 * Owns focus handles per tab item; call `close()` (or attach to `UIHost`) on teardown.
 */
export class TabStripController {
  init({
    id = "tabs",
    items = [],
    value = undefined,
    variant = "pill",
    accessibilityLabel = "Tabs",
    onChange = null,
    expose = false,
    scope = null,
  } = {}, cx) {
    this.id = id;
    this.items = Array.isArray(items) ? items : [];
    this.variant = variant;
    this.accessibilityLabel = accessibilityLabel;
    this.onChange = onChange;
    this.expose = Boolean(expose);
    this.scope = scope;
    this.value = this.items.some(item => item.id === value && !item.disabled)
      ? value
      : this.items.find(item => !item.disabled)?.id ?? null;
    this.handles = this.items.map(() => cx.focus_handle());
  }

  setValue(id, cx = null) {
    const match = this.items.find(item => item.id === id && !item.disabled);
    if (!match) return false;
    this.value = match.id;
    cx?.notify();
    return true;
  }

  setItems(items, cx) {
    for (const handle of this.handles ?? []) handle.release();
    this.items = Array.isArray(items) ? items : [];
    this.handles = this.items.map(() => cx.focus_handle());
    if (!this.items.some(item => item.id === this.value && !item.disabled)) {
      this.value = this.items.find(item => !item.disabled)?.id ?? null;
    }
    cx?.notify();
  }

  choose(index, cx, focus = false) {
    const item = this.items[index];
    if (!item || item.disabled) return;
    this.value = item.id;
    if (focus) this.handles[index]?.focus();
    this.onChange?.(item.id, cx);
    cx?.notify();
  }

  key(event, index, cx) {
    const enabled = this.items.map((item, i) => (!item.disabled ? i : -1)).filter(i => i >= 0);
    if (!enabled.length) return;
    const current = enabled.indexOf(index);
    let target;
    if (event.key === "left") target = enabled[(current - 1 + enabled.length) % enabled.length];
    else if (event.key === "right") target = enabled[(current + 1) % enabled.length];
    else if (event.key === "home") target = enabled[0];
    else if (event.key === "end") target = enabled[enabled.length - 1];
    else if (event.key === "enter" || event.key === "space") target = index;
    else return;
    this.choose(target, cx, true);
    cx.stop_propagation();
  }

  render(cx) {
    const t = theme();
    const underlined = this.variant === "underline";
    scopeUI(
      `tabs.${this.id}`,
      {
        mounted: true,
        id: this.id,
        value: this.value,
        variant: this.variant,
        items: this.items.map(item => ({ id: item.id, label: item.label, disabled: Boolean(item.disabled) })),
      },
      { expose: this.expose, scope: this.scope }
    );
    return Tabs.new(this.id)
      .flex()
      .w_full()
      .gap(underlined ? 14 : 4)
      .p(underlined ? 0 : 4)
      .rounded(underlined ? 0 : 9)
      .bg(underlined ? t.background : t.raised)
      .accessibility_label(this.accessibilityLabel)
      .children(this.items.map((item, index) => {
        const selected = item.id === this.value;
        const tab = Tab.new(`${this.id}-${item.id}`)
          .selected(selected)
          .set_position(index + 1, this.items.length)
          .h(34)
          .w_full()
          .min_w(0)
          .px(10)
          .rounded(underlined ? 0 : 6)
          .text_color(selected ? t.foreground : t.muted)
          .bg(selected && !underlined ? t.background : underlined ? t.background : t.raised)
          .when(underlined, el => el.border_b(2).border_color(selected ? t.accent : t.border))
          .when(selected && !underlined, el => el.border_1().border_color(t.border))
          .when(!selected && !item.disabled, el => el.hover(s => s.bg(t.hover)))
          .when(Boolean(item.disabled), el => el.opacity(0.45))
          .disabled(Boolean(item.disabled))
          .accessibility_label(`${item.label}${item.disabled ? "; unavailable" : ""}`)
          .on_click((_e, cx) => this.choose(index, cx, true))
          .child(
            h_flex()
              .gap(7)
              .items_center()
              .justify_center()
              .when(Boolean(item.icon), el => el.child(svg(iconPath(item.icon)).size(14).text_color(selected ? t.accent : t.muted)))
              .child(text(item.label, selected ? t.foreground : t.muted, 12).truncate().font_medium())
              .when(item.badge != null, el => el.child(Badge(String(item.badge), { variant: selected ? "info" : "neutral" })))
          );
        // Native Tab does not wire track_focus/tab_index; wrapper owns keyboard focus.
        return div()
          .id(`${this.id}-${item.id}-focus`)
          .flex_1()
          .min_w(0)
          .rounded(underlined ? 0 : 6)
          .track_focus(this.handles[index])
          .tab_index(selected && !item.disabled ? 0 : -1)
          .focus(s => s.border_1().border_color(t.accent))
          .on_key_down((e, cx) => this.key(e, index, cx))
          .child(tab);
      }));
  }

  close() {
    for (const handle of this.handles ?? []) handle.release();
    this.handles = [];
    scopeUI(`tabs.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
  }
}

export class TabStrip extends View {
  init(props, cx) { this.controller = new TabStripController(); this.controller.init(props, cx); }
  update(props) { if (props?.value !== undefined) this.controller.setValue(props.value); }
  render(cx) { return this.controller.render(cx); }
  close() { this.controller?.close(); }
}

function formatAggregateValue(value, column) {
  if (value === null || value === undefined) return "—";
  if (column?.type === "duration" && Number.isFinite(Number(value))) {
    return formatDuration(Number(value));
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (Number.isInteger(value)) return String(value);
    return Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
  }
  return String(value);
}

function formatColumnFilterChip(column, key, spec) {
  const label = column?.label ?? key;
  if (Array.isArray(spec)) return `${label}: ${spec.join(", ")}`;
  if (spec && typeof spec === "object") {
    if (spec.op) return `${label} ${spec.op} ${spec.value ?? ""}`.trim();
    const min = spec.min !== undefined && spec.min !== null && spec.min !== "" ? spec.min : "−∞";
    const max = spec.max !== undefined && spec.max !== null && spec.max !== "" ? spec.max : "∞";
    return `${label}: ${min}..${max}`;
  }
  if (typeof spec === "function") return `${label}: custom`;
  return `${label}: ${spec}`;
}

/**
 * Multi-instance-safe interactive data table with search, optional status & per-column filters,
 * sortable & resizable columns, row grouping & column aggregates, CSV/JSON export, LinkBus
 * selection/filter binding, inline sparklines, pagination, selection, and expandable details.
 * Every GPUI element ID is prefixed with `${this.id}-` so multiple tables coexist cleanly.
 */
export class DataTableController {
  init({
    id = "data-table",
    title = "",
    subtitle = "",
    placeholder = "Search…",
    emptyTitle = "No matching rows",
    emptyBody = "Try adjusting your search or filters.",
    rows = [],
    columns = [],
    searchKeys = [],
    statusFilters = null,
    statusKey = "status",
    columnFilters = null,
    groupBy = null,
    aggregates = null,
    showAggregates = true,
    exportable = false,
    onExport = null,
    linkBus = null,
    linkSource = null,
    compactWidth = 420,
    pageSize = 8,
    selectable = true,
    expandable = true,
    renderCell = null,
    renderDetails = null,
    onRowClick = null,
    onSelectChange = null,
    expose = false,
    scope = null,
  } = {}, cx) {
    this.id = id;
    this.title = title;
    this.subtitle = subtitle;
    this.placeholder = placeholder;
    this.emptyTitle = emptyTitle;
    this.emptyBody = emptyBody;
    this.rows = Array.isArray(rows) ? rows : [];
    this.columns = (Array.isArray(columns) ? columns : []).map(column => ({
      ...column,
      sortable: column.sortable ?? (column.type !== "sparkline" || Boolean(column.sparkline?.sortBy)),
    }));
    this.searchColumns = [
      ...this.columns,
      ...(Array.isArray(searchKeys) ? searchKeys : [])
        .filter(key => !this.columns.some(c => c.key === key))
        .map(key => ({ key })),
    ];
    this.statusFilters = normalizeStatusFilters(statusFilters);
    this.statusKey = statusKey;
    this.columnFilters = columnFilters && typeof columnFilters === "object" ? { ...columnFilters } : {};
    this.groupBy = groupBy ?? null;
    this.collapsedGroups = new Set();
    this.aggregates = aggregates && typeof aggregates === "object" ? { ...aggregates } : null;
    this.showAggregates = showAggregates !== false;
    this.exportable = Boolean(exportable || onExport);
    this.onExport = onExport;
    this.linkBus = linkBus ?? null;
    this.linkSource = linkSource ?? this.id;
    this.compactWidth = Number.isFinite(compactWidth) && compactWidth > 0 ? compactWidth : 420;
    this.width = null;
    this.pageSize = Math.max(1, pageSize || 8);
    this.selectable = Boolean(selectable);
    this.expandable = Boolean(expandable);
    this.renderCell = renderCell;
    this.renderDetails = renderDetails;
    this.onRowClick = onRowClick;
    this.onSelectChange = onSelectChange;
    this.expose = Boolean(expose);
    this.scope = scope;

    this.sparks = new Map();
    this.widths = Object.fromEntries(this.columns.map(column => [column.key, column.width ?? 120]));
    this.handles = Object.fromEntries(this.columns.map(column => [column.key, cx.focus_handle()]));
    this.query = InputState.new({ placeholder: this.placeholder });
    this.query.on("change", (_event, cx) => {
      this.page = 1;
      this.expanded = new Set();
      cx.notify();
    });
    const firstSortable = this.columns.find(col => col.sortable !== false);
    this.sort = { key: firstSortable?.key ?? this.columns[0]?.key ?? "", direction: "asc" };
    this.status = "all";
    this.page = 1;
    this.selected = new Set();
    this.expanded = new Set();
    this.drag = null;
    this.lastSparkSelection = null;

    this._unsubscribeLink = null;
    if (this.linkBus && typeof this.linkBus.subscribe === "function") {
      this._unsubscribeLink = this.linkBus.subscribe(
        ["select", "filter", "clear"],
        event => this._handleLinkEvent(event),
        { source: this.linkSource }
      );
    }
  }

  _handleLinkEvent(event) {
    if (!event) return;
    if (event.channel === "select") {
      const incoming = Array.isArray(event.payload?.ids) ? event.payload.ids : [];
      const validIds = new Set(this.rows.map(row => row.id));
      this.selected = new Set(incoming.filter(id => validIds.has(id)));
      this.onSelectChange?.([...this.selected], null);
    } else if (event.channel === "filter") {
      const incoming = event.payload?.filters;
      if (incoming && typeof incoming === "object") {
        const colKeys = new Set(this.columns.map(col => col.key));
        const nextFilters = {};
        for (const [k, v] of Object.entries(incoming)) {
          if (colKeys.has(k)) nextFilters[k] = v;
        }
        this.columnFilters = nextFilters;
        if (this.statusFilters.length > 0 && Object.hasOwn(incoming, this.statusKey)) {
          this.status = incoming[this.statusKey] ?? "all";
        }
        this.page = 1;
      }
    } else if (event.channel === "clear") {
      const ch = event.payload?.channel ?? "all";
      if (ch === "all" || ch === "select") {
        this.selected.clear();
        this.onSelectChange?.([], null);
      }
      if (ch === "all" || ch === "filter") {
        this.columnFilters = {};
        this.status = "all";
        this.page = 1;
      }
    }
  }

  setRows(rows) {
    this.rows = Array.isArray(rows) ? rows : [];
    const ids = new Set(this.rows.map(row => row.id));
    for (const key of this.sparks.keys()) {
      const [rowId] = JSON.parse(key);
      if (!ids.has(rowId)) this.sparks.delete(key);
    }
    this.selected = new Set([...this.selected].filter(id => ids.has(id)));
    this.expanded = new Set([...this.expanded].filter(id => ids.has(id)));
  }

  update(props) {
    if (!props) return;
    if (props.rows) this.setRows(props.rows);
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (props.statusFilters !== undefined) this.statusFilters = normalizeStatusFilters(props.statusFilters);
    if (props.columnFilters !== undefined) {
      this.columnFilters = props.columnFilters && typeof props.columnFilters === "object" ? { ...props.columnFilters } : {};
      this.page = 1;
    }
    if (props.groupBy !== undefined) {
      this.groupBy = props.groupBy ?? null;
      this.collapsedGroups.clear();
      this.page = 1;
    }
    if (props.aggregates !== undefined) {
      this.aggregates = props.aggregates && typeof props.aggregates === "object" ? { ...props.aggregates } : null;
    }
    if (props.pageSize != null) this.pageSize = Math.max(1, props.pageSize);
    if (props.action === "blur") for (const spark of this.sparks.values()) spark.blur();
    if (props.action === "reset") {
      this.query?.set_value("");
      this.status = "all";
      this.columnFilters = {};
      this.groupBy = null;
      this.collapsedGroups.clear();
      this.page = 1;
      const firstSortable = this.columns.find(col => col.sortable !== false);
      this.sort = { key: firstSortable?.key ?? this.columns[0]?.key ?? "", direction: "asc" };
      this.selected.clear();
      this.expanded.clear();
      this.sparks.clear();
      this.lastSparkSelection = null;
      this.widths = Object.fromEntries(this.columns.map(column => [column.key, column.width ?? 120]));
    }
  }

  setColumnFilter(colKey, value, cx = null) {
    if (!colKey) return;
    const isEmpty =
      value === undefined ||
      value === null ||
      value === "" ||
      value === "all" ||
      (Array.isArray(value) && value.length === 0);
    if (isEmpty) {
      delete this.columnFilters[colKey];
    } else {
      this.columnFilters[colKey] = value;
    }
    this.page = 1;
    this.linkBus?.filter?.(this.linkSource, colKey, isEmpty ? null : value);
    cx?.notify?.();
  }

  clearColumnFilters(cx = null) {
    this.columnFilters = {};
    this.page = 1;
    this.linkBus?.clear?.(this.linkSource, "filter");
    cx?.notify?.();
  }

  setGroupBy(colKey, cx = null) {
    this.groupBy = colKey || null;
    this.collapsedGroups.clear();
    this.page = 1;
    cx?.notify?.();
  }

  toggleGroup(groupKey, cx = null) {
    const key = String(groupKey);
    if (this.collapsedGroups.has(key)) this.collapsedGroups.delete(key);
    else this.collapsedGroups.add(key);
    cx?.notify?.();
  }

  filtered() {
    return filterSort(
      this.rows,
      this.searchColumns,
      this.query.value(),
      this.status,
      this.sort,
      this.statusKey,
      this.columnFilters
    );
  }

  grouped() {
    if (!this.groupBy) return [];
    return groupRows(this.filtered(), this.groupBy, {
      columns: this.columns,
      collapsedGroups: this.collapsedGroups,
      aggregates: this.aggregates,
    });
  }

  computeAggregates(scope = "filtered") {
    let targetRows;
    if (scope === "selected") {
      targetRows = this.rows.filter(row => this.selected.has(row.id));
    } else if (scope === "all") {
      targetRows = this.rows;
    } else {
      targetRows = this.filtered();
    }
    return computeAggregates(targetRows, this.columns, this.aggregates);
  }

  exportData(format = "csv", { scope = "filtered", ...options } = {}) {
    let targetRows;
    if (scope === "selected") {
      targetRows = this.rows.filter(row => this.selected.has(row.id));
    } else if (scope === "all") {
      targetRows = this.rows;
    } else {
      targetRows = this.filtered();
    }
    return exportTableData(targetRows, this.columns, format, options);
  }

  view() {
    return paginate(this.filtered(), this.page, this.pageSize);
  }

  clearFilters(cx) {
    this.query.set_value("");
    this.status = "all";
    this.columnFilters = {};
    this.page = 1;
    this.linkBus?.clear?.(this.linkSource, "filter");
    cx?.notify?.();
  }

  toggleSelect(rowId, checked, cx) {
    if (checked) this.selected.add(rowId);
    else this.selected.delete(rowId);
    const ids = [...this.selected];
    this.onSelectChange?.(ids, cx);
    this.linkBus?.select?.(this.linkSource, ids);
    cx?.notify?.();
  }

  spark(row, column) {
    const key = JSON.stringify([row.id, column.key]);
    const options = {
      ...column.sparkline,
      id: `${this.id}-spark-${row.id}-${column.key}`,
      values: row[column.key] ?? [],
      height: column.sparkline?.height ?? 28,
      rowId: row.id,
      columnKey: column.key,
      label: `${row.name ?? row.title ?? row.id} · ${column.label}`,
      expose: false,
      onHover: point => column.sparkline?.onHover?.(point, row),
      onSelect: point => {
        this.lastSparkSelection = point ? { row_id: row.id, column: column.key, ...point } : null;
        column.sparkline?.onSelect?.(point, row);
      },
    };
    if (!this.sparks.has(key)) this.sparks.set(key, new SparklineController(options));
    else this.sparks.get(key).configure(options);
    return this.sparks.get(key);
  }

  resize(column, width, cx) {
    this.widths[column.key] = columnWidth(column, width);
    cx?.notify();
  }

  checkbox(id, checked, label, callback, t) {
    return Checkbox.new(id)
      .checked(checked)
      .size(24)
      .flex()
      .items_center()
      .justify_center()
      .accessibility_label(label)
      .on_change(callback)
      .focus(s => s.bg(t.selected))
      .child(
        div()
          .size(14)
          .rounded(3)
          .border_1()
          .border_color(checked ? t.accent : t.input)
          .bg(checked ? t.accent : t.background)
          .flex()
          .items_center()
          .justify_center()
          .text_size(10)
          .text_color(t.accent_foreground)
          .child(checked ? "✓" : "")
      );
  }

  renderGroupHeader(group, groupIndex, rowIndex, width, t) {
    const colMap = new Map(this.columns.map(col => [col.key, col]));
    const aggSummary = Object.entries(group.aggregates ?? {})
      .filter(([, val]) => val !== null && val !== undefined)
      .map(([key, val]) => `${colMap.get(key)?.label ?? key}: ${formatAggregateValue(val, colMap.get(key))}`)
      .join(" · ");

    return TableRow.new(`${this.id}-group-${groupIndex}`, rowIndex)
      .flex()
      .h(34)
      .flex_none()
      .bg(t.surface)
      .border_b(1)
      .border_color(t.border)
      .child(
        TableCell.new(`${this.id}-group-cell-${groupIndex}`, 1)
          .w(Math.max(width, 200))
          .px(10)
          .flex()
          .items_center()
          .child(
            NativeButton.new(`${this.id}-group-toggle-${groupIndex}`)
              .w_full()
              .h_full()
              .flex()
              .items_center()
              .gap(8)
              .hover(s => s.bg(t.hover))
              .focus(s => s.border_1().border_color(t.accent))
              .accessibility_label(`${group.collapsed ? "Expand" : "Collapse"} group ${group.label}`)
              .on_click((_event, cx) => this.toggleGroup(group.key, cx))
              .child(
                svg(iconPath(group.collapsed ? "chevron-right" : "chevron-down"))
                  .size(10)
                  .text_color(t.muted)
              )
              .child(text(group.label, t.foreground, 12).font_semibold().truncate())
              .child(Badge(String(group.count), { id: `${this.id}-group-count-${groupIndex}`, variant: "neutral" }))
              .when(Boolean(aggSummary), el =>
                el.child(text(aggSummary, t.dim, 11).flex_1().text_right().truncate())
              )
          )
      );
  }

  renderAggregateRow(aggregates, rowIndex, t) {
    let colNum = 1;
    const row = TableRow.new(`${this.id}-aggregates-row`, rowIndex)
      .flex()
      .h(34)
      .flex_none()
      .bg(t.raised)
      .border_t(1)
      .border_color(t.border);

    if (this.selectable) {
      row.child(TableCell.new(`${this.id}-agg-lead-select`, colNum++).w(30).flex_none());
    }
    if (this.expandable) {
      row.child(TableCell.new(`${this.id}-agg-lead-expand`, colNum++).w(24).flex_none());
    }

    for (const [idx, column] of this.columns.entries()) {
      const hasVal = Object.hasOwn(aggregates, column.key);
      const val = hasVal ? formatAggregateValue(aggregates[column.key], column) : (idx === 0 ? "Summary" : "");
      row.child(
        TableCell.new(`${this.id}-agg-cell-${column.key}`, colNum++)
          .w(this.widths[column.key])
          .flex_none()
          .px(10)
          .flex()
          .items_center()
          .min_w(0)
          .child(
            text(val, hasVal ? t.foreground : t.dim, 11)
              .font_semibold()
              .w_full()
              .truncate()
              .when(column.type === "duration" || column.type === "number", el => el.text_right())
          )
      );
    }
    return row;
  }

  _triggerExport(format, cx) {
    const scope = this.selected.size > 0 ? "selected" : "filtered";
    const payload = this.exportData(format, { scope });
    if (typeof this.onExport === "function") {
      this.onExport(payload, format, scope, cx);
    } else if (typeof cx?.write_to_clipboard === "function") {
      cx.write_to_clipboard(payload);
    }
    cx?.notify?.();
    return payload;
  }

  render(cx) {
    const t = theme();
    const compact = this.width !== null && this.width <= this.compactWidth;
    const filtered = this.filtered();
    const groups = this.groupBy ? this.grouped() : null;
    const view = paginate(filtered, this.page, this.pageSize);
    const activeRows = groups
      ? groups.flatMap(g => (g.collapsed ? [] : g.rows))
      : view.rows;
    const visible = new Set(activeRows.map(row => row.id));
    for (const [, spark] of this.sparks) {
      if (!visible.has(spark.options.rowId)) spark.blur();
    }
    const sparkCols = this.columns.filter(c => c.type === "sparkline");
    for (const row of activeRows) {
      for (const col of sparkCols) this.spark(row, col);
    }

    const aggregates = this.showAggregates ? computeAggregates(filtered, this.columns, this.aggregates) : {};
    const hasAggregates = Object.keys(aggregates).length > 0;
    const activeColFilterEntries = Object.entries(this.columnFilters ?? {}).filter(
      ([, v]) => v !== undefined && v !== null && v !== "" && v !== "all" && !(Array.isArray(v) && v.length === 0)
    );
    const hasAnyFilter = Boolean(this.query.value()) || this.status !== "all" || activeColFilterEntries.length > 0;

    scopeUI(
      `table.${this.id}`,
      {
        mounted: true,
        id: this.id,
        title: this.title,
        query: this.query.value(),
        status_filter: this.status,
        column_filters: this.columnFilters,
        group_by: this.groupBy,
        collapsed_groups: [...this.collapsedGroups],
        aggregates: hasAggregates ? aggregates : null,
        sort: this.sort,
        page: view.page,
        pages: view.pages,
        page_size: this.pageSize,
        row_count: this.rows.length,
        filtered_count: filtered.length,
        visible_row_ids: activeRows.map(row => row.id),
        selected_row_ids: [...this.selected],
        expanded_row_ids: [...this.expanded],
        column_widths: this.widths,
        resizing_column: this.drag?.column?.key ?? null,
        last_sparkline_selection: this.lastSparkSelection ?? null,
      },
      { expose: this.expose, scope: this.scope }
    );

    const leadWidth = (this.selectable ? 30 : 0) + (this.expandable ? 24 : 0);
    const width = this.columns.reduce((sum, column) => sum + this.widths[column.key], leadWidth);
    const extraCols = (this.selectable ? 1 : 0) + (this.expandable ? 1 : 0);
    const allSelected = activeRows.length > 0 && activeRows.every(row => this.selected.has(row.id));

    let colNum = 1;
    const heading = TableRow.new(`${this.id}-head-row`, 1).flex().h(34).bg(t.raised).text_color(t.muted);
    if (this.selectable) {
      heading.child(
        TableHead.new(`${this.id}-head-select`, colNum++)
          .w(30)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .child(
            this.checkbox(
              `${this.id}-select-page`,
              allSelected,
              "Select rows on this page",
              (checked, cx) => {
                for (const row of activeRows) {
                  if (checked) this.selected.add(row.id);
                  else this.selected.delete(row.id);
                }
                const ids = [...this.selected];
                this.onSelectChange?.(ids, cx);
                this.linkBus?.select?.(this.linkSource, ids);
                cx.notify();
              },
              t
            )
          )
      );
    }
    if (this.expandable) {
      heading.child(TableHead.new(`${this.id}-head-expand`, colNum++).w(24).flex_none());
    }

    for (const column of this.columns) {
      const sorted = this.sort.key === column.key;
      const resize = div()
        .id(`${this.id}-resize-${column.key}`)
        .absolute()
        .top(0)
        .bottom(0)
        .right(0)
        .w(6)
        .cursor_col_resize()
        .role("splitter")
        .accessibility_label(`Resize ${column.label}; Left and Right change width`)
        .track_focus(this.handles[column.key])
        .tab_index(0)
        .hover(s => s.bg(t.accent))
        .focus(s => s.bg(t.accent))
        .tooltip("Drag to resize · double-click to reset")
        .on_key_down((event, cx) => {
          if (event.key === "left" || event.key === "right") {
            this.resize(column, this.widths[column.key] + (event.key === "right" ? 10 : -10), cx);
          } else if (event.key === "home") {
            this.resize(column, column.width ?? 120, cx);
          } else return;
          cx.stop_propagation();
        })
        .on_mouse_down("left", (event, cx) => {
          cx.stop_propagation();
          this.handles[column.key]?.focus();
          if (event.click_count === 2) {
            this.drag = null;
            this.resize(column, column.width ?? 120, cx);
            return;
          }
          this.drag = { column, startX: event.position.x, startWidth: this.widths[column.key], zoom: settings().zoom };
          cx.notify();
        });

      heading.child(
        TableHead.new(`${this.id}-head-${column.key}`, colNum++)
          .w(this.widths[column.key])
          .flex_none()
          .relative()
          .flex()
          .items_center()
          .pr(6)
          .child(
            NativeButton.new(`${this.id}-sort-${column.key}`)
              .h_full()
              .w_full()
              .px(10)
              .text_size(11)
              .text_color(sorted ? t.foreground : t.muted)
              .disabled(column.sortable === false)
              .when(column.sortable !== false, el => el.hover(s => s.bg(t.hover)))
              .focus(s => s.bg(t.selected))
              .accessibility_label(
                column.sortable === false
                  ? column.label
                  : `Sort ${column.label}${sorted ? "; currently " + this.sort.direction : ""}`
              )
              .on_click((_event, cx) => {
                this.sort = { key: column.key, direction: sorted && this.sort.direction === "asc" ? "desc" : "asc" };
                this.page = 1;
                cx.notify();
              })
              .child(
                h_flex()
                  .gap(5)
                  .w_full()
                  .items_center()
                  .child(div().flex_1().truncate().text_left().child(column.label))
                  .when(sorted, el => el.child(text(this.sort.direction === "asc" ? "↑" : "↓", t.accent, 11)))
              )
          )
          .child(resize)
      );
    }

    let rowNumber = 2;
    const rowElements = [];
    if (groups) {
      for (const [groupIndex, group] of groups.entries()) {
        rowElements.push(this.renderGroupHeader(group, groupIndex, rowNumber++, width, t));
        if (!group.collapsed) {
          for (const row of group.rows) {
            rowElements.push(...this.renderRow(row, rowNumber, width, leadWidth, t, cx));
            rowNumber += this.expandable && this.expanded.has(row.id) ? 2 : 1;
          }
        }
      }
    } else {
      for (const row of view.rows) {
        rowElements.push(...this.renderRow(row, rowNumber, width, leadWidth, t, cx));
        rowNumber += this.expandable && this.expanded.has(row.id) ? 2 : 1;
      }
    }
    if (hasAggregates && filtered.length > 0) {
      rowElements.push(this.renderAggregateRow(aggregates, rowNumber++, t));
    }

    const colMap = new Map(this.columns.map(col => [col.key, col]));
    const body = TableBody.new(`${this.id}-body`).flex().flex_col().children(rowElements);
    const table = Table.new(`${this.id}-table`)
      .w(Math.max(width, 200))
      .h_full()
      .flex_none()
      .flex()
      .flex_col()
      .column_count(this.columns.length + extraCols)
      .row_count(rowNumber - 1)
      .accessibility_label(this.title || this.id)
      .child(TableHeader.new(`${this.id}-header`).flex_none().child(heading))
      .child(
        v_flex()
          .id(`${this.id}-scroll-y`)
          .flex_1()
          .min_h(0)
          .overflow_y_scrollbar()
          .child(body)
          .when(!filtered.length, el =>
            el.child(
              v_flex()
                .p(compact ? 16 : 24)
                .gap(8)
                .child(text(this.emptyTitle, t.foreground, 13).font_medium())
                .child(text(this.emptyBody, t.muted, 12))
                .when(hasAnyFilter, empty =>
                  empty.child(toolbarButton(`${this.id}-clear-empty`, "Clear filters", (_e, cx) => this.clearFilters(cx), t))
                )
            )
          )
      );

    const hPad = compact ? 10 : 14;

    return v_flex()
      .id(this.id)
      .size_full()
      .min_w(0)
      .min_h(0)
      .overflow_hidden()
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .text_color(t.foreground)
      .on_size_change(({ width: measured }, cx) => {
        const logical = measured / (settings()?.zoom || 1);
        if (Math.abs((this.width ?? 0) - logical) > 0.5) {
          this.width = logical;
          cx.notify();
        }
      })
      .on_window_mouse_move((event, cx) => {
        if (!this.drag) return;
        if (event.pressed_button !== "left") {
          this.drag = null;
          cx.notify();
          return;
        }
        this.resize(this.drag.column, this.drag.startWidth + (event.position.x - this.drag.startX) / this.drag.zoom, cx);
      })
      .on_window_mouse_up("left", (_event, cx) => {
        if (this.drag) {
          this.drag = null;
          cx.notify();
        }
      })
      .when(Boolean(this.title) || Boolean(this.subtitle), el =>
        el.child(
          h_flex()
            .flex_none()
            .flex_wrap()
            .px(hPad)
            .pt(compact ? 10 : 14)
            .pb(compact ? 8 : 10)
            .gap(8)
            .items_center()
            .justify_between()
            .child(
              v_flex()
                .min_w(0)
                .gap(3)
                .when(Boolean(this.title), h => h.child(text(this.title, t.foreground, compact ? 13.5 : 14.5).font_semibold().truncate()))
                .when(Boolean(this.subtitle), h => h.child(text(this.subtitle, t.dim, 11).truncate()))
            )
            .child(text(`${filtered.length} / ${this.rows.length}`, t.muted, 11))
        )
      )
      .child(
        v_flex()
          .flex_none()
          .px(hPad)
          .pt(this.title || this.subtitle ? 0 : (compact ? 10 : 12))
          .pb(compact ? 8 : 10)
          .gap(8)
          .child(
            Input.new(this.query)
              .h(32)
              .w_full()
              .px(9)
              .rounded(6)
              .border_1()
              .border_color(t.input)
              .bg(t.background)
              .text_color(t.foreground)
              .text_size(12)
          )
          .when(this.statusFilters.length > 0, el =>
            el.child(
              h_flex()
                .flex_wrap()
                .gap(4)
                .children(
                  this.statusFilters.map(filter =>
                    toolbarButton(
                      `${this.id}-status-${filter.value}`,
                      filter.label,
                      (_event, cx) => {
                        this.status = filter.value;
                        this.page = 1;
                        cx.notify();
                      },
                      t,
                      this.status === filter.value
                    )
                  )
                )
            )
          )
          .when(activeColFilterEntries.length > 0, el =>
            el.child(
              h_flex()
                .flex_wrap()
                .items_center()
                .gap(5)
                .children(
                  activeColFilterEntries.map(([colKey, spec]) =>
                    Badge(formatColumnFilterChip(colMap.get(colKey), colKey, spec), {
                      id: `${this.id}-colfilter-${colKey}`,
                      variant: "info",
                      onRemove: (_ev, cx) => this.setColumnFilter(colKey, null, cx),
                    })
                  )
                )
                .child(
                  toolbarButton(
                    `${this.id}-clear-colfilters`,
                    "Clear column filters",
                    (_ev, cx) => this.clearColumnFilters(cx),
                    t
                  )
                )
            )
          )
      )
      .child(v_flex().id(`${this.id}-scroll-x`).flex_1().min_h(0).overflow_x_scrollbar().child(table))
      .child(
        h_flex()
          .min_h(38)
          .flex_none()
          .flex_wrap()
          .px(compact ? 8 : 12)
          .py(compact ? 5 : 0)
          .gap(compact ? 5 : 7)
          .items_center()
          .border_t(1)
          .border_color(t.border)
          .child(
            text(
              this.selectable ? `${this.selected.size} selected` : `${filtered.length} rows`,
              t.muted,
              11
            ).flex_1().min_w(0).truncate()
          )
          .when(this.exportable, el =>
            el
              .child(
                toolbarButton(
                  `${this.id}-export-csv`,
                  "CSV",
                  (_event, cx) => this._triggerExport("csv", cx),
                  t
                )
              )
              .child(
                toolbarButton(
                  `${this.id}-export-json`,
                  "JSON",
                  (_event, cx) => this._triggerExport("json", cx),
                  t
                )
              )
          )
          .when(!groups, el =>
            el
              .child(
                toolbarButton(
                  `${this.id}-page-prev`,
                  compact ? "Prev" : "Previous",
                  (_event, cx) => {
                    this.page = view.page - 1;
                    cx.notify();
                  },
                  t
                )
                  .disabled(view.page === 1)
                  .when(view.page === 1, btn => btn.opacity(0.4))
              )
              .child(text(`${view.page} / ${view.pages}`, t.muted, 11))
              .child(
                toolbarButton(
                  `${this.id}-page-next`,
                  "Next",
                  (_event, cx) => {
                    this.page = view.page + 1;
                    cx.notify();
                  },
                  t
                )
                  .disabled(view.page === view.pages)
                  .when(view.page === view.pages, btn => btn.opacity(0.4))
              )
          )
      );
  }

  renderRow(row, rowIndex, width, leadWidth, t, cx) {
    const on = this.selectable && this.selected.has(row.id);
    const expanded = this.expandable && this.expanded.has(row.id);
    const rowLabel = row.name ?? row.title ?? String(row.id);

    let colNum = 1;
    const root = TableRow.new(`${this.id}-row-${row.id}`, rowIndex)
      .flex()
      .h(40)
      .flex_none()
      .bg(on ? t.selected : t.background)
      .border_b(1)
      .border_color(t.border)
      .hover(s => s.bg(t.hover));

    if (this.selectable) {
      root.child(
        TableCell.new(`${this.id}-cell-check-${row.id}`, colNum++)
          .w(30)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .child(
            this.checkbox(
              `${this.id}-select-row-${row.id}`,
              on,
              `Select ${rowLabel}`,
              (checked, cx) => this.toggleSelect(row.id, checked, cx),
              t
            )
          )
      );
    }

    if (this.expandable) {
      root.child(
        TableCell.new(`${this.id}-cell-expand-${row.id}`, colNum++)
          .w(24)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .child(
            NativeButton.new(`${this.id}-expand-row-${row.id}`)
              .size(22)
              .rounded(4)
              .hover(s => s.bg(t.selected))
              .focus(s => s.border_1().border_color(t.accent))
              .accessibility_label(`${expanded ? "Collapse" : "Expand"} ${rowLabel}`)
              .on_click((_event, cx) => {
                if (expanded) this.expanded.delete(row.id);
                else this.expanded.add(row.id);
                cx.notify();
              })
              .child(svg(iconPath(expanded ? "chevron-down" : "chevron-right")).size(10).text_color(t.muted))
          )
      );
    }

    for (const [colIndex, column] of this.columns.entries()) {
      const cell = TableCell.new(`${this.id}-cell-${row.id}-${column.key}`, colNum++)
        .w(this.widths[column.key])
        .flex_none()
        .px(10)
        .flex()
        .items_center()
        .min_w(0);

      const custom = typeof this.renderCell === "function" ? this.renderCell(row, column, cx) : null;
      if (custom != null) {
        cell.child(custom);
      } else if (typeof column.render === "function") {
        cell.child(column.render(row[column.key], row, cx));
      } else if (column.type === "status") {
        const badgeStyle = statusVariant(row[column.key]);
        cell.child(Badge(statusLabel(row[column.key], column.statusLabels), badgeStyle));
      } else if (column.type === "sparkline") {
        cell.child(this.spark(row, column).render(cx));
      } else if (colIndex === 0 && (this.onRowClick || this.selectable)) {
        cell.child(
          NativeButton.new(`${this.id}-primary-${row.id}`)
            .w_full()
            .h_full()
            .text_size(12)
            .text_color(t.foreground)
            .accessibility_label(this.onRowClick ? `Open ${rowLabel}` : `Select ${rowLabel}`)
            .on_click((_event, cx) => {
              if (this.onRowClick) this.onRowClick(row, cx);
              else if (this.selectable) this.toggleSelect(row.id, !on, cx);
            })
            .child(div().w_full().truncate().text_left().child(String(row[column.key] ?? "—")))
        );
      } else {
        const formatted = column.type === "duration" ? formatDuration(row[column.key]) : (row[column.key] ?? "—");
        cell.child(
          text(formatted, t.muted, 11.5)
            .w_full()
            .truncate()
            .when(column.type === "duration" || column.type === "number", el => el.text_right())
            .tooltip(String(row[column.key] ?? ""))
        );
      }
      root.child(cell);
    }

    if (!expanded) return [root];

    let detailBody;
    if (typeof this.renderDetails === "function") {
      detailBody = this.renderDetails(row, cx);
    } else if (typeof row.details === "string") {
      detailBody = text(row.details, t.foreground, 12);
    } else if (row.details && typeof row.details === "object") {
      const { summary, ...rest } = row.details;
      const pairs = Object.entries(rest).filter(([, v]) => v != null && v !== "");
      detailBody = v_flex()
        .gap(7)
        .when(Boolean(summary), el => el.child(text(summary, t.foreground, 12)))
        .when(pairs.length > 0, el =>
          el.child(
            h_flex()
              .flex_wrap()
              .gap(14)
              .children(pairs.map(([k, v]) => text(`${statusLabel(k)}: ${v}`, t.dim, 10.5)))
          )
        )
        .when(!summary && !pairs.length, el => el.child(text("No additional details.", t.muted, 12)));
    } else {
      detailBody = text("No additional details.", t.muted, 12);
    }

    return [
      root,
      TableRow.new(`${this.id}-details-row-${row.id}`, rowIndex + 1)
        .flex()
        .flex_none()
        .bg(t.surface)
        .border_b(1)
        .border_color(t.border)
        .child(
          TableCell.new(`${this.id}-details-cell-${row.id}`, 1)
            .w(Math.max(width, 200))
            .pl(Math.max(16, leadWidth))
            .pr(16)
            .py(12)
            .child(detailBody)
        ),
    ];
  }

  close() {
    this._unsubscribeLink?.();
    this._unsubscribeLink = null;
    scopeUI(`table.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
    this.query?.release();
    for (const handle of Object.values(this.handles ?? {})) handle.release();
    this.handles = {};
    for (const spark of this.sparks?.values() ?? []) spark.blur();
  }
}

export class DataTable extends View {
  init(props, cx) { this.controller = new DataTableController(); this.controller.init(props, cx); }
  update(props) { this.controller.update(props); }
  render(cx) { return this.controller.render(cx); }
  close() { this.controller?.close(); }
}

/**
 * Multi-instance-safe interactive time-series line/area chart with auto-domain,
 * range switching, hover & keyboard inspection, and drag-to-zoom brushing.
 * Every GPUI element ID is prefixed with `${this.id}-`.
 */
export class TimeSeriesController {
  init({
    id = "time-series",
    title = "",
    subtitle = "",
    data = [],
    series = [],
    domain = null,
    unit = "",
    ranges = [5, 15, 60],
    defaultRange = 15,
    defaultMode = "area",
    expose = false,
    scope = null,
  } = {}, cx) {
    this.id = id;
    this.title = title;
    this.subtitle = subtitle;
    this.data = Array.isArray(data) ? data : [];
    this.series = Array.isArray(series) ? series : [];
    this.domain = domain;
    this.unit = unit;
    this.ranges = Array.isArray(ranges) ? ranges : [];
    this.minutes = defaultRange ?? (this.ranges[0] ?? null);
    this.mode = defaultMode === "line" ? "line" : "area";
    this.expose = Boolean(expose);
    this.scope = scope;

    this.active = new Set(this.series.map(item => item.id));
    this.zoom = null;
    this.hover = null;
    this.brush = null;
    this.plotWidth = null;
    this.focus = cx.focus_handle();
  }

  setData(data) {
    this.data = Array.isArray(data) ? data : [];
  }

  setSeries(series) {
    this.series = Array.isArray(series) ? series : [];
    this.active = new Set(this.series.map(item => item.id));
  }

  update(props) {
    if (!props) return;
    if (props.data) this.setData(props.data);
    if (props.series) this.setSeries(props.series);
    if (props.domain !== undefined) this.domain = props.domain;
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (props.action === "reset") {
      this.zoom = null;
      this.hover = null;
      this.brush = null;
      this.active = new Set(this.series.map(item => item.id));
    }
  }

  points() {
    return timeWindow(this.data, this.minutes, this.zoom);
  }

  resolvedDomain(points, visible) {
    if (Array.isArray(this.domain) && this.domain.length === 2 && Number.isFinite(this.domain[0]) && this.domain[1] > this.domain[0]) {
      return this.domain;
    }
    return computeDomain(points, visible.length ? visible : this.series, [0, 100]);
  }

  value(point, series) {
    const unit = series?.unit ?? this.unit;
    return Number.isFinite(point?.[series.id]) ? point[series.id].toFixed(1) + unit : "—";
  }

  key(event, cx) {
    const points = this.points();
    if (!points.length && event.key !== "escape") return;
    if (event.key === "left" || event.key === "right") {
      this.hover = clamp((this.hover ?? points.length - 1) + (event.key === "right" ? 1 : -1), 0, Math.max(0, points.length - 1));
    } else if (event.key === "home") {
      this.hover = 0;
    } else if (event.key === "end") {
      this.hover = Math.max(0, points.length - 1);
    } else if (event.key === "escape") {
      this.hover = null;
      this.zoom = null;
      this.brush = null;
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  render(cx) {
    const t = theme();
    const points = this.points();
    const visible = this.series.filter(item => this.active.has(item.id));
    const domain = this.resolvedDomain(points, visible);
    const [low, high] = domain;
    const focusPoint = points[this.hover ?? points.length - 1];

    scopeUI(
      `chart.${this.id}`,
      {
        mounted: true,
        id: this.id,
        title: this.title,
        mode: this.mode,
        range_minutes: this.minutes,
        zoom: this.zoom ?? null,
        domain,
        unit: this.unit,
        active_series: [...this.active],
        sample_count: points.length,
        visible_time_range: points.length ? [points[0].time, points[points.length - 1].time] : null,
        inspected_index: this.hover ?? null,
        inspected_point: this.hover != null ? (focusPoint ?? null) : null,
        displayed_point: focusPoint ?? null,
        brush: this.brush ? { start: this.brush.start, end: this.brush.end } : null,
      },
      { expose: this.expose, scope: this.scope }
    );

    const plots = [];
    for (const series of visible) {
      const strokeColor = seriesColor(series, t);
      for (const segment of seriesSegments(points, series.id, domain)) {
        if (this.mode === "area" && segment.length > 1) {
          const path = PathBuilder.fill().move_to(pct(segment[0].x), "100%");
          for (const point of segment) path.line_to(pct(point.x), pct(point.y));
          path.line_to(pct(segment[segment.length - 1].x), "100%").close();
          plots.push(window.paint_path(path.build(), Background.solid(strokeColor).opacity(0.1)).absolute().inset_0());
        }
        if (segment.length > 1) {
          const line = PathBuilder.stroke(2).move_to(pct(segment[0].x), pct(segment[0].y));
          for (const point of segment.slice(1)) line.line_to(pct(point.x), pct(point.y));
          plots.push(window.paint_path(line.build(), strokeColor).absolute().inset_0());
        } else if (segment.length === 1) {
          plots.push(
            div()
              .absolute()
              .left(pct(segment[0].x))
              .top(pct(segment[0].y))
              .ml(-3)
              .mt(-3)
              .size(6)
              .rounded(3)
              .bg(strokeColor)
          );
        }
      }
    }

    const grid = Array.from({ length: 5 }, (_, index) =>
      div().id(`${this.id}-grid-${index}`).absolute().left(0).right(0).top(pct(index * 25)).h(1).bg(t.border).opacity(0.65)
    );

    const plot = div()
      .id(`${this.id}-plot`)
      .relative()
      .flex_1()
      .min_h(100)
      .ml(38)
      .mr(8)
      .mb(24)
      .mt(8)
      .focus(s => s.border_1().border_color(t.accent))
      .on_size_change(({ width }, cx) => {
        const logical = width / settings().zoom;
        if (Math.abs((this.plotWidth ?? 0) - logical) > 0.5) {
          this.plotWidth = logical;
          if (this.hover != null) cx.notify();
        }
      })
      .track_focus(this.focus)
      .tab_index(0)
      .role("figure")
      .accessibility_label(`${this.title || this.id}: ${points.length} samples. Arrow keys inspect points; drag to zoom; Escape resets.`)
      .on_key_down((event, cx) => this.key(event, cx))
      .on_mouse_move((event, cx) => {
        if (!points.length) return;
        const next = nearestPoint(points, event.local_position.x / Math.max(1, event.bounds.width));
        if (this.hover !== next) {
          this.hover = next;
          cx.notify();
        }
      })
      .on_hover((hovered, cx) => {
        if (!hovered && !this.brush && this.hover != null) {
          this.hover = null;
          cx.notify();
        }
      })
      .on_mouse_down("left", (event, cx) => {
        this.focus.focus();
        if (!event.local_position || !event.bounds || !points.length) return;
        const index = nearestPoint(points, event.local_position.x / Math.max(1, event.bounds.width));
        this.brush = { start: index, end: index, origin: event.position.x - event.local_position.x, width: event.bounds.width };
        this.hover = index;
        cx.stop_propagation();
        cx.notify();
      })
      .children(grid)
      .children(plots);

    if (this.brush && points.length) {
      const first = Math.min(this.brush.start, this.brush.end);
      const last = Math.max(this.brush.start, this.brush.end);
      const span = points[points.length - 1].time - points[0].time || 1;
      if (points[first] && points[last]) {
        plot.child(
          div()
            .id(`${this.id}-brush`)
            .absolute()
            .top(0)
            .bottom(0)
            .left(pct((points[first].time - points[0].time) / span * 100))
            .w(pct((points[last].time - points[first].time) / span * 100))
            .bg(t.selection)
            .opacity(0.55)
        );
      }
    }

    if (this.hover != null && focusPoint && visible.length) {
      const span = points[points.length - 1].time - points[0].time || 1;
      const fraction = (focusPoint.time - points[0].time) / span;
      plot.child(div().absolute().top(0).bottom(0).left(pct(fraction * 100)).w(1).bg(t.dim).opacity(0.7));
      for (const series of visible) {
        if (Number.isFinite(focusPoint[series.id])) {
          const y = (1 - clamp((focusPoint[series.id] - low) / (high - low), 0, 1)) * 100;
          plot.child(
            div()
              .absolute()
              .left(pct(fraction * 100))
              .top(pct(y))
              .ml(-4)
              .mt(-4)
              .size(8)
              .rounded(4)
              .bg(t.background)
              .border_2()
              .border_color(seriesColor(series, t))
          );
        }
      }
      const tooltipWidth = Math.min(164, Math.max(90, (this.plotWidth ?? 300) - 16));
      const tooltipX = clamp(fraction * (this.plotWidth ?? 300) + 8, 8, Math.max(8, (this.plotWidth ?? 300) - tooltipWidth - 8));
      plot.child(
        v_flex()
          .id(`${this.id}-tooltip`)
          .absolute()
          .top(10)
          .left(tooltipX)
          .w(tooltipWidth)
          .p(10)
          .gap(6)
          .rounded(7)
          .bg(t.popover)
          .border_1()
          .border_color(t.border)
          .shadow_md()
          .child(text(formatTime(focusPoint.time) + " UTC", t.foreground, 11).font_medium())
          .children(
            visible.map(series =>
              h_flex()
                .justify_between()
                .gap(10)
                .child(text(series.name ?? series.id, t.muted, 11).truncate())
                .child(text(this.value(focusPoint, series), seriesColor(series, t), 11.5).font_medium())
            )
          )
      );
    }

    if (!points.length || !visible.length) {
      plot.child(
        v_flex()
          .absolute()
          .inset_0()
          .items_center()
          .justify_center()
          .child(text(!visible.length ? "Select a series below" : "No samples in this range", t.muted, 12))
      );
    }

    const axes = div()
      .relative()
      .flex_1()
      .min_h(130)
      .child(
        v_flex()
          .absolute()
          .left(0)
          .top(8)
          .bottom(24)
          .w(32)
          .children(
            Array.from({ length: 5 }, (_, index) =>
              text(formatAxisNumber(high - (high - low) * index / 4), t.dim, 10).absolute().right(0).top(pct(index * 25)).mt(-6)
            )
          )
      )
      .child(v_flex().size_full().child(plot))
      .child(
        h_flex()
          .absolute()
          .bottom(0)
          .left(38)
          .right(8)
          .h(18)
          .justify_between()
          .items_center()
          .children(
            points.length
              ? [points[0], points[Math.floor((points.length - 1) / 2)], points[points.length - 1]].map(point =>
                  text(formatTime(point.time), t.dim, 10)
                )
              : []
          )
      );

    return v_flex()
      .id(this.id)
      .size_full()
      .min_h(0)
      .overflow_hidden()
      .p(16)
      .gap(12)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .text_color(t.foreground)
      .on_window_mouse_move((event, cx) => {
        if (!this.brush || event.pressed_button !== "left" || !points.length) return;
        const end = nearestPoint(points, (event.position.x - this.brush.origin) / Math.max(1, this.brush.width));
        if (end !== this.brush.end) {
          this.brush.end = end;
          this.hover = end;
          cx.notify();
        }
      })
      .on_window_mouse_up("left", (_event, cx) => {
        if (!this.brush) return;
        const zoom = brushWindow(points, this.brush.start, this.brush.end);
        if (zoom) {
          this.zoom = zoom;
          this.hover = null;
        }
        this.brush = null;
        cx.notify();
      })
      .when(Boolean(this.title) || Boolean(this.subtitle) || this.minutes != null || Boolean(this.zoom), el =>
        el.child(
          h_flex()
            .flex_none()
            .gap(10)
            .items_center()
            .justify_between()
            .child(
              v_flex()
                .gap(3)
                .when(Boolean(this.title), h => h.child(text(this.title, t.foreground, 14.5).font_semibold()))
                .when(Boolean(this.subtitle), h => h.child(text(this.subtitle, t.dim, 11)))
            )
            .child(text(this.zoom ? "Zoomed" : this.minutes != null ? `${this.minutes} min` : "All", t.accent, 11).font_medium())
        )
      )
      .child(
        h_flex()
          .flex_none()
          .flex_wrap()
          .gap(4)
          .children(
            this.ranges.map(minutes =>
              toolbarButton(
                `${this.id}-range-${minutes}`,
                `${minutes}m`,
                (_event, cx) => {
                  this.minutes = minutes;
                  this.zoom = null;
                  this.hover = null;
                  cx.notify();
                },
                t,
                this.minutes === minutes
              )
            )
          )
          .child(div().flex_1())
          .child(
            toolbarButton(
              `${this.id}-mode-line`,
              "Line",
              (_event, cx) => {
                this.mode = "line";
                cx.notify();
              },
              t,
              this.mode === "line"
            )
          )
          .child(
            toolbarButton(
              `${this.id}-mode-area`,
              "Area",
              (_event, cx) => {
                this.mode = "area";
                cx.notify();
              },
              t,
              this.mode === "area"
            )
          )
          .when(Boolean(this.zoom), el =>
            el.child(
              toolbarButton(
                `${this.id}-reset-zoom`,
                "Reset zoom",
                (_event, cx) => {
                  this.zoom = null;
                  this.hover = null;
                  cx.notify();
                },
                t
              )
            )
          )
      )
      .child(axes)
      .child(
        h_flex()
          .flex_none()
          .flex_wrap()
          .gap(8)
          .children(
            this.series.map(series =>
              toolbarButton(
                `${this.id}-series-${series.id}`,
                `${series.name ?? series.id}  ${this.value(focusPoint, series)}`,
                (_event, cx) => {
                  if (this.active.has(series.id)) this.active.delete(series.id);
                  else this.active.add(series.id);
                  cx.notify();
                },
                t,
                this.active.has(series.id)
              )
                .text_color(seriesColor(series, t))
                .when(!this.active.has(series.id), el => el.opacity(0.4))
            )
          )
      )
      .child(text("Hover or use ← / → to inspect · drag plot to zoom · Esc resets", t.dim, 10.5).flex_none());
  }

  close() {
    scopeUI(`chart.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
    this.focus?.release();
  }
}

export class TimeSeriesChart extends View {
  init(props, cx) { this.controller = new TimeSeriesController(); this.controller.init(props, cx); }
  update(props) { this.controller.update(props); }
  render(cx) { return this.controller.render(cx); }
  close() { this.controller?.close(); }
}

/**
 * Standalone grouped, searchable command palette anchored via native Popover.
 * Never builds the option list while closed. Releases all retained state in `close()`.
 */
export class CommandPaletteController {
  init({
    id = "command-palette",
    placeholder = "Type a command…",
    commands = [],
    triggerLabel = "Command palette",
    anchor = "bottom_right",
    onRun = null,
    expose = false,
    scope = null,
  } = {}, cx) {
    this.id = id;
    this.placeholder = placeholder;
    this.commands = Array.isArray(commands) ? commands : [];
    this.triggerLabel = triggerLabel;
    this.anchor = anchor;
    this.onRun = onRun;
    this.expose = Boolean(expose);
    this.scope = scope;

    this.isOpen = false;
    this.highlight = 0;
    this.lastCommand = null;

    this.triggerFocus = cx.focus_handle();
    this.panelFocus = cx.focus_handle();
    this.scroll = ScrollHandle.new();
    this.query = InputState.new({ placeholder: this.placeholder });
    this.query.on("change", (_e, cx) => {
      this.highlight = 0;
      this.scroll.scroll_to_item(0);
      cx.notify();
    });
    this.query.on("submit", (_e, cx) => this.runHighlighted(cx));
  }

  open(cx) {
    this.isOpen = true;
    this.highlight = 0;
    this.query.set_value("");
    this.query.focus();
    cx?.notify();
  }

  closePalette(cx) {
    this.isOpen = false;
    this.triggerFocus?.focus();
    cx?.notify();
  }

  setCommands(list) {
    this.commands = Array.isArray(list) ? list : [];
    const matches = this.results();
    this.highlight = matches.length ? clamp(this.highlight, 0, matches.length - 1) : 0;
  }

  groupedResults() {
    const matches = matchingCommands(this.commands, this.query.value());
    const groups = [];
    const groupMap = new Map();
    for (const command of matches) {
      const groupName = command.group || "Commands";
      let bucket = groupMap.get(groupName);
      if (!bucket) {
        bucket = { name: groupName, items: [] };
        groupMap.set(groupName, bucket);
        groups.push(bucket);
      }
      bucket.items.push(command);
    }
    const flat = [];
    for (const group of groups) {
      group.entries = group.items.map(command => {
        const flatIndex = flat.length;
        flat.push(command);
        return { command, flatIndex };
      });
    }
    return { groups, flat };
  }

  results() {
    return this.groupedResults().flat;
  }

  runHighlighted(cx) {
    const match = this.results()[this.highlight];
    if (match) this.execute(match.id, cx);
  }

  execute(commandOrId, cx) {
    const command = typeof commandOrId === "string"
      ? this.commands.find(item => item.id === commandOrId)
      : commandOrId;
    if (!command || command.disabled) return;
    this.isOpen = false;
    this.lastCommand = command.id;
    this.triggerFocus?.focus();
    command.onRun?.(command, cx);
    this.onRun?.(command, cx);
    cx?.notify();
  }

  key(event, cx) {
    const results = this.results();
    if (event.key === "down" || event.key === "up") {
      if (results.length) {
        this.highlight = clamp(this.highlight + (event.key === "down" ? 1 : -1), 0, results.length - 1);
        this.scroll.scroll_to_item(this.highlight);
      }
    } else if (event.key === "home") {
      this.highlight = 0;
      this.scroll.scroll_to_item(0);
    } else if (event.key === "end") {
      this.highlight = Math.max(0, results.length - 1);
      this.scroll.scroll_to_item(this.highlight);
    } else if (event.key === "enter") {
      this.runHighlighted(cx);
      cx.stop_propagation();
      return;
    } else if (event.key === "escape") {
      this.closePalette(cx);
      cx.stop_propagation();
      return;
    } else return;
    cx.stop_propagation();
    cx.notify();
  }

  renderPanel(cx, t) {
    const { groups, flat: results } = this.groupedResults();

    const listChildren = [];
    for (const [groupIndex, group] of groups.entries()) {
      listChildren.push(
        div()
          .id(`${this.id}-group-${groupIndex}`)
          .px(8)
          .pt(groupIndex === 0 ? 2 : 8)
          .pb(4)
          .text_size(10)
          .font_semibold()
          .text_color(t.dim)
          .child(group.name.toUpperCase())
      );
      for (const { command, flatIndex } of group.entries) {
        const active = flatIndex === this.highlight;
        listChildren.push(
          div()
            .id(`${this.id}-cmd-${command.id}`)
            .px(9)
            .py(8)
            .gap(9)
            .flex()
            .items_center()
            .rounded(6)
            .bg(active ? t.selected : t.popover)
            .when(!command.disabled, el => el.cursor_pointer().hover(s => s.bg(t.hover)))
            .when(Boolean(command.disabled), el => el.opacity(0.45))
            .role("list_box_option")
            .aria_selected(active)
            .accessibility_label(`${command.label}; ${group.name}`)
            .on_mouse_move((_e, cx) => {
              if (!command.disabled && this.highlight !== flatIndex) {
                this.highlight = flatIndex;
                cx.notify();
              }
            })
            .on_click((_e, cx) => this.execute(command, cx))
            .when(Boolean(command.icon), el => el.child(svg(iconPath(command.icon)).size(15).text_color(active ? t.accent : t.muted)))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(2)
                .child(text(command.label, t.foreground, 12).truncate())
                .when(Boolean(command.description), el => el.child(text(command.description, t.dim, 10.5).truncate()))
            )
            .when(Boolean(command.shortcut), el => el.child(Kbd(command.shortcut)))
        );
      }
    }

    return v_flex()
      .id(`${this.id}-surface`)
      .w(360)
      .p(10)
      .gap(8)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.popover)
      .text_color(t.foreground)
      .shadow_md()
      .track_focus(this.panelFocus)
      .role("group")
      .accessibility_label(this.triggerLabel)
      .on_key_down((e, cx) => this.key(e, cx))
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(svg(iconPath("search")).size(15).text_color(t.muted))
          .child(
            Input.new(this.query)
              .h(34)
              .flex_1()
              .min_w(0)
              .px(9)
              .rounded(6)
              .border_1()
              .border_color(t.input)
              .bg(t.background)
              .text_color(t.foreground)
              .text_size(12)
          )
      )
      .child(
        v_flex()
          .id(`${this.id}-results`)
          .track_scroll(this.scroll)
          .max_h(300)
          .overflow_y_scrollbar()
          .role("list_box")
          .accessibility_label(`${results.length} matching commands`)
          .children(listChildren)
          .when(!results.length, el =>
            el.child(
              v_flex()
                .p(12)
                .gap(8)
                .child(text("No matching commands", t.foreground, 12))
                .child(toolbarButton(`${this.id}-clear`, "Clear search", (_e, cx) => {
                  this.query.set_value("");
                  cx.notify();
                }, t))
            )
          )
      )
      .child(text("↑ ↓ navigate · Enter run · Esc close", t.dim, 10));
  }

  render(cx) {
    const t = theme();
    const content = this.isOpen ? this.renderPanel(cx, t) : div();
    scopeUI(
      `palette.${this.id}`,
      {
        mounted: true,
        id: this.id,
        open: this.isOpen,
        query: this.query.value(),
        highlight: this.highlight,
        command_count: this.commands.length,
        match_count: this.isOpen ? this.results().length : null,
        last_command: this.lastCommand,
      },
      { expose: this.expose, scope: this.scope }
    );
    const trigger = NativeButton.new(`${this.id}-trigger`)
      .h(30)
      .px(10)
      .rounded(6)
      .border_1()
      .border_color(t.border)
      .bg(this.isOpen ? t.selected : t.raised)
      .text_color(t.foreground)
      .text_size(12)
      .font_medium()
      .hover(s => s.bg(t.hover))
      .focus(s => s.border_1().border_color(t.accent))
      .track_focus(this.triggerFocus)
      .accessibility_label(this.triggerLabel)
      .on_click(() => {})
      .child(
        h_flex()
          .gap(7)
          .items_center()
          .child(svg(iconPath("search")).size(13).text_color(t.muted))
          .child(text(this.triggerLabel, t.foreground, 12))
      );

    return Popover.new(`${this.id}-popover`)
      .open(this.isOpen)
      .anchor(this.anchor)
      .on_open_change((open, cx) => {
        this.isOpen = open;
        this.highlight = 0;
        if (open) {
          this.query.set_value("");
          this.query.focus();
        } else {
          this.triggerFocus?.focus();
        }
        cx.notify();
      })
      .trigger(trigger)
      .content(content);
  }

  close() {
    scopeUI(`palette.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
    this.query?.release();
    this.scroll?.release();
    this.triggerFocus?.release();
    this.panelFocus?.release();
  }
}

export class CommandPalette extends View {
  init(props, cx) { this.controller = new CommandPaletteController(); this.controller.init(props, cx); }
  update(props) { if (props?.commands) this.controller.setCommands(props.commands); }
  render(cx) { return this.controller.render(cx); }
  close() { this.controller?.close(); }
}
