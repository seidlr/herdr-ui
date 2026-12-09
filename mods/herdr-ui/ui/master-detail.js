import { View, div } from "gpui-kit";
import {
  Button as NativeButton,
  Input,
  InputState,
  ScrollHandle,
  h_flex,
  v_flex,
} from "gpui-base";
import { settings, theme } from "herdr";
import {
  Badge,
  Button,
  CodeBlock,
  Divider,
  EmptyState,
  Icon,
  Kbd,
  KeyValue,
  StatCard,
  text,
} from "./core.js";
import { scopeUI } from "./lifecycle.js";
import {
  DEFAULT_SPLIT_BREAKPOINT,
  DEFAULT_SPLIT_RATIO,
  MasterDetailModel,
  getFieldValue,
  resolveLayoutMode,
  resolveSplitLayout,
} from "./master-detail-model.js";

export { MasterDetailModel, resolveLayoutMode, resolveSplitLayout };

function resolveToneColor(tone, t) {
  switch (tone) {
    case "primary":
      return t.accent;
    case "info":
      return t.ansi4 ?? t.accent;
    case "success":
    case "done":
      return t.ansi2 ?? t.done ?? t.foreground;
    case "warning":
    case "working":
      return t.ansi3 ?? t.working ?? t.foreground;
    case "error":
    case "danger":
    case "blocked":
      return t.ansi1 ?? t.blocked ?? t.foreground;
    case "muted":
      return t.muted;
    default:
      return t.foreground;
  }
}

function normalizeStatusFilters(filters) {
  if (!Array.isArray(filters) || !filters.length) return [];
  return filters.map(item =>
    typeof item === "string"
      ? { value: item, label: item === "all" ? "All" : item.charAt(0).toUpperCase() + item.slice(1) }
      : { value: String(item.value), label: String(item.label ?? item.value) },
  );
}

function normalizeSortOptions(options, fallbackTitleKey) {
  if (!Array.isArray(options) || !options.length) {
    return [{ key: fallbackTitleKey, label: "Name" }];
  }
  return options.map(item =>
    typeof item === "string"
      ? { key: item, label: item.charAt(0).toUpperCase() + item.slice(1) }
      : { key: String(item.key), label: String(item.label ?? item.key) },
  );
}

function statusBadgeVariant(value) {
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
  if (["info", "queued", "scheduled", "open"].includes(key)) {
    return "info";
  }
  return "neutral";
}

function pillButton(id, label, selected, onClick, t) {
  return NativeButton.new(id)
    .h(26)
    .flex_none()
    .px(8)
    .rounded(5)
    .text_size(11)
    .font_medium()
    .bg(selected ? t.selected : t.background)
    .text_color(selected ? t.foreground : t.muted)
    .border_1()
    .border_color(selected ? t.accent : t.border)
    .selected(selected)
    .cursor_pointer()
    .hover(s => s.bg(t.hover).text_color(t.foreground))
    .focus(s => s.border_1().border_color(t.accent))
    .accessibility_label(label)
    .on_click(onClick)
    .child(label);
}

/**
 * Stateful GPUI controller for `MasterDetail`.
 * Adapts automatically between side-by-side split (>640 logical px) and stacked drill-in (340-640 logical px).
 * Every element ID is prefixed with `${this.id}-` so multiple instances coexist safely.
 */
export class MasterDetailController {
  init(props = {}, cx) {
    this.id = String(props.id ?? "master-detail");
    this.title = props.title ?? "";
    this.subtitle = props.subtitle ?? "";
    this.placeholder = props.placeholder ?? "Filter records…";
    this.emptyTitle = props.emptyTitle ?? "No matching records";
    this.emptyBody = props.emptyBody ?? "Try adjusting your search or filter.";
    this.emptyDetailMessage =
      props.emptyDetailMessage ?? props.empty_message ?? "Select an item to inspect details.";
    this.backLabel = props.backLabel ?? "Back";
    this.searchable = props.searchable !== false;
    this.sortable = props.sortable !== false;
    this.height = props.height ?? null;
    this.minHeight = props.minHeight ?? 260;

    this.renderMaster = typeof props.renderMaster === "function" ? props.renderMaster : null;
    this.renderMasterItem =
      typeof props.renderMasterItem === "function" ? props.renderMasterItem : null;
    this.renderDetail = typeof props.renderDetail === "function" ? props.renderDetail : null;
    this.onSelect = typeof props.onSelect === "function" ? props.onSelect : null;
    this.onLinkClick = typeof props.onLinkClick === "function" ? props.onLinkClick : null;

    this.expose = Boolean(props.expose);
    this.scope = props.scope ?? null;
    this._lastCx = cx ?? null;

    this.model = new MasterDetailModel({
      ...props,
      id: this.id,
      breakpoint: props.breakpoint ?? DEFAULT_SPLIT_BREAKPOINT,
      splitRatio: props.splitRatio ?? props.split_ratio ?? DEFAULT_SPLIT_RATIO,
      onSelect: (record, recId) => this.onSelect?.(record, recId, this._lastCx),
      onExternalLinkUpdate: () => {
        try {
          this._lastCx?.notify();
        } catch {
          // View may not be mounted yet.
        }
      },
    });

    this.statusFilters = normalizeStatusFilters(props.statusFilters ?? props.status_filters);
    this.sortOptions = normalizeSortOptions(
      props.sortOptions ?? props.sort_options,
      this.model.titleKey,
    );

    this.queryInput = InputState.new({ placeholder: this.placeholder });
    if (this.model.query) this.queryInput.set_value(this.model.query);
    this.queryInput.on("change", (_event, inputCx) => {
      this._lastCx = inputCx;
      this.model.setQuery(this.queryInput.value());
      inputCx.notify();
    });

    this.listFocus = cx.focus_handle();
    this.detailFocus = cx.focus_handle();
    this.masterScroll = ScrollHandle.new();
    this.detailScroll = ScrollHandle.new();
  }

  update(props = {}) {
    if (!props) return;
    if (props.title !== undefined) this.title = props.title;
    if (props.subtitle !== undefined) this.subtitle = props.subtitle;
    if (props.records !== undefined || props.items !== undefined) {
      this.model.setRecords(props.records ?? props.items);
    }
    if (props.fields !== undefined || props.detail?.fields !== undefined) {
      this.model.setFields(props.fields ?? props.detail?.fields);
    }
    if (props.statusFilters !== undefined || props.status_filters !== undefined) {
      this.statusFilters = normalizeStatusFilters(props.statusFilters ?? props.status_filters);
    }
    if (props.width !== undefined) this.model.setWidth(props.width);
    if (props.splitRatio !== undefined || props.split_ratio !== undefined) {
      this.model.setSplitRatio(props.splitRatio ?? props.split_ratio);
    }
    if (props.selectedId !== undefined || props.selected_id !== undefined) {
      this.model.select(props.selectedId ?? props.selected_id, { openDetail: false, emitLink: false });
    }
    if (props.linkBus !== undefined) {
      if (props.linkBus) {
        this.model.attachLinkBus(props.linkBus, {
          channel: props.linkTopic ?? props.linkChannel ?? this.model.linkTopic,
          onExternalUpdate: () => {
            try {
              this._lastCx?.notify();
            } catch {
              // Ignore if view closed.
            }
          },
        });
      } else {
        this.model.detachLinkBus();
      }
    }
  }

  select(id, cx = null, options = {}) {
    if (cx) this._lastCx = cx;
    const record = this.model.select(id, options);
    if (this.model.getLayoutMode() === "stacked" && this.model.activePane === "detail") {
      this.detailFocus?.focus();
    }
    cx?.notify();
    return record;
  }

  goBack(cx = null) {
    if (cx) this._lastCx = cx;
    const changed = this.model.goBack();
    if (changed) {
      this.listFocus?.focus();
      cx?.notify();
    }
    return changed;
  }

  setQuery(query, cx = null) {
    if (cx) this._lastCx = cx;
    this.queryInput?.set_value(String(query ?? ""));
    this.model.setQuery(query);
    cx?.notify();
  }

  setSort(key, direction = null, cx = null) {
    if (cx) this._lastCx = cx;
    const sort = this.model.setSort(key, direction);
    cx?.notify();
    return sort;
  }

  setWidth(width, cx = null) {
    if (cx) this._lastCx = cx;
    const changed = this.model.setWidth(width);
    if (changed) cx?.notify();
    return changed;
  }

  setRecords(records, cx = null) {
    if (cx) this._lastCx = cx;
    this.model.setRecords(records);
    cx?.notify();
  }

  clearFilters(cx = null) {
    if (cx) this._lastCx = cx;
    this.queryInput?.set_value("");
    this.model.clearFilters();
    cx?.notify();
  }

  handleKey(event, cx = null) {
    if (cx) this._lastCx = cx;
    const res = this.model.handleKey(event);
    if (!res.handled) return res;
    if (res.action === "open" && this.model.getLayoutMode() === "stacked") {
      this.detailFocus?.focus();
    } else if (res.action === "back") {
      this.listFocus?.focus();
    } else if (Number.isInteger(res.focusedIndex) && res.focusedIndex >= 0) {
      this.masterScroll?.scroll_to_item(res.focusedIndex);
    }
    cx?.stop_propagation?.();
    cx?.notify?.();
    return res;
  }

  snapshot() {
    return this.model.snapshot();
  }

  renderMasterPane(cx, t, layoutMode) {
    const records = this.model.getVisibleRecords();
    const selectedId = this.model.selectedId;

    if (this.renderMaster) {
      return v_flex()
        .id(`${this.id}-master-custom`)
        .w_full()
        .min_w(0)
        .min_h(0)
        .flex_1()
        .child(
          this.renderMaster({
            controller: this,
            model: this.model,
            records,
            selectedId,
            layoutMode,
            select: (id, opts) => this.select(id, cx, opts),
            cx,
            theme: t,
          }),
        );
    }

    const activeSort = this.model.sort;
    const hasFilters = Boolean(this.model.query) || this.model.statusFilter !== "all";

    return v_flex()
      .id(`${this.id}-master`)
      .w_full()
      .min_w(0)
      .min_h(0)
      .flex_1()
      .gap(8)
      .when(this.searchable || this.statusFilters.length > 0 || this.sortable, el =>
        el.child(
          v_flex()
            .flex_none()
            .w_full()
            .min_w(0)
            .gap(6)
            .when(this.searchable, toolbar =>
              toolbar.child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_center()
                  .gap(6)
                  .child(
                    Input.new(this.queryInput)
                      .h(30)
                      .flex_1()
                      .min_w(0)
                      .px(9)
                      .rounded(6)
                      .border_1()
                      .border_color(t.input)
                      .bg(t.background)
                      .text_color(t.foreground)
                      .text_size(12),
                  )
                  .when(hasFilters, row =>
                    row.child(
                      Button(`${this.id}-clear-query`, {
                        label: "Clear",
                        variant: "ghost",
                        size: "sm",
                        onClick: (_e, clickCx) => this.clearFilters(clickCx),
                      }),
                    ),
                  ),
              ),
            )
            .when(this.statusFilters.length > 0 || (this.sortable && this.sortOptions.length > 0), toolbar =>
              toolbar.child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .flex_wrap()
                  .items_center()
                  .justify_between()
                  .gap(6)
                  .when(this.statusFilters.length > 0, row =>
                    row.child(
                      h_flex()
                        .flex_wrap()
                        .items_center()
                        .gap(4)
                        .children(
                          this.statusFilters.map(filter =>
                            pillButton(
                              `${this.id}-status-${filter.value}`,
                              filter.label,
                              this.model.statusFilter === filter.value,
                              (_e, clickCx) => {
                                this.model.setStatusFilter(filter.value);
                                clickCx.notify();
                              },
                              t,
                            ),
                          ),
                        ),
                    ),
                  )
                  .when(this.sortable && this.sortOptions.length > 0, row =>
                    row.child(
                      h_flex()
                        .flex_wrap()
                        .items_center()
                        .gap(4)
                        .children(
                          this.sortOptions.map(opt => {
                            const isCurrent = activeSort?.key === opt.key;
                            const arrow = isCurrent ? (activeSort.direction === "desc" ? " ↓" : " ↑") : "";
                            return pillButton(
                              `${this.id}-sort-${opt.key}`,
                              `${opt.label}${arrow}`,
                              isCurrent,
                              (_e, clickCx) => this.setSort(opt.key, null, clickCx),
                              t,
                            );
                          }),
                        ),
                    ),
                  ),
              ),
            ),
        ),
      )
      .child(
        v_flex()
          .id(`${this.id}-master-list`)
          .flex_1()
          .min_h(0)
          .min_w(0)
          .gap(4)
          .track_scroll(this.masterScroll)
          .overflow_y_scrollbar()
          .track_focus(this.listFocus)
          .tab_index(0)
          .role("list_box")
          .accessibility_label(`${this.title || this.id} list (${records.length} items)`)
          .focus(s => s.border_1().border_color(t.accent))
          .on_key_down((event, keyCx) => this.handleKey(event, keyCx))
          .when(records.length === 0, el =>
            el.child(
              EmptyState(`${this.id}-master-empty`, {
                icon: "search",
                title: this.emptyTitle,
                description: this.emptyBody,
                action: hasFilters
                  ? Button(`${this.id}-master-reset`, {
                      label: "Clear filters",
                      variant: "outline",
                      size: "sm",
                      onClick: (_e, clickCx) => this.clearFilters(clickCx),
                    })
                  : null,
              }),
            ),
          )
          .when(records.length > 0, el =>
            el.children(
              records.map((record, index) => {
                const recId = this.model.getRecordId(record);
                const isSelected = recId === selectedId;
                const isFocused = index === this.model.focusedIndex;
                const recTitle =
                  getFieldValue(record, this.model.titleKey) ?? record.name ?? recId;
                const recSubtitle = getFieldValue(record, this.model.subtitleKey);
                const recStatus = getFieldValue(record, this.model.statusKey);

                const body = this.renderMasterItem
                  ? this.renderMasterItem(record, { isSelected, isFocused, index, layoutMode, theme: t })
                  : h_flex()
                      .w_full()
                      .min_w(0)
                      .items_center()
                      .justify_between()
                      .gap(8)
                      .child(
                        v_flex()
                          .flex_1()
                          .min_w(0)
                          .gap(2)
                          .child(
                            text(String(recTitle ?? "Untitled"), t.foreground, 12.5)
                              .font_medium()
                              .truncate()
                              .tooltip(String(recTitle ?? "")),
                          )
                          .when(Boolean(recSubtitle), col =>
                            col.child(
                              text(String(recSubtitle), t.muted, 11)
                                .truncate()
                                .tooltip(String(recSubtitle)),
                            ),
                          ),
                      )
                      .when(recStatus != null && recStatus !== "", row =>
                        row.child(
                          Badge(String(recStatus), {
                            variant: statusBadgeVariant(recStatus),
                            dot: true,
                          }),
                        ),
                      )
                      .when(layoutMode === "stacked", row =>
                        row.child(Icon("chevron-right", 13, t.dim)),
                      );

                return NativeButton.new(`${this.id}-item-${recId}`)
                  .w_full()
                  .min_w(0)
                  .px(10)
                  .py(8)
                  .rounded(7)
                  .border_1()
                  .border_color(isSelected ? t.accent : isFocused ? t.input : t.border)
                  .bg(isSelected ? t.selected : t.background)
                  .selected(isSelected)
                  .cursor_pointer()
                  .hover(s => s.bg(isSelected ? t.selected : t.hover))
                  .focus(s => s.border_1().border_color(t.accent))
                  .role("list_box_option")
                  .accessibility_label(
                    `${recTitle}${recStatus ? `, ${recStatus}` : ""}${isSelected ? ", selected" : ""}`,
                  )
                  .on_click((_event, clickCx) => {
                    this.select(recId, clickCx, { openDetail: true });
                  })
                  .child(
                    h_flex()
                      .w_full()
                      .min_w(0)
                      .items_center()
                      .gap(8)
                      .when(isSelected, row =>
                        row.child(div().w(3).h(18).rounded(2).flex_none().bg(t.accent)),
                      )
                      .child(div().flex_1().min_w(0).child(body)),
                  );
              }),
            ),
          ),
      )
      .child(
        h_flex()
          .flex_none()
          .w_full()
          .items_center()
          .justify_between()
          .gap(6)
          .pt(2)
          .child(text(`${records.length} / ${this.model.records.length}`, t.dim, 10.5))
          .child(
            text(
              layoutMode === "stacked" ? "↑ ↓ select · Enter inspect" : "↑ ↓ navigate",
              t.dim,
              10.5,
            ),
          ),
      );
  }

  renderTypedField(field, record, cx, t) {
    const fieldId = `${this.id}-field-${field.key}`;
    switch (field.type) {
      case "badge":
        return h_flex()
          .id(fieldId)
          .w_full()
          .min_w(0)
          .items_center()
          .justify_between()
          .gap(10)
          .child(text(field.label, t.muted, 11.5).font_medium().flex_none())
          .child(Badge(field.value, { variant: field.variant, dot: field.dot }));

      case "code":
        return v_flex()
          .id(fieldId)
          .w_full()
          .min_w(0)
          .gap(5)
          .child(text(field.label, t.muted, 11.5).font_medium())
          .child(
            CodeBlock(`${fieldId}-code`, {
              code: field.code || field.empty,
              language: field.language,
              copyable: field.copyable && Boolean(field.code),
            }),
          );

      case "kv":
        return v_flex()
          .id(fieldId)
          .w_full()
          .min_w(0)
          .gap(5)
          .child(text(field.label, t.muted, 11.5).font_medium())
          .child(
            field.entries.length > 0
              ? KeyValue(field.entries, { compact: true })
              : text(field.empty, t.dim, 11.5),
          );

      case "metric":
        return StatCard(fieldId, {
          title: field.label,
          value: field.displayValue,
          comparison: field.comparison,
          tone: field.tone,
          badge: field.badge,
        });

      case "list":
        return v_flex()
          .id(fieldId)
          .w_full()
          .min_w(0)
          .gap(6)
          .child(text(field.label, t.muted, 11.5).font_medium())
          .when(field.items.length === 0, el => el.child(text(field.empty, t.dim, 11.5)))
          .when(field.items.length > 0, el =>
            el.child(
              v_flex()
                .w_full()
                .min_w(0)
                .gap(4)
                .children(
                  field.items.map((item, idx) =>
                    h_flex()
                      .id(`${fieldId}-li-${idx}`)
                      .w_full()
                      .min_w(0)
                      .items_center()
                      .justify_between()
                      .gap(8)
                      .px(9)
                      .py(6)
                      .rounded(6)
                      .bg(t.surface)
                      .border_1()
                      .border_color(t.border)
                      .child(
                        h_flex()
                          .flex_1()
                          .min_w(0)
                          .items_center()
                          .gap(6)
                          .child(div().size(5).rounded(3).flex_none().bg(resolveToneColor(item.tone, t)))
                          .child(
                            v_flex()
                              .flex_1()
                              .min_w(0)
                              .gap(1)
                              .child(text(item.label, t.foreground, 12).truncate().tooltip(item.label))
                              .when(Boolean(item.detail), col =>
                                col.child(text(item.detail, t.muted, 10.5).truncate()),
                              ),
                          ),
                      )
                      .when(item.badge != null, row =>
                        row.child(
                          Badge(String(item.badge), {
                            variant: item.tone ?? statusBadgeVariant(item.badge),
                          }),
                        ),
                      ),
                  ),
                ),
            ),
          );

      case "link": {
        const displayLabel = field.linkLabel ?? field.href ?? field.empty;
        return v_flex()
          .id(fieldId)
          .w_full()
          .min_w(0)
          .gap(4)
          .child(text(field.label, t.muted, 11.5).font_medium())
          .child(
            NativeButton.new(`${fieldId}-link`)
              .w_full()
              .min_w(0)
              .px(10)
              .py(7)
              .rounded(6)
              .border_1()
              .border_color(t.border)
              .bg(t.surface)
              .cursor_pointer()
              .hover(s => s.bg(t.hover).border_color(t.accent))
              .focus(s => s.border_1().border_color(t.accent))
              .tooltip(field.href || displayLabel)
              .accessibility_label(`${field.label}: ${displayLabel}`)
              .on_click((_event, clickCx) => {
                if (field.onClick) {
                  field.onClick({ href: field.href, label: displayLabel, record, field }, clickCx);
                } else if (this.onLinkClick) {
                  this.onLinkClick({ href: field.href, label: displayLabel, record, field }, clickCx);
                } else if (field.href && typeof clickCx?.write_to_clipboard === "function") {
                  clickCx.write_to_clipboard(field.href);
                }
              })
              .child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_center()
                  .justify_between()
                  .gap(8)
                  .child(
                    text(displayLabel, resolveToneColor(field.tone ?? "info", t), 12)
                      .font_medium()
                      .truncate(),
                  )
                  .child(Icon("right", 12, t.muted)),
              ),
          );
      }

      case "text":
      default:
        return v_flex()
          .id(fieldId)
          .w_full()
          .min_w(0)
          .gap(3)
          .child(text(field.label, t.muted, 11.5).font_medium())
          .child(
            text(field.value, field.isEmpty ? t.dim : resolveToneColor(field.tone, t), 12)
              .when(field.mono, el => el.font_family("Menlo")),
          );
    }
  }

  renderDetailPane(cx, t, layoutMode) {
    const record = this.model.getSelectedRecord();
    const projected = this.model.getProjectedDetail();

    return v_flex()
      .id(`${this.id}-detail`)
      .w_full()
      .min_w(0)
      .min_h(0)
      .flex_1()
      .gap(12)
      .track_focus(this.detailFocus)
      .tab_index(0)
      .focus(s => s.border_1().border_color(t.accent))
      .on_key_down((event, keyCx) => this.handleKey(event, keyCx))
      .when(layoutMode === "stacked", el =>
        el.child(
          h_flex()
            .flex_none()
            .w_full()
            .min_w(0)
            .items_center()
            .justify_between()
            .gap(8)
            .pb(8)
            .border_b(1)
            .border_color(t.border)
            .child(
              Button(`${this.id}-back`, {
                label: this.backLabel,
                icon: "left",
                variant: "outline",
                size: "sm",
                onClick: (_e, clickCx) => this.goBack(clickCx),
              }),
            )
            .child(
              h_flex()
                .items_center()
                .gap(5)
                .child(Kbd("Esc"))
                .child(text("to list", t.dim, 10.5)),
            ),
        ),
      )
      .child(
        v_flex()
          .id(`${this.id}-detail-scroll`)
          .flex_1()
          .min_h(0)
          .min_w(0)
          .gap(12)
          .track_scroll(this.detailScroll)
          .overflow_y_scrollbar()
          .when(!record, el =>
            el.child(
              EmptyState(`${this.id}-detail-empty`, {
                icon: "inspect",
                title: "No record selected",
                description: this.emptyDetailMessage,
              }),
            ),
          )
          .when(Boolean(record) && Boolean(this.renderDetail), el =>
            el.child(
              this.renderDetail(record, {
                controller: this,
                model: this.model,
                projected,
                layoutMode,
                goBack: () => this.goBack(cx),
                cx,
                theme: t,
              }),
            ),
          )
          .when(Boolean(record) && !this.renderDetail && Boolean(projected), el =>
            el
              .child(
                h_flex()
                  .w_full()
                  .min_w(0)
                  .items_start()
                  .justify_between()
                  .gap(8)
                  .pb(8)
                  .border_b(1)
                  .border_color(t.border)
                  .child(
                    v_flex()
                      .flex_1()
                      .min_w(0)
                      .gap(3)
                      .child(
                        text(projected.title, t.foreground, 15)
                          .font_semibold()
                          .truncate()
                          .tooltip(projected.title),
                      )
                      .when(Boolean(projected.subtitle), col =>
                        col.child(text(projected.subtitle, t.muted, 11.5)),
                      ),
                  )
                  .when(Boolean(projected.status), row =>
                    row.child(
                      Badge(projected.status, {
                        variant: projected.statusTone,
                        dot: true,
                      }),
                    ),
                  ),
              )
              .when(projected.fields.length === 0, inner =>
                inner.child(
                  KeyValue(
                    Object.entries(record).map(([k, v]) => ({
                      label: k,
                      value: v == null ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v),
                    })),
                    { compact: true },
                  ),
                ),
              )
              .when(projected.fields.length > 0, inner =>
                inner.children(
                  projected.fields.map(field => this.renderTypedField(field, record, cx, t)),
                ),
              ),
          ),
      );
  }

  render(cx) {
    this._lastCx = cx;
    const t = theme();
    const layout = this.model.getLayout();
    const mode = layout.mode;

    scopeUI(
      `master_detail.${this.id}`,
      { mounted: true, ...this.model.snapshot() },
      { expose: this.expose, scope: this.scope },
    );

    const hasHeader = Boolean(this.title || this.subtitle);

    return v_flex()
      .id(this.id)
      .w_full()
      .min_w(0)
      .min_h(this.minHeight)
      .when(this.height != null, el => el.h(this.height))
      .p(12)
      .gap(10)
      .rounded(10)
      .border_1()
      .border_color(t.border)
      .bg(t.background)
      .text_color(t.foreground)
      .overflow_hidden()
      .on_size_change(({ width }, sizeCx) => {
        const zoom = settings().zoom || 1;
        const logical = width / zoom;
        if (this.model.setWidth(logical)) {
          sizeCx.notify();
        }
      })
      .when(hasHeader, el =>
        el.child(
          h_flex()
            .flex_none()
            .w_full()
            .min_w(0)
            .items_center()
            .justify_between()
            .gap(8)
            .pb(8)
            .border_b(1)
            .border_color(t.border)
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .gap(2)
                .when(Boolean(this.title), h =>
                  h.child(text(this.title, t.foreground, 14).font_semibold().truncate()),
                )
                .when(Boolean(this.subtitle), h =>
                  h.child(text(this.subtitle, t.muted, 11.5).truncate()),
                ),
            )
            .child(
              Badge(mode === "split" ? "Split" : this.model.activePane === "detail" ? "Detail" : "List", {
                variant: "neutral",
              }),
            ),
        ),
      )
      .when(mode === "split", el =>
        el.child(
          h_flex()
            .id(`${this.id}-split`)
            .w_full()
            .min_w(0)
            .min_h(0)
            .flex_1()
            .items_stretch()
            .gap(12)
            .child(
              v_flex()
                .w(layout.masterWidth)
                .flex_none()
                .min_w(0)
                .min_h(0)
                .child(this.renderMasterPane(cx, t, mode)),
            )
            .child(Divider({ vertical: true }))
            .child(
              v_flex()
                .flex_1()
                .min_w(0)
                .min_h(0)
                .child(this.renderDetailPane(cx, t, mode)),
            ),
        ),
      )
      .when(mode === "stacked", el =>
        el.child(
          v_flex()
            .id(`${this.id}-stacked`)
            .w_full()
            .min_w(0)
            .min_h(0)
            .flex_1()
            .child(
              this.model.activePane === "detail"
                ? this.renderDetailPane(cx, t, mode)
                : this.renderMasterPane(cx, t, mode),
            ),
        ),
      );
  }

  close() {
    this.model?.dispose();
    this.queryInput?.release();
    this.listFocus?.release();
    this.detailFocus?.release();
    this.masterScroll?.release();
    this.detailScroll?.release();
    scopeUI(
      `master_detail.${this.id}`,
      { mounted: false },
      { expose: this.expose, scope: this.scope },
    );
  }
}

export class MasterDetail extends View {
  init(props, cx) {
    this.controller = new MasterDetailController();
    this.controller.init(props, cx);
  }
  update(props) {
    this.controller?.update(props);
  }
  render(cx) {
    return this.controller.render(cx);
  }
  close() {
    this.controller?.close();
  }
}
