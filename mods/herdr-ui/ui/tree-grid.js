import { View, div } from "gpui-kit";
import {
  Button as NativeButton,
  Checkbox,
  Input,
  InputState,
  ScrollHandle,
  h_flex,
  v_flex,
} from "gpui-base";
import { settings, theme } from "herdr";
import { scopeUI } from "./lifecycle.js";
import { Badge, Button, EmptyState, Icon, text } from "./core.js";
import {
  TreeGridModel,
  formatTreeDuration,
  getCellValue,
  getNodeLabel,
} from "./tree-grid-model.js";

export {
  TreeGridModel,
  buildNodeIndex,
  collectExpandableIds,
  collectInitialExpanded,
  countTreeNodes,
  filterTree,
  flattenTree,
  formatTreeDuration,
  getCellValue,
  getNodeLabel,
  handleTreeKey,
  normalizeTreeColumns,
  normalizeTreeKey,
  resolveTreeColumns,
  sortTree,
} from "./tree-grid-model.js";

function releaseSafe(handle) {
  try { handle?.release?.(); } catch { /* ignore already-released handles */ }
}

function statusMeta(value) {
  const key = String(value ?? "").trim().toLowerCase();
  if (["success", "passed", "ok", "healthy", "active", "ready"].includes(key)) {
    return { variant: "success", dot: true };
  }
  if (["done", "completed", "merged"].includes(key)) {
    return { variant: "done", dot: true };
  }
  if (["failed", "error", "critical", "rejected"].includes(key)) {
    return { variant: "error", dot: true };
  }
  if (["blocked", "halted"].includes(key)) {
    return { variant: "blocked", dot: true };
  }
  if (["running", "working", "in_progress", "building"].includes(key)) {
    return { variant: "working", dot: true, spinning: key === "running" };
  }
  if (["warning", "degraded", "paused"].includes(key)) {
    return { variant: "warning", dot: true };
  }
  if (["queued", "pending", "info", "scheduled"].includes(key)) {
    return { variant: "info", dot: true };
  }
  return { variant: "neutral", dot: true };
}

function statusText(value, labels = null) {
  if (value == null || value === "") return "—";
  if (labels && Object.prototype.hasOwnProperty.call(labels, value)) {
    return String(labels[value]);
  }
  const s = String(value);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function normalizeFilters(filters) {
  if (!Array.isArray(filters) || !filters.length) return [];
  return filters.map(item =>
    typeof item === "string"
      ? { value: item, label: statusText(item) }
      : { value: item.value, label: item.label ?? statusText(item.value) },
  );
}

function formatCellText(value, column) {
  if (value == null || value === "") return "—";
  if (column?.type === "duration") return formatTreeDuration(Number(value));
  if (column?.type === "number" && Number.isFinite(Number(value))) {
    return column.unit ? `${value}${column.unit}` : String(value);
  }
  return String(value);
}

/**
 * Multi-instance-safe native GPUI TreeGrid controller.
 * Supports hierarchical expand/collapse, visual indentation guides, sibling-preserving
 * sorting, recursive ancestor-preserving filtering, selection, full keyboard navigation,
 * compact column collapse at <=420px, and opt-in `scopeUI` snapshots.
 */
export class TreeGridController {
  init(props = {}, cx) {
    this.id = props?.id ?? "tree-grid";
    this.title = props?.title ?? "";
    this.subtitle = props?.subtitle ?? "";
    this.placeholder = props?.placeholder ?? "Filter tree…";
    this.emptyTitle = props?.emptyTitle ?? "No matching nodes";
    this.emptyBody = props?.emptyBody ?? "Try clearing the filter or expanding all branches.";
    this.searchable = props?.searchable !== false;
    this.showToolbar = props?.showToolbar !== false;
    this.statusFilters = normalizeFilters(props?.statusFilters);
    this.maxHeight = props?.maxHeight ?? 420;
    this.renderCell = props?.renderCell ?? null;
    this.onSelect = props?.onSelect ?? null;
    this.onActivate = props?.onActivate ?? null;
    this.onToggle = props?.onToggle ?? null;
    this.expose = Boolean(props?.expose);
    this.scope = props?.scope ?? null;

    this.model = new TreeGridModel({
      id: this.id,
      nodes: props?.nodes ?? [],
      columns: props?.columns ?? [{ key: "name", label: "Name", width: 200 }],
      statusKey: props?.statusKey ?? "status",
      selectable: props?.selectable !== false,
      multiSelect: Boolean(props?.multiSelect),
      expandedIds: props?.expandedIds ?? null,
      selectedIds: props?.selectedIds ?? null,
      activeId: props?.activeId ?? null,
      query: props?.query ?? "",
      status: props?.status ?? "all",
      sort: props?.sort ?? null,
      compactBreakpoint: props?.compactBreakpoint ?? 420,
      containerWidth: props?.width ?? 600,
    });

    this.focusHandle = cx?.focus_handle?.() ?? null;
    this.scrollHandle = ScrollHandle.new();
    this.searchState = this.searchable
      ? InputState.new({ placeholder: this.placeholder, value: this.model.query })
      : null;

    if (this.searchState) {
      this.searchState.on("change", (_event, innerCx) => {
        this.model.setQuery(this.searchState.value());
        innerCx.notify();
      });
    }

    return this;
  }

  update(props) {
    if (!props) return;
    if (props.nodes !== undefined) this.model.setNodes(props.nodes);
    if (props.columns !== undefined) this.model.setColumns(props.columns);
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (props.statusFilters !== undefined) this.statusFilters = normalizeFilters(props.statusFilters);
    if (props.sort !== undefined) this.model.setSort(props.sort?.key, props.sort?.direction);
  }

  setNodes(nodes, cx = null) {
    this.model.setNodes(nodes);
    cx?.notify?.();
  }

  expand(id, cx = null) {
    const changed = this.model.expand(id);
    if (changed) this.onToggle?.(id, true, cx);
    cx?.notify?.();
    return changed;
  }

  collapse(id, cx = null) {
    const changed = this.model.collapse(id);
    if (changed) this.onToggle?.(id, false, cx);
    cx?.notify?.();
    return changed;
  }

  toggle(id, cx = null) {
    const expanded = this.model.toggle(id);
    this.onToggle?.(id, expanded, cx);
    cx?.notify?.();
    return expanded;
  }

  expandAll(cx = null) {
    this.model.expandAll();
    cx?.notify?.();
  }

  collapseAll(cx = null) {
    this.model.collapseAll();
    cx?.notify?.();
  }

  select(id, selected = true, cx = null) {
    const ids = this.model.select(id, selected);
    this.onSelect?.(ids, cx);
    cx?.notify?.();
    return ids;
  }

  clearFilters(cx = null) {
    this.model.clearFilters();
    this.searchState?.set_value("");
    cx?.notify?.();
  }

  handleKey(key, cx = null) {
    const result = this.model.handleKey(key);
    if (!result.handled) return result;
    if (result.action === "expand") this.onToggle?.(result.activeId, true, cx);
    else if (result.action === "collapse") this.onToggle?.(result.activeId, false, cx);
    else if (result.action === "activate" && result.activatedId != null) {
      this.onSelect?.([...this.model.selectedIds], cx);
      this.onActivate?.(result.activatedId, cx);
    } else if (result.action === "toggle_select" || result.action === "clear_selection") {
      this.onSelect?.([...this.model.selectedIds], cx);
    }
    cx?.notify?.();
    return result;
  }

  snapshot() {
    return this.model.snapshot();
  }

  _renderGuides(row, t) {
    const guides = [];
    for (let level = 0; level < row.depth; level++) {
      const ancestorIsLast = row.ancestorLastFlags[level];
      const isCurrentConnector = level === row.depth - 1;
      guides.push(
        div()
          .id(`${this.id}-guide-${row.id}-${level}`)
          .w(16)
          .h_full()
          .flex_none()
          .relative()
          .when(!ancestorIsLast || isCurrentConnector, el =>
            el.child(
              div()
                .absolute()
                .left(7)
                .top(0)
                .when(isCurrentConnector && row.isLastSibling, line => line.h("50%"))
                .when(!(isCurrentConnector && row.isLastSibling), line => line.bottom(0))
                .w(1)
                .bg(t.border),
            ),
          )
          .when(isCurrentConnector, el =>
            el.child(
              div()
                .absolute()
                .left(7)
                .top("50%")
                .w(8)
                .h(1)
                .bg(t.border),
            ),
          ),
      );
    }
    return guides;
  }

  _renderCellContent(row, col, t, cx) {
    const value = getCellValue(row.node, col.key);
    if (typeof this.renderCell === "function") {
      const custom = this.renderCell(row.node, col, row, cx);
      if (custom != null) return custom;
    }
    if (typeof col.render === "function") {
      const custom = col.render(value, row.node, row, cx);
      if (custom != null) return custom;
    }
    if (col.type === "status") {
      return Badge(statusText(value, col.statusLabels), statusMeta(value));
    }
    const formatted = formatCellText(value, col);
    return text(formatted, col.type === "number" || col.type === "duration" ? t.foreground : t.muted, 11.5)
      .w_full()
      .truncate()
      .when(col.type === "number" || col.type === "duration", el => el.text_right())
      .tooltip(formatted);
  }

  _renderRow(row, visibleCols, hiddenCols, compact, t, cx) {
    const primaryCol = visibleCols[0];
    const secondaryCols = visibleCols.slice(1);
    const isSelected = this.model.selectedIds.has(row.id);
    const isActive = this.model.activeId === row.id;
    const rowLabel = getNodeLabel(row.node, primaryCol?.key ?? "name");
    const primaryVal = primaryCol ? formatCellText(getCellValue(row.node, primaryCol.key), primaryCol) : rowLabel;

    const compactMeta = compact && hiddenCols.length > 0
      ? hiddenCols
          .map(col => {
            const val = getCellValue(row.node, col.key);
            if (val == null || val === "") return null;
            return `${col.label}: ${formatCellText(val, col)}`;
          })
          .filter(Boolean)
          .join(" · ")
      : "";

    const toggleButton = row.hasChildren
      ? NativeButton.new(`${this.id}-toggle-${row.id}`)
          .size(20)
          .flex_none()
          .rounded(4)
          .flex()
          .items_center()
          .justify_center()
          .cursor_pointer()
          .hover(s => s.bg(t.hover))
          .focus(s => s.border_1().border_color(t.accent))
          .accessibility_label(`${row.isExpanded ? "Collapse" : "Expand"} ${rowLabel}`)
          .on_mouse_down("left", (_e, innerCx) => innerCx.stop_propagation())
          .on_click((_e, innerCx) => this.toggle(row.id, innerCx))
          .child(Icon(row.isExpanded ? "chevron-down" : "chevron-right", 11, t.muted))
      : div()
          .w(20)
          .h(20)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .child(div().size(4).rounded(2).bg(t.border));

    const checkboxEl = this.model.selectable
      ? Checkbox.new(`${this.id}-check-${row.id}`)
          .checked(isSelected)
          .size(22)
          .flex_none()
          .flex()
          .items_center()
          .justify_center()
          .accessibility_label(`Select ${rowLabel}`)
          .on_mouse_down("left", (_e, innerCx) => innerCx.stop_propagation())
          .on_change((checked, innerCx) => this.select(row.id, checked, innerCx))
          .child(
            div()
              .size(14)
              .rounded(3)
              .border_1()
              .border_color(isSelected ? t.accent : t.input)
              .bg(isSelected ? t.accent : t.background)
              .flex()
              .items_center()
              .justify_center()
              .when(isSelected, el => el.child(Icon("check", 10, t.accent_foreground))),
          )
      : null;

    const primaryCell = h_flex()
      .id(`${this.id}-primary-${row.id}`)
      .flex_1()
      .min_w(120)
      .h_full()
      .items_center()
      .gap(4)
      .children(this._renderGuides(row, t))
      .child(toggleButton)
      .child(
        v_flex()
          .flex_1()
          .min_w(0)
          .gap(1)
          .child(
            h_flex()
              .min_w(0)
              .items_center()
              .gap(6)
              .child(
                text(primaryVal, row.matchedSelf ? t.accent : t.foreground, 12)
                  .truncate()
                  .when(row.hasChildren || row.matchedSelf, el => el.font_medium())
                  .tooltip(primaryVal),
              )
              .when(row.node?.badge != null, el =>
                el.child(Badge(String(row.node.badge), { variant: "neutral" })),
              ),
          )
          .when(Boolean(compactMeta), el =>
            el.child(text(compactMeta, t.dim, 10).truncate().tooltip(compactMeta)),
          ),
      );

    return h_flex()
      .id(`${this.id}-row-${row.id}`)
      .relative()
      .w_full()
      .min_w(0)
      .min_h(compactMeta ? 42 : 34)
      .px(8)
      .gap(6)
      .items_center()
      .border_b(1)
      .border_color(t.border)
      .bg(isSelected ? t.selected : (isActive ? t.surface : t.background))
      .cursor_pointer()
      .hover(s => s.bg(isSelected ? t.selected : t.hover))
      .role("tree_item")
      .aria_selected(isSelected)
      .accessibility_label(`${rowLabel}, level ${row.depth + 1}${row.hasChildren ? (row.isExpanded ? ", expanded" : ", collapsed") : ""}`)
      .on_click((_e, innerCx) => {
        this.focusHandle?.focus?.();
        this.model.setActive(row.id);
        if (this.model.selectable) {
          if (this.model.multiSelect) this.model.toggleSelect(row.id);
          else this.model.select(row.id, true);
          this.onSelect?.([...this.model.selectedIds], innerCx);
        }
        this.onActivate?.(row.id, innerCx);
        innerCx.notify();
      })
      .when(isActive, el =>
        el.child(div().absolute().left(0).top(0).bottom(0).w(2).bg(t.accent)),
      )
      .when(Boolean(checkboxEl), el => el.child(checkboxEl))
      .child(primaryCell)
      .children(
        secondaryCols.map(col =>
          div()
            .id(`${this.id}-cell-${row.id}-${col.key}`)
            .w(compact ? Math.min(col.width, 96) : col.width)
            .flex_none()
            .min_w(0)
            .flex()
            .items_center()
            .when(col.type === "number" || col.type === "duration", el => el.justify_end())
            .child(this._renderCellContent(row, col, t, cx)),
        ),
      );
  }

  render(cx) {
    const t = theme();
    const flatRows = this.model.visibleRows();
    const { visibleColumns, hiddenColumns, compact } = this.model.visibleColumns();
    const snap = this.snapshot();

    scopeUI(
      `tree_grid.${this.id}`,
      { mounted: true, ...snap },
      { expose: this.expose, scope: this.scope },
    );

    const primaryCol = visibleColumns[0];
    const secondaryCols = visibleColumns.slice(1);
    const hasActiveFilter = Boolean(this.model.query.trim()) || this.model.status !== "all";

    const headerRow = h_flex()
      .id(`${this.id}-header-row`)
      .w_full()
      .min_w(0)
      .h(32)
      .px(8)
      .gap(6)
      .items_center()
      .bg(t.raised)
      .border_b(1)
      .border_color(t.border)
      .when(this.model.selectable, el => el.child(div().w(22).flex_none()))
      .when(Boolean(primaryCol), el => {
        const sorted = this.model.sort?.key === primaryCol.key;
        return el.child(
          NativeButton.new(`${this.id}-sort-${primaryCol.key}`)
            .flex_1()
            .min_w(120)
            .h(26)
            .px(4)
            .rounded(4)
            .flex()
            .items_center()
            .gap(4)
            .disabled(primaryCol.sortable === false)
            .when(primaryCol.sortable !== false, b => b.cursor_pointer().hover(s => s.bg(t.hover)))
            .accessibility_label(`Sort by ${primaryCol.label}`)
            .on_click((_e, innerCx) => {
              this.model.toggleSort(primaryCol.key);
              innerCx.notify();
            })
            .child(text(primaryCol.label, sorted ? t.foreground : t.muted, 11).font_medium().truncate())
            .when(sorted, b => b.child(text(this.model.sort.direction === "asc" ? "↑" : "↓", t.accent, 11))),
        );
      })
      .children(
        secondaryCols.map(col => {
          const sorted = this.model.sort?.key === col.key;
          const numeric = col.type === "number" || col.type === "duration";
          return NativeButton.new(`${this.id}-sort-${col.key}`)
            .w(compact ? Math.min(col.width, 96) : col.width)
            .flex_none()
            .h(26)
            .px(4)
            .rounded(4)
            .flex()
            .items_center()
            .when(numeric, b => b.justify_end())
            .gap(4)
            .disabled(col.sortable === false)
            .when(col.sortable !== false, b => b.cursor_pointer().hover(s => s.bg(t.hover)))
            .accessibility_label(`Sort by ${col.label}`)
            .on_click((_e, innerCx) => {
              this.model.toggleSort(col.key);
              innerCx.notify();
            })
            .child(text(col.label, sorted ? t.foreground : t.muted, 11).font_medium().truncate())
            .when(sorted, b => b.child(text(this.model.sort.direction === "asc" ? "↑" : "↓", t.accent, 11)));
        }),
      );

    return v_flex()
      .id(this.id)
      .w_full()
      .min_w(0)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .overflow_hidden()
      .on_size_change(({ width }, innerCx) => {
        const logical = width / settings().zoom;
        if (Math.abs((this.model.containerWidth ?? 0) - logical) > 1) {
          this.model.setWidth(logical);
          innerCx.notify();
        }
      })
      .when(Boolean(this.title) || Boolean(this.subtitle) || this.showToolbar, el =>
        el.child(
          v_flex()
            .w_full()
            .min_w(0)
            .p(12)
            .gap(8)
            .border_b(1)
            .border_color(t.border)
            .when(Boolean(this.title) || Boolean(this.subtitle), box =>
              box.child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_start()
                  .justify_between()
                  .gap(8)
                  .child(
                    v_flex()
                      .flex_1()
                      .min_w(0)
                      .gap(2)
                      .when(Boolean(this.title), h => h.child(text(this.title, t.foreground, 13.5).font_semibold().truncate()))
                      .when(Boolean(this.subtitle), h => h.child(text(this.subtitle, t.muted, 11))),
                  )
                  .child(
                    h_flex()
                      .flex_none()
                      .items_center()
                      .gap(6)
                      .when(compact && hiddenColumns.length > 0, row =>
                        row.child(Badge(`+${hiddenColumns.length} inline`, { variant: "neutral" })),
                      )
                      .child(text(`${snap.visible_count} / ${snap.total_nodes}`, t.dim, 11)),
                  ),
              ),
            )
            .when(this.showToolbar, box =>
              box.child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .flex_wrap()
                  .items_center()
                  .gap(6)
                  .when(Boolean(this.searchState), bar =>
                    bar.child(
                      h_flex()
                        .flex_1()
                        .min_w(140)
                        .h(30)
                        .px(8)
                        .gap(6)
                        .items_center()
                        .rounded(6)
                        .border_1()
                        .border_color(t.input)
                        .bg(t.background)
                        .child(Icon("search", 12, t.dim))
                        .child(
                          Input.new(this.searchState)
                            .flex_1()
                            .min_w(0)
                            .h(26)
                            .text_size(11.5)
                            .text_color(t.foreground),
                        ),
                    ),
                  )
                  .child(
                    Button(`${this.id}-expand-all`, {
                      label: compact ? "Expand" : "Expand all",
                      variant: "outline",
                      size: "sm",
                      onClick: (_e, innerCx) => this.expandAll(innerCx),
                    }),
                  )
                  .child(
                    Button(`${this.id}-collapse-all`, {
                      label: compact ? "Collapse" : "Collapse all",
                      variant: "outline",
                      size: "sm",
                      onClick: (_e, innerCx) => this.collapseAll(innerCx),
                    }),
                  )
                  .when(hasActiveFilter, bar =>
                    bar.child(
                      Button(`${this.id}-clear-filter`, {
                        label: "Clear",
                        variant: "ghost",
                        size: "sm",
                        onClick: (_e, innerCx) => this.clearFilters(innerCx),
                      }),
                    ),
                  ),
              ),
            )
            .when(this.statusFilters.length > 0, box =>
              box.child(
                h_flex()
                  .w_full()
                  .flex_wrap()
                  .gap(4)
                  .children(
                    this.statusFilters.map(filter => {
                      const active = this.model.status === filter.value;
                      return Button(`${this.id}-status-${filter.value}`, {
                        label: filter.label,
                        variant: active ? "secondary" : "ghost",
                        size: "sm",
                        selected: active,
                        onClick: (_e, innerCx) => {
                          this.model.setStatus(filter.value);
                          innerCx.notify();
                        },
                      });
                    }),
                  ),
              ),
            ),
        ),
      )
      .child(headerRow)
      .child(
        v_flex()
          .id(`${this.id}-body`)
          .w_full()
          .min_w(0)
          .max_h(this.maxHeight)
          .overflow_y_scrollbar()
          .track_scroll(this.scrollHandle)
          .when(Boolean(this.focusHandle), el => el.track_focus(this.focusHandle))
          .tab_index(0)
          .focus(s => s.border_1().border_color(t.accent))
          .role("tree")
          .accessibility_label(`${this.title || this.id}: ${flatRows.length} visible rows. Use arrow keys to navigate and expand or collapse branches.`)
          .on_key_down((event, innerCx) => {
            const res = this.handleKey(event.key, innerCx);
            if (res.handled) innerCx.stop_propagation();
          })
          .when(flatRows.length > 0, el =>
            el.children(
              flatRows.map(row => this._renderRow(row, visibleColumns, hiddenColumns, compact, t, cx)),
            ),
          )
          .when(flatRows.length === 0, el =>
            el.child(
              div()
                .p(12)
                .child(
                  EmptyState(`${this.id}-empty`, {
                    icon: "layers",
                    title: this.emptyTitle,
                    description: this.emptyBody,
                    action: hasActiveFilter
                      ? Button(`${this.id}-empty-clear`, {
                          label: "Clear filters",
                          variant: "secondary",
                          size: "sm",
                          onClick: (_e, innerCx) => this.clearFilters(innerCx),
                        })
                      : null,
                  }),
                ),
            ),
          ),
      )
      .child(
        h_flex()
          .id(`${this.id}-footer`)
          .w_full()
          .min_w(0)
          .px(12)
          .py(7)
          .gap(8)
          .items_center()
          .justify_between()
          .bg(t.surface)
          .border_t(1)
          .border_color(t.border)
          .child(
            text(
              this.model.selectable
                ? `${this.model.selectedIds.size} selected · ${flatRows.length} shown`
                : `${flatRows.length} shown`,
              t.muted,
              11,
            ).truncate(),
          )
          .when(!compact, el =>
            el.child(text("↑↓ move · ←→ fold · ↵ select", t.dim, 10.5).flex_none()),
          ),
      );
  }

  close() {
    scopeUI(`tree_grid.${this.id}`, { mounted: false }, { expose: this.expose, scope: this.scope });
    releaseSafe(this.searchState);
    releaseSafe(this.focusHandle);
    releaseSafe(this.scrollHandle);
    this.searchState = null;
    this.focusHandle = null;
    this.scrollHandle = null;
  }
}

export class TreeGrid extends View {
  init(props, cx) {
    this.controller = new TreeGridController();
    this.controller.init(props, cx);
  }

  update(props) {
    this.controller.update(props);
  }

  render(cx) {
    return this.controller.render(cx);
  }

  close() {
    this.controller?.close();
  }
}

export default TreeGrid;
